import { Request, Response } from 'express';
import { getPrismaClient } from './database.js';
import { getSolBalance, getTokenBalances } from './balances.js';
import { TokenDataClient } from './tokendata.js';

export async function getVaultShares(req: Request, res: Response) {
  try {
    const { chatId, userId } = req.params;

    if (!chatId || !userId) {
      return res.status(400).json({ error: 'chatId and userId are required' });
    }

    console.log(`📊 Fetching shares for user ${userId} in vault for chat: ${chatId}`);

    const client = getPrismaClient();

    // Get vault by chatId
    const vault = await client.vault.findUnique({
      where: { chatId }
    });

    if (!vault) {
      return res.status(404).json({ error: 'Vault not found for this chat' });
    }

    // Get user shares from depositor table
    const depositor = await client.depositor.findUnique({
      where: {
        vaultId_userTelegramId: {
          vaultId: vault.id,
          userTelegramId: userId
        }
      }
    });

    const userShares = depositor?.sharesOwned || 0n;
    const userSolDeposited = depositor?.solDeposited || 0n;

    if (userShares === 0n) {
      return res.json({
        success: true,
        shares: {
          owned: '0',
          value: '0',
          percentage: '0',
          totalPortfolioValue: '0',
          sharePrice: '0'
        }
      });
    }

    // Calculate total portfolio value
    let totalPortfolioValue = 0;

    // Get SOL balance
    try {
      const solBalance = await getSolBalance(vault.walletPubkey);
      if (solBalance > 0) {
        totalPortfolioValue += solBalance;
        console.log(`💰 Vault SOL: ${solBalance.toFixed(4)} SOL`);
      }
    } catch (error) {
      console.error('Error fetching SOL balance:', error);
    }

    // Get all token balances and convert to SOL values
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
              // Get token price
              const tokenData = await tokenDataClient.requestTokenData(tokenBalance.mint);
              if (tokenData.status === 'success' && tokenData.data?.price_usd) {
                // Convert USD price to SOL price
                const tokenPriceSOL = tokenData.data.price_usd / solPriceUSD;
                const tokenValue = tokenBalance.balance * tokenPriceSOL;
                totalPortfolioValue += tokenValue;
                console.log(`🪙 ${tokenBalance.symbol || 'UNKNOWN'}: ${tokenBalance.balance} tokens = ${tokenValue.toFixed(4)} SOL`);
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

    console.log(`💼 Total portfolio value: ${totalPortfolioValue} SOL`);

    // Calculate share price
    const totalShares = vault.totalShares;
    // Share price = total portfolio value / total shares
    const sharePrice = totalShares > 0n ? totalPortfolioValue / Number(totalShares) : 0;

    // Calculate user's holdings
    const userValue = Number(userShares) * sharePrice;
    const userPercentage = totalShares > 0n ? (Number(userShares) / Number(totalShares)) * 100 : 0;

    res.json({
      success: true,
      shares: {
        owned: userShares.toString(),
        value: userValue.toFixed(8),
        percentage: userPercentage.toFixed(2),
        totalPortfolioValue: totalPortfolioValue.toFixed(4),
        sharePrice: sharePrice.toFixed(8),
        userSolDeposited: userSolDeposited.toString()
      }
    });

  } catch (error) {
    console.error('Error fetching vault shares:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
