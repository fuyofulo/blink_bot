import { Request, Response } from 'express';
import { getPrismaClient } from './database.js';

// Shared function to calculate vault portfolio value
export async function calculateVaultPortfolio(chatId: string): Promise<{
  success: boolean;
  totalValue: number;
  sharePrice: number;
  breakdown: any[];
  vault?: any;
  error?: string;
}> {
  try {
    console.log(`💼 Calculating portfolio for vault in chat: ${chatId}`);

    const client = getPrismaClient();

    // Get vault by chatId
    const vault = await client.vault.findUnique({
      where: { chatId }
    });

    if (!vault) {
      return { success: false, error: 'Vault not found for this chat', totalValue: 0, sharePrice: 0, breakdown: [] };
    }

    // Calculate portfolio breakdown
    const { getSolBalance, getTokenBalances } = await import('./balances.js');
    const { TokenDataClient } = await import('./tokendata.js');

    let totalPortfolioValue = 0;
    const portfolioBreakdown: any[] = [];

    // Get SOL balance
    try {
      const solBalance = await getSolBalance(vault.walletPubkey);
      if (solBalance > 0) {
        totalPortfolioValue += solBalance;

        portfolioBreakdown.push({
          symbol: 'SOL',
          name: 'Solana',
          balance: solBalance.toFixed(4),
          price: '1.0000', // SOL price in SOL is always 1
          value: solBalance.toFixed(4)
        });

        console.log(`💰 Vault SOL: ${solBalance.toFixed(4)} SOL`);
      }
    } catch (error) {
      console.error('Error fetching SOL balance:', error);
    }

    // Get all token balances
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

              portfolioBreakdown.push({
                symbol: tokenData.data.token_symbol || tokenBalance.symbol || 'UNKNOWN',
                name: tokenData.data.token_name || tokenBalance.name || 'Unknown Token',
                balance: tokenBalance.balance.toFixed(4),
                price: tokenPriceSOL.toFixed(6),
                value: tokenValue.toFixed(4),
                mint: tokenBalance.mint
              });

              console.log(`🪙 ${tokenBalance.symbol || 'UNKNOWN'}: ${tokenBalance.balance.toFixed(4)} = ${tokenValue.toFixed(4)} SOL`);
            } else {
              // Token price not available, add with 0 value but still show the holding
              console.log(`⚠️ Price not available for token ${tokenBalance.mint}, showing with 0 value`);
              portfolioBreakdown.push({
                symbol: tokenBalance.symbol || 'UNKNOWN',
                name: tokenBalance.name || 'Unknown Token',
                balance: tokenBalance.balance.toFixed(4),
                price: '0.000000',
                value: '0.0000',
                mint: tokenBalance.mint,
                note: 'Price data unavailable'
              });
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

    // Sort portfolio by value (highest first)
    portfolioBreakdown.sort((a, b) => parseFloat(b.value) - parseFloat(a.value));

    // Calculate share price
    const totalShares = vault.totalShares;
    const sharePrice = totalShares > 0n ? totalPortfolioValue / Number(totalShares) : 0;

    return {
      success: true,
      totalValue: totalPortfolioValue,
      sharePrice: sharePrice,
      breakdown: portfolioBreakdown,
      vault: vault
    };

  } catch (error) {
    console.error('Error calculating vault portfolio:', error);
    return {
      success: false,
      error: 'Internal server error',
      totalValue: 0,
      sharePrice: 0,
      breakdown: []
    };
  }
}

export async function getVaultPortfolio(req: Request, res: Response) {
  try {
    const { chatId } = req.params;

    if (!chatId) {
      return res.status(400).json({ error: 'chatId is required' });
    }

    const portfolio = await calculateVaultPortfolio(chatId);

    if (!portfolio.success) {
      return res.status(404).json({ error: portfolio.error || 'Vault not found' });
    }

    // Check if we're using fallback prices
    const usingFallbackPrices = portfolio.breakdown.some(asset => asset.note === 'Price data unavailable');

    res.json({
      success: true,
      portfolio: {
        totalValue: portfolio.totalValue.toFixed(4),
        sharePrice: portfolio.sharePrice.toFixed(8),
        breakdown: portfolio.breakdown,
        vaultStats: {
          totalShares: portfolio.vault.totalShares.toString(),
          totalSolDeposited: portfolio.vault.totalSolDeposited.toString(),
          isActive: portfolio.vault.isActive,
          walletAddress: portfolio.vault.walletPubkey
        },
        disclaimer: usingFallbackPrices ? 'Note: Some token prices may be unavailable' : null
      }
    });

  } catch (error) {
    console.error('Error fetching vault portfolio:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
