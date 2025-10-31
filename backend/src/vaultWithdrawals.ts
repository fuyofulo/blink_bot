import { Request, Response } from 'express';
import { getPrismaClient } from './database.js';
import { getSolBalance } from './balances.js';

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

    // Calculate SOL amount to transfer
    const vaultTotalShares = vault.totalShares;
    const userShares = BigInt(sharesAmount);

    if (vaultTotalShares === 0n) {
      return res.status(400).json({ error: 'Vault has no shares' });
    }

    // Calculate user's share of total portfolio value
    const { getSolBalance, getTokenBalances } = await import('./balances.js');
    const { TokenDataClient } = await import('./tokendata.js');

    let totalPortfolioValue = 0;

    // Get SOL balance
    const vaultSolBalance = await getSolBalance(vault.walletPubkey);
    if (vaultSolBalance > 0) {
      totalPortfolioValue += vaultSolBalance;
    }

    // Get token balances and convert to SOL values
    try {
      const tokenBalances = await getTokenBalances(vault.walletPubkey);
      const tokenDataClient = new TokenDataClient();

      const solData = await tokenDataClient.requestTokenData('So11111111111111111111111111111111111111112');
      const solPriceUSD = solData.status === 'success' && solData.data?.price_usd ? solData.data.price_usd : 150.0;

      for (const tokenBalance of tokenBalances) {
        if (tokenBalance.balance > 0 && tokenBalance.mint) {
          try {
            const tokenData = await tokenDataClient.requestTokenData(tokenBalance.mint);
            if (tokenData.status === 'success' && tokenData.data?.price_usd) {
              const tokenPriceSOL = tokenData.data.price_usd / solPriceUSD;
              const tokenValue = tokenBalance.balance * tokenPriceSOL;
              totalPortfolioValue += tokenValue;
            }
          } catch (error) {
            console.error(`Error fetching price for token ${tokenBalance.mint}:`, error);
          }
        }
      }
    } catch (error) {
      console.error('Error fetching token balances:', error);
    }

    if (totalPortfolioValue <= 0) {
      return res.status(400).json({ error: 'Vault has insufficient funds' });
    }

    // Calculate user's proportional share of the portfolio
    const userPortfolioShare = (Number(userShares) / Number(vaultTotalShares)) * totalPortfolioValue;

    // For simplicity, we'll withdraw the user's proportional share in SOL only
    // In a more complex system, you'd distribute proportionally across all assets
    const solAmount = Math.floor(userPortfolioShare);
    const solAmountLamports = BigInt(Math.floor(solAmount * 1_000_000_000)); // Convert to lamports

    if (vaultSolBalance < solAmount) {
      return res.status(400).json({ error: `Vault has insufficient SOL balance. Can withdraw ${vaultSolBalance.toFixed(4)} SOL but need ${solAmount.toFixed(4)} SOL` });
    }

    if (solAmountLamports <= 0n) {
      return res.status(400).json({ error: 'Withdrawal amount too small' });
    }

    console.log(`💰 Withdrawal calculation: ${userShares} shares = ${solAmount} SOL (${solAmountLamports} lamports) of ${totalPortfolioValue.toFixed(4)} SOL total portfolio`);

    // Get user wallet address
    const user = await client.user.findUnique({
      where: { telegramId }
    });

    if (!user?.walletAddress) {
      return res.status(400).json({ error: 'User wallet not found' });
    }

    // Transfer SOL from vault to user
    const { Connection, PublicKey, Transaction, SystemProgram, sendAndConfirmTransaction, Keypair } = await import('@solana/web3.js');

    const connection = new Connection(process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com');

    // Get vault keypair from encrypted private key
    const vaultPrivateKey = vault.walletEncryptedPrivateKey; // This should be base64 encoded
    const secretKey = Buffer.from(vaultPrivateKey, 'base64');
    const vaultKeypair = Keypair.fromSecretKey(secretKey);

    // Create transfer transaction
    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: vaultKeypair.publicKey,
        toPubkey: new PublicKey(user.walletAddress),
        lamports: solAmountLamports
      })
    );

    try {
      // Send and confirm transaction
      const signature = await sendAndConfirmTransaction(connection, transaction, [vaultKeypair]);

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
          solDeposited: depositor.solDeposited - solAmountLamports
        }
      });

      // Reduce vault total shares
      await tx.vault.update({
        where: { id: vault.id },
        data: {
          totalShares: vault.totalShares - userShares,
          totalSolDeposited: vault.totalSolDeposited - solAmountLamports
        }
      });
    });

      res.json({
        success: true,
        sharesWithdrawn: sharesAmount.toString(),
        solReceived: solAmount.toFixed(4),
        newUserShares: (depositor.sharesOwned - userShares).toString(),
        newVaultShares: (vault.totalShares - userShares).toString(),
        signature: signature
      });
    } catch (transferError) {
      console.error('SOL transfer failed:', transferError);
      return res.status(500).json({ error: 'Failed to transfer SOL. Please try again.' });
    }

  } catch (error) {
    console.error('Error processing withdrawal:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
