import { Request, Response } from 'express';
import { getPrismaClient } from './database.js';
import { getSolBalance, getTokenBalances } from './balances.js';
import { TokenDataClient } from './tokendata.js';

export async function getVaultShareholders(req: Request, res: Response) {
  try {
    const { chatId } = req.params;

    if (!chatId) {
      return res.status(400).json({ error: 'chatId is required' });
    }

    // Get vault by chatId
    const client = getPrismaClient();
    const vault = await client.vault.findUnique({
      where: { chatId },
      include: {
        depositors: {
          include: {
            user: true
          }
        }
      }
    });

    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    // Calculate portfolio value for share price
    let totalPortfolioValue = 0;

    // Get SOL balance
    try {
      const solBalance = await getSolBalance(vault.walletPubkey);
      if (solBalance > 0) {
        totalPortfolioValue += solBalance;
        console.log(`💰 Vault SOL balance: ${solBalance} SOL`);
      }
    } catch (error) {
      console.error('Error fetching SOL balance:', error);
    }

    // Get token balances and convert to SOL values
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

    const totalShares = vault.totalShares;
    // Share price = total portfolio value / total shares
    const sharePrice = totalShares > 0n ? totalPortfolioValue / Number(totalShares) : 0;

    // Build shareholders list
    const shareholders = vault.depositors
      .filter((depositor: any) => depositor.sharesOwned > 0n)
      .map((depositor: any) => {
        const shares = Number(depositor.sharesOwned);
        const ownershipPercent = totalShares > 0n ? (shares / Number(totalShares)) * 100 : 0;
        const value = shares * sharePrice;

        return {
          telegramId: depositor.userTelegramId,
          username: depositor.user.telegramUsername || `User ${depositor.userTelegramId.slice(-4)}`,
          shares: shares.toString(),
          ownershipPercent: ownershipPercent.toFixed(2),
          value: value.toFixed(6)
        };
      })
      .sort((a: any, b: any) => parseFloat(b.value) - parseFloat(a.value)); // Sort by value descending

    res.json({
      success: true,
      vault: {
        totalShares: totalShares.toString(),
        totalPortfolioValue: totalPortfolioValue.toFixed(4),
        sharePrice: sharePrice.toFixed(8),
        totalSolDeposited: vault.totalSolDeposited.toString(),
        isActive: vault.isActive
      },
      shareholders
    });

  } catch (error) {
    console.error('Error fetching vault shareholders:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
