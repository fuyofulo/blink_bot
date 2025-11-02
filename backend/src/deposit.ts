import { Request, Response } from 'express';
import { Connection, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL, sendAndConfirmTransaction, Keypair } from '@solana/web3.js';
import { getPrismaClient } from './database.js';
import { calculateVaultPortfolio } from './vaultPortfolio.js';

// Solana connection
const connection = new Connection(process.env.SOLANA_RPC_URL!);

if (!connection) {
  throw new Error('SOLANA_RPC_URL is not set');
}

export interface DepositRequest {
  chatId: string; // Telegram chat ID to find the vault
  telegramId: string;
  amount: number; // Amount in SOL
}

export interface DepositResponse {
  success: boolean;
  signature?: string;
  newShares?: string;
  totalVaultShares?: string;
  message?: string;
  error?: string;
}

export async function depositToVault(req: Request, res: Response) {
  try {
    console.log('💰 BACKEND RECEIVED DEPOSIT REQUEST:');
    console.log('Request body:', JSON.stringify(req.body, null, 2));

    const { chatId, telegramId, amount } = req.body;

    // Validate request
    if (!chatId || !telegramId || !amount || amount <= 0) {
      console.log('❌ BACKEND VALIDATION FAILED: Missing or invalid parameters');
      return res.status(400).json({
        success: false,
        error: 'chatId, telegramId, and positive amount are required'
      });
    }

    // telegramId is already a string
    const telegramIdStr = telegramId;

    // Get user from database
    const client = getPrismaClient();
    const user = await client.user.findUnique({
      where: { telegramId: telegramIdStr }
    });

    if (!user || !user.walletAddress || !user.walletEncryptedPrivateKey) {
      console.log('❌ BACKEND VALIDATION FAILED: User not found or wallet not set up');
      return res.status(404).json({
        success: false,
        error: 'User not found or wallet not set up'
      });
    }

    // Get vault from database by chatId
    const vault = await client.vault.findUnique({
      where: { chatId }
    });

    if (!vault) {
      console.log(`❌ BACKEND VALIDATION FAILED: Vault not found for chatId ${chatId}`);
      return res.status(404).json({
        success: false,
        error: 'Vault not found for this chat'
      });
    }

    // Check if user is a depositor in this vault
    let depositor = await client.depositor.findUnique({
      where: {
        vaultId_userTelegramId: {
          vaultId: vault.id,
          userTelegramId: telegramIdStr
        }
      }
    });

    // If not a depositor yet, create depositor record
    if (!depositor) {
      depositor = await client.depositor.create({
        data: {
          vaultId: vault.id,
          userTelegramId: telegramIdStr,
          sharesOwned: 0n,
          solDeposited: 0n
        }
      });
    }

    console.log(`💰 Processing deposit: ${amount} SOL from user ${telegramIdStr} to vault ${vault.id}`);

    // Convert amount to lamports
    const lamports = Math.floor(amount * LAMPORTS_PER_SOL);

    // Get user wallet
    const userPublicKey = new PublicKey(user.walletAddress);
    const userPrivateKey = Buffer.from(user.walletEncryptedPrivateKey, 'base64');
    const userKeypair = Keypair.fromSecretKey(userPrivateKey);

    // Get vault wallet
    const vaultPublicKey = new PublicKey(vault.walletPubkey);

    // Check user balance
    const userBalance = await connection.getBalance(userPublicKey);
    console.log(`💰 User balance: ${userBalance / LAMPORTS_PER_SOL} SOL`);

    if (userBalance < lamports) {
      return res.status(400).json({
        success: false,
        error: `Insufficient balance. You have ${userBalance / LAMPORTS_PER_SOL} SOL but trying to deposit ${amount} SOL`
      });
    }

    // Calculate new shares BEFORE the transaction
    // This ensures we don't include the deposited amount in portfolio valuation
    let newShares: bigint;

    if (vault.totalShares === 0n) {
      // First deposit - give shares equal to SOL amount
      newShares = BigInt(Math.floor(amount)); // amount is in SOL, so 5 SOL = 5 shares
      console.log(`📊 First deposit: ${amount} SOL = ${newShares} shares`);
    } else {
      // Get current portfolio value from wallet balances BEFORE deposit
      const portfolio = await calculateVaultPortfolio(chatId);

      if (!portfolio.success) {
        console.log('❌ BACKEND VALIDATION FAILED: Failed to calculate portfolio value');
        return res.status(500).json({
          success: false,
          error: 'Failed to calculate portfolio value'
        });
      }

      const currentPortfolioValue = portfolio.totalValue;
      const currentSharePrice = portfolio.sharePrice;

      console.log(`💼 Current portfolio value (before deposit): ${currentPortfolioValue} SOL`);
      console.log(`📊 Current total shares: ${vault.totalShares}`);
      console.log(`💰 Current share price: ${currentSharePrice} SOL per share`);

      // Calculate new shares for depositor
      newShares = BigInt(Math.floor(amount / currentSharePrice));
      console.log(`📊 New shares calculation: ${amount} SOL / ${currentSharePrice} SOL/share = ${newShares} shares`);

      // Ensure at least 1 share for any deposit
      if (newShares === 0n && amount > 0) {
        newShares = 1n;
        console.log(`📊 Adjusted to minimum 1 share`);
      }
    }

    // Execute the deposit transaction AFTER calculating shares
    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: userPublicKey,
        toPubkey: vaultPublicKey,
        lamports: lamports,
      })
    );

    // Get recent blockhash
    const { blockhash } = await connection.getLatestBlockhash();
    transaction.recentBlockhash = blockhash;
    transaction.feePayer = userPublicKey;

    // Sign and send transaction
    transaction.sign(userKeypair);
    const signature = await connection.sendRawTransaction(transaction.serialize());

    console.log(`💰 Transaction sent: ${signature}`);

    // Wait for confirmation
    await connection.confirmTransaction(signature);
    console.log(`✅ Transaction confirmed: ${signature}`);

    console.log(`📊 Share calculation: deposit=${amount} SOL, new_shares=${newShares}, total_vault_shares=${vault.totalShares + newShares}`);

    // Update database
    const updatedDepositor = await client.depositor.update({
      where: {
        vaultId_userTelegramId: {
          vaultId: vault.id,
          userTelegramId: telegramIdStr
        }
      },
      data: {
        sharesOwned: depositor.sharesOwned + newShares,
        solDeposited: depositor.solDeposited + BigInt(lamports)
      }
    });

    const updatedVault = await client.vault.update({
      where: { id: vault.id },
      data: {
        totalShares: vault.totalShares + newShares,
        totalSolDeposited: vault.totalSolDeposited + BigInt(lamports)
      }
    });

    console.log(`✅ Deposit completed: new user shares=${updatedDepositor.sharesOwned}, total vault shares=${updatedVault.totalShares}`);

    res.json({
      success: true,
      signature: signature,
      newShares: newShares.toString(),
      totalVaultShares: updatedVault.totalShares.toString(),
      message: `Successfully deposited ${amount} SOL to vault`
    });

  } catch (error) {
    console.error('Deposit error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Deposit failed'
    });
  }
}
