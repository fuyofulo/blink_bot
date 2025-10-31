import { Request, Response } from 'express';
import { Connection, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL, sendAndConfirmTransaction, Keypair } from '@solana/web3.js';
import { getPrismaClient } from './database.js';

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

    // Create transfer transaction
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

    // Calculate new shares
    // New formula: 1 SOL = 1 share (much simpler and more reasonable)

    let newShares: bigint;
    if (vault.totalShares === 0n) {
      // First deposit - give shares equal to SOL amount
      newShares = BigInt(Math.floor(amount)); // amount is in SOL, so 5 SOL = 5 shares
    } else {
      // Get current portfolio value from wallet balances
      const { getSolBalance, getTokenBalances } = await import('./balances.js');
      const { TokenDataClient } = await import('./tokendata.js');

      let currentPortfolioValue = 0;

      // Get SOL balance
      try {
        const vaultSolBalance = await getSolBalance(vault.walletPubkey);
        console.log(`💰 Current vault SOL balance: ${vaultSolBalance} SOL`);
        currentPortfolioValue += vaultSolBalance;
      } catch (error) {
        console.error('Error fetching vault SOL balance:', error);
      }

      // Get token balances and their values
      try {
        const tokenBalances = await getTokenBalances(vault.walletPubkey);
        console.log(`🪙 Found ${tokenBalances.length} token accounts for vault`);

        if (tokenBalances.length > 0) {
          const tokenDataClient = new TokenDataClient();

          // Get SOL price for conversion
          const solData = await tokenDataClient.requestTokenData('So11111111111111111111111111111111111111112');
          const solPriceUSD = solData.status === 'success' && solData.data?.price_usd ? solData.data.price_usd : 150.0;

          for (const tokenBalance of tokenBalances) {
            if (tokenBalance.balance > 0 && tokenBalance.mint) {
              try {
                const tokenData = await tokenDataClient.requestTokenData(tokenBalance.mint);
                if (tokenData.status === 'success' && tokenData.data?.price_usd) {
                  const tokenPriceSOL = tokenData.data.price_usd / solPriceUSD;
                  const tokenValue = tokenBalance.balance * tokenPriceSOL;
                  currentPortfolioValue += tokenValue;
                  console.log(`🪙 ${tokenBalance.symbol}: ${tokenBalance.balance} tokens = ${tokenValue.toFixed(4)} SOL`);
                }
              } catch (error) {
                console.error(`Error fetching price for token ${tokenBalance.mint}:`, error);
              }
            }
          }
        }
      } catch (error) {
        console.error('Error fetching token balances:', error);
      }

      console.log(`💼 Current portfolio value: ${currentPortfolioValue} SOL`);
      console.log(`📊 Current total shares: ${vault.totalShares}`);

      // Calculate share price
      const currentSharePrice = Number(vault.totalShares) > 0 ? currentPortfolioValue / Number(vault.totalShares) : 1.0;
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
