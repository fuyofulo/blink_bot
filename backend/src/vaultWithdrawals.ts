import { Request, Response } from 'express';
import { getPrismaClient } from './database.js';
import { Connection, Keypair, PublicKey, Transaction, SystemProgram, sendAndConfirmTransaction } from '@solana/web3.js';
import { calculateVaultPortfolio } from './vaultPortfolio.js';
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

    // For now, assume there's enough SOL in the vault (as requested)
    // Get current SOL balance to verify
    const vaultSolBalance = await getSolBalance(vault.walletPubkey);

    if (vaultSolBalance < withdrawalAmountSOL) {
      return res.status(400).json({
        error: `Insufficient SOL balance. Vault has ${vaultSolBalance.toFixed(4)} SOL but needs ${withdrawalAmountSOL.toFixed(4)} SOL`
      });
    }

    // Get user wallet address
    const user = await client.user.findUnique({
      where: { telegramId }
    });

    if (!user?.walletAddress) {
      return res.status(400).json({ error: 'User wallet not found' });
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

    try {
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

      res.json({
        success: true,
        sharesWithdrawn: sharesAmount.toString(),
        solReceived: withdrawalAmountSOL.toFixed(4),
        newUserShares: (depositor.sharesOwned - userShares).toString(),
        newVaultShares: (vault.totalShares - userShares).toString(),
        signature: signature,
        sharePrice: sharePrice.toFixed(8),
        totalPortfolioValue: totalPortfolioValue.toFixed(4)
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
