import { Request, Response } from 'express';
import { getPrismaClient } from './database.js';
import { Connection, Keypair, PublicKey, Transaction, SystemProgram, sendAndConfirmTransaction } from '@solana/web3.js';
import { calculateVaultPortfolio } from './vaultPortfolio.js';
import { getSolBalance } from './balances.js';
import { decideTokensToSellForWithdrawal } from './llm.js';
import { executeSwap } from './swap.js';

export async function withdrawFromVault(req: Request, res: Response) {
  try {
    const { chatId, telegramId, sharesAmount } = req.body;

    if (!chatId || !telegramId || sharesAmount === undefined) {
      return res.status(400).json({ error: 'chatId, telegramId, and sharesAmount are required' });
    }

    const client = getPrismaClient();

    // Get vault by chatId
    const vault = await client.vault.findUnique({
      where: { chatId }
    });

    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    // Get user shares from depositor table
    const depositor = await client.depositor.findUnique({
      where: {
        vaultId_userTelegramId: {
          vaultId: vault.id,
          userTelegramId: telegramId
        }
      }
    });

    if (!depositor || depositor.sharesOwned < BigInt(sharesAmount)) {
      return res.status(400).json({ error: 'Insufficient shares' });
    }

    const userShares = BigInt(sharesAmount);

    // Use shared portfolio calculation function
    const portfolio = await calculateVaultPortfolio(chatId);

    if (!portfolio.success) {
      return res.status(500).json({ error: 'Failed to calculate portfolio value' });
    }

    const totalPortfolioValue = portfolio.totalValue;
    const sharePrice = portfolio.sharePrice;

    console.log(`💰 Portfolio: ${totalPortfolioValue.toFixed(4)} SOL total, ${sharePrice.toFixed(8)} SOL per share`);

    // Calculate withdrawal amount using proper share price
    const withdrawalAmountSOL = Number(userShares) * sharePrice;
    const withdrawalAmountLamports = BigInt(Math.floor(withdrawalAmountSOL * 1_000_000_000));

    console.log(`💸 User withdrawing ${userShares} shares = ${withdrawalAmountSOL.toFixed(4)} SOL`);

    // Check if we have enough SOL directly
    const vaultSolBalance = await getSolBalance(vault.walletPubkey);

    if (vaultSolBalance >= withdrawalAmountSOL) {
      // Direct withdrawal if enough SOL
      return await performDirectWithdrawal(withdrawalAmountSOL, withdrawalAmountLamports, vault, telegramId, client, userShares, res);
    }

    // Not enough SOL - need to sell tokens
    console.log(`⚠️ Insufficient SOL: ${vaultSolBalance.toFixed(4)} SOL available, need ${withdrawalAmountSOL.toFixed(4)} SOL`);
    const shortfall = withdrawalAmountSOL - vaultSolBalance;

    // Use LLM to decide which tokens to sell
    const tokenSaleDecision = await decideTokensToSellForWithdrawal(
      portfolio.breakdown,
      shortfall,
      vaultSolBalance
    );

    if (!tokenSaleDecision || tokenSaleDecision.length === 0) {
      return res.status(400).json({
        error: `Cannot generate enough SOL through token sales. Shortfall: ${shortfall.toFixed(4)} SOL`,
        availableSol: vaultSolBalance.toFixed(4),
        neededSol: withdrawalAmountSOL.toFixed(4)
      });
    }

    console.log(`🤖 LLM decided to sell ${tokenSaleDecision.length} tokens`);

    // Execute token sales
    const swapResults = [];
    for (const tokenSale of tokenSaleDecision) {
      try {
        const tokenMint = tokenSale.tokenAddress;
        const amountToSell = tokenSale.amountToSell;
        const reason = tokenSale.reason;

        console.log(`🔄 Selling ${amountToSell} tokens (${tokenMint}) for SOL...`);
        console.log(`📋 Reason: ${reason}`);

        // Convert amount to smallest token units (assuming 9 decimals for most tokens)
        // This is a simplification - in production you'd need proper decimal handling
        const amountInSmallestUnit = Math.floor(amountToSell * Math.pow(10, 9));

        const swapResult = await executeSwap({
          inputMint: tokenMint,
          outputMint: 'So11111111111111111111111111111111111111112', // SOL mint
          amount: amountInSmallestUnit,
          slippageBps: 100, // 1% slippage tolerance
          userPrivateKey: vault.walletEncryptedPrivateKey
        });

        if (swapResult.success) {
          swapResults.push({
            mint: tokenMint,
            amountSold: amountToSell,
            signature: swapResult.signature,
            reason: reason
          });
          console.log(`✅ Sold ${tokenMint}: ${swapResult.signature}`);
        } else {
          console.error(`❌ Failed to sell ${tokenMint}:`, swapResult.error);
          // Continue with other swaps even if one fails
        }
      } catch (error) {
        console.error(`❌ Error selling ${tokenSale.tokenAddress}:`, error);
        // Continue with other swaps
      }
    }

    // Check final SOL balance after swaps
    const finalSolBalance = await getSolBalance(vault.walletPubkey);
    console.log(`💰 Final SOL balance after swaps: ${finalSolBalance.toFixed(4)} SOL`);

    if (finalSolBalance < withdrawalAmountSOL) {
      return res.status(400).json({
        error: `Token sales didn't generate enough SOL. Final balance: ${finalSolBalance.toFixed(4)} SOL, needed: ${withdrawalAmountSOL.toFixed(4)} SOL`,
        swapsPerformed: swapResults.length,
        tokensSold: swapResults.map(r => r.mint)
      });
    }

    // Now perform the withdrawal
    return await performDirectWithdrawal(withdrawalAmountSOL, withdrawalAmountLamports, vault, telegramId, client, userShares, res, swapResults);

  } catch (error) {
    console.error('Error processing withdrawal:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

// Helper function to perform the actual SOL transfer
async function performDirectWithdrawal(
  withdrawalAmountSOL: number,
  withdrawalAmountLamports: bigint,
  vault: any,
  telegramId: string,
  client: any,
  userShares: bigint,
  res: Response,
  swapResults?: any[]
) {
  try {
    // Get user wallet address
    const user = await client.user.findUnique({
      where: { telegramId }
    });

    if (!user?.walletAddress) {
      return res.status(400).json({ error: 'User wallet not found' });
    }

    // Get depositor info for database updates
    const depositor = await client.depositor.findUnique({
      where: {
        vaultId_userTelegramId: {
          vaultId: vault.id,
          userTelegramId: telegramId
        }
      }
    });

    if (!depositor) {
      return res.status(400).json({ error: 'Depositor record not found' });
    }

    // Transfer SOL from vault to user
    const connection = new Connection(process.env.SOLANA_RPC_URL!, {
      commitment: 'confirmed',
      disableRetryOnRateLimit: false,
      fetch: fetch
    });

    if (!connection) {
      return res.status(500).json({ error: 'Failed to create connection' });
    }

    // Get vault keypair from encrypted private key
    const vaultPrivateKey = vault.walletEncryptedPrivateKey;
    const secretKey = Buffer.from(vaultPrivateKey, 'base64');
    const vaultKeypair = Keypair.fromSecretKey(secretKey);

    // Create transfer transaction
    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: vaultKeypair.publicKey,
        toPubkey: new PublicKey(user.walletAddress),
        lamports: withdrawalAmountLamports
      })
    );

    // Send and confirm transaction
    const signature = await sendAndConfirmTransaction(connection, transaction, [vaultKeypair]);

    console.log(`✅ Withdrawal successful: ${signature}`);

    // Update database atomically
    await client.$transaction(async (tx: any) => {
      // Reduce user shares
      await tx.depositor.update({
        where: {
          vaultId_userTelegramId: {
            vaultId: vault.id,
            userTelegramId: telegramId
          }
        },
        data: {
          sharesOwned: depositor.sharesOwned - userShares,
          solDeposited: depositor.solDeposited - withdrawalAmountLamports
        }
      });

      // Reduce vault total shares
      await tx.vault.update({
        where: { id: vault.id },
        data: {
          totalShares: vault.totalShares - userShares,
          totalSolDeposited: vault.totalSolDeposited - withdrawalAmountLamports
        }
      });
    });

    const response: any = {
      success: true,
      sharesWithdrawn: userShares.toString(),
      solReceived: withdrawalAmountSOL.toFixed(4),
      newUserShares: (depositor.sharesOwned - userShares).toString(),
      newVaultShares: (vault.totalShares - userShares).toString(),
      signature: signature,
      method: swapResults ? 'after_token_sales' : 'direct'
    };

    if (swapResults && swapResults.length > 0) {
      response.tokensSold = swapResults.map(r => ({
        mint: r.mint,
        amountSold: r.amountSold,
        signature: r.signature,
        reason: r.reason
      }));
    }

    res.json(response);

  } catch (transferError) {
    console.error('SOL transfer failed:', transferError);
    return res.status(500).json({ error: 'Failed to transfer SOL. Please try again.' });
  }
}
