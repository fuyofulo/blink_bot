import { generateObject } from 'ai';
import { google } from '@ai-sdk/google';
import { z } from 'zod';

// Schema for LLM response - object with token sales array
const TokenSaleSchema = z.object({
  tokenSales: z.array(z.object({
    tokenAddress: z.string(),
    amountToSell: z.number(),
    reason: z.string()
  }))
});

type TokenSaleDecision = z.infer<typeof TokenSaleSchema>['tokenSales'];

// System prompt for token selection
const SYSTEM_PROMPT = `You are an expert DeFi portfolio manager specializing in automated token liquidation for withdrawal shortfalls. Your goal is to safely and efficiently generate SOL by selling tokens while minimizing risk and ensuring transaction success.

## CRITICAL PRIORITIES (in order):
1. **STABILITY FIRST**: Only sell tokens that are proven stablecoins or highly liquid assets (USDC, USDT, SOL, BTC, ETH equivalents). NEVER sell volatile tokens, meme coins, or unverified assets.
2. **LIQUIDITY**: Prioritize tokens with extremely high liquidity (> $10M) to avoid price slippage.
3. **VERIFICATION**: Only consider tokens that are verified and have low risk scores.
4. **SELL SLIGHTLY MORE**: Always sell 5-10% more than the shortfall to cover transaction fees, gas, and potential price movements.

## TOKEN ANALYSIS FRAMEWORK:
- **Risk Assessment**: Focus on risk score (0-100, lower is better), liquidity locked percentage, and security audits
- **Market Health**: Consider 24h price change, organic score, holder count, and market cap
- **Trading Safety**: Prioritize tokens with no red flags, verified contracts, and good trading volume

## DECISION RULES:
- **Minimum Liquidity**: $1M+ for consideration, $10M+ preferred
- **Risk Tolerance**: Maximum risk score of 20/100
- **Stability Check**: Only stablecoins, major cryptocurrencies, or tokens with <5% 24h volatility
- **Over-Sell Buffer**: Add 7% buffer to shortfall amount for fees and safety
- **Single Token Limit**: Don't sell more than 30% of any single token holding

## OUTPUT FORMAT:
Return JSON object: {"tokenSales": [{"tokenAddress": "mint", "amountToSell": number, "reason": "brief explanation"}, ...]}

## EXAMPLES:
Good: USDC, USDT, SOL, WBTC, WETH, major blue-chip tokens
Bad: Meme coins, unverified tokens, high-risk DeFi tokens, low-liquidity assets`;

export async function decideTokensToSellForWithdrawal(
  portfolioBreakdown: any[],
  shortfallSOL: number,
  vaultSolBalance: number
): Promise<TokenSaleDecision | null> {
  try {
    // Filter out SOL from the breakdown since we already know the SOL balance
    const tokenHoldings = portfolioBreakdown.filter(asset => asset.symbol !== 'SOL' && parseFloat(asset.value) > 0);

    if (tokenHoldings.length === 0) {
      console.log('No tokens available to sell');
      return null;
    }

    console.log('🤖 Consulting LLM for token sale strategy...');
    console.log(`📊 Shortfall: ${shortfallSOL} SOL, Current SOL: ${vaultSolBalance} SOL`);

    // Get detailed token data for better LLM decision making
    const { TokenDataClient } = await import('./tokendata.js');
    const tokenDataClient = new TokenDataClient();

    const tokenDetails = [];
    for (const token of tokenHoldings) {
      try {
        const tokenData = await tokenDataClient.requestTokenData(token.mint);
        if (tokenData.status === 'success' && tokenData.data) {
          const data = tokenData.data;
          tokenDetails.push({
            // Basic info
            symbol: token.symbol,
            name: data.token_name || token.name || 'Unknown',
            balance: token.balance,
            valueInSol: parseFloat(token.value),
            mint: token.mint,

            // Price & market data
            priceUsd: data.price_usd || 0,
            marketCap: data.market_cap || 0,
            liquidity: data.liquidity_usd || 0,
            holderCount: data.holder_count || 0,

            // Price changes (volatility indicators)
            priceChange5m: data.price_change_5m || 0,
            priceChange1h: data.price_change_1h || 0,
            priceChange6h: data.price_change_6h || 0,
            priceChange24h: data.price_change_24h || 0,

            // Security & verification
            isVerified: data.is_verified || false,
            mintAuthorityDisabled: data.mint_authority_disabled || false,
            freezeAuthorityDisabled: data.freeze_authority_disabled || false,
            topHoldersPercentage: data.top_holders_percentage || 0,

            // Risk assessment
            riskScore: data.risk_score || 0,
            lpLockedPercentage: data.lp_locked_percentage || 0,
            organicScore: data.organic_score || 0,
            organicScoreLabel: data.organic_score_label || 'Unknown',

            // Categories & risks
            tags: data.tags || [],
            risks: data.risks || [],

            // Stability indicators
            isStable: (data.tags || []).some(tag =>
              tag.toLowerCase().includes('stable') ||
              tag.toLowerCase().includes('usd') ||
              ['usdc', 'usdt', 'dai', 'busd', 'usdp'].includes(token.symbol.toLowerCase())
            ),
            volatility24h: Math.abs(data.price_change_24h || 0),
            isBlueChip: ['SOL', 'BTC', 'ETH', 'USDC', 'USDT', 'WBTC', 'WETH'].includes(token.symbol.toUpperCase())
          });
        } else {
          // Fallback to basic info if detailed data not available
          tokenDetails.push({
            symbol: token.symbol,
            name: token.name || 'Unknown',
            balance: token.balance,
            valueInSol: parseFloat(token.value),
            mint: token.mint,
            priceUsd: 0,
            marketCap: 0,
            liquidity: 0,
            holderCount: 0,
            priceChange5m: 0,
            priceChange1h: 0,
            priceChange6h: 0,
            priceChange24h: 0,
            isVerified: false,
            mintAuthorityDisabled: false,
            freezeAuthorityDisabled: false,
            topHoldersPercentage: 0,
            riskScore: 100, // High risk if no data
            lpLockedPercentage: 0,
            organicScore: 0,
            organicScoreLabel: 'No Data',
            tags: [],
            risks: ['No data available'],
            isStable: false,
            volatility24h: 0,
            isBlueChip: false
          });
        }
      } catch (error) {
        console.error(`Error fetching data for ${token.symbol}:`, error);
        // Still include basic info with high risk indicators
        tokenDetails.push({
          symbol: token.symbol,
          name: token.name || 'Unknown',
          balance: token.balance,
          valueInSol: parseFloat(token.value),
          mint: token.mint,
          priceUsd: 0,
          marketCap: 0,
          liquidity: 0,
          holderCount: 0,
          priceChange5m: 0,
          priceChange1h: 0,
          priceChange6h: 0,
          priceChange24h: 0,
          isVerified: false,
          mintAuthorityDisabled: false,
          freezeAuthorityDisabled: false,
          topHoldersPercentage: 0,
          riskScore: 100, // High risk if error
          lpLockedPercentage: 0,
          organicScore: 0,
          organicScoreLabel: 'Error',
          tags: [],
          risks: ['Data fetch failed'],
          isStable: false,
          volatility24h: 0,
          isBlueChip: false
        });
      }
    }

    console.log(`🪙 Available tokens with details: ${tokenDetails.map(t => `${t.symbol}(risk:${t.riskScore}, liq:$${t.liquidity?.toLocaleString()})`).join(', ')}`);

    // Calculate target amount (shortfall + 7% buffer for fees)
    const targetAmount = shortfallSOL * 1.07;

    const result = await generateObject({
      model: google('gemini-2.5-flash'),
      system: SYSTEM_PROMPT,
      prompt: `VAULT WITHDRAWAL SHORTFALL RESOLUTION

              SHORTFALL ANALYSIS:
              - Current shortfall: ${shortfallSOL.toFixed(4)} SOL
              - Target amount (including 7% fee buffer): ${targetAmount.toFixed(4)} SOL
              - Available SOL balance: ${vaultSolBalance.toFixed(4)} SOL

              AVAILABLE TOKENS (COMPREHENSIVE ANALYSIS):
              ${tokenDetails.map(token => `
              === ${token.symbol} (${token.name}) ===
              • Address: ${token.mint}
              • Balance: ${token.balance} tokens
              • Value in SOL: $${token.valueInSol.toFixed(4)}
              • USD Price: $${token.priceUsd?.toFixed(6)}

              MARKET METRICS:
              • Market Cap: $${token.marketCap?.toLocaleString() || 'N/A'}
              • Liquidity: $${token.liquidity?.toLocaleString() || 'N/A'}
              • Holder Count: ${token.holderCount?.toLocaleString() || 'N/A'}

              VOLATILITY ANALYSIS:
              • 24h Change: ${token.priceChange24h?.toFixed(2)}%
              • 6h Change: ${token.priceChange6h?.toFixed(2)}%
              • 1h Change: ${token.priceChange1h?.toFixed(2)}%
              • 5m Change: ${token.priceChange5m?.toFixed(2)}%
              • Volatility Score: ${token.volatility24h?.toFixed(2)}%

              SECURITY & RISK:
              • Risk Score: ${token.riskScore}/100 ${token.riskScore <= 20 ? '(LOW RISK)' : token.riskScore <= 50 ? '(MEDIUM RISK)' : '(HIGH RISK)'}
              • Verified: ${token.isVerified ? '✅' : '❌'}
              • Mint Authority Disabled: ${token.mintAuthorityDisabled ? '✅' : '❌'}
              • Freeze Authority Disabled: ${token.freezeAuthorityDisabled ? '✅' : '❌'}
              • Top Holders %: ${token.topHoldersPercentage?.toFixed(1)}%
              • LP Locked: ${token.lpLockedPercentage?.toFixed(1)}%
              • Organic Score: ${token.organicScore}/100 (${token.organicScoreLabel})

              CLASSIFICATION:
              • Is Stablecoin: ${token.isStable ? '✅' : '❌'}
              • Is Blue Chip: ${token.isBlueChip ? '✅' : '❌'}
              • Tags: ${token.tags?.join(', ') || 'none'}
              • Risks: ${token.risks?.join(', ') || 'none'}
              `).join('\n')}

              CRITICAL REQUIREMENTS:
              1. Generate at least ${targetAmount.toFixed(4)} SOL total
              2. ONLY sell stablecoins or blue-chip tokens (USDC, USDT, SOL, BTC, ETH, etc.)
              3. Risk score must be ≤ 20/100
              4. Liquidity must be > $1M
              5. NEVER sell volatile or unverified tokens
              6. Provide brief reason for each sale decision

              Return JSON object with tokenSales array.`,
              
      schema: TokenSaleSchema,
    });

    console.log(`--------------------------------
      VAULT WITHDRAWAL SHORTFALL RESOLUTION

              SHORTFALL ANALYSIS:
              - Current shortfall: ${shortfallSOL.toFixed(4)} SOL
              - Target amount (including 7% fee buffer): ${targetAmount.toFixed(4)} SOL
              - Available SOL balance: ${vaultSolBalance.toFixed(4)} SOL

              AVAILABLE TOKENS (COMPREHENSIVE ANALYSIS):
              ${tokenDetails.map(token => `
              === ${token.symbol} (${token.name}) ===
              • Address: ${token.mint}
              • Balance: ${token.balance} tokens
              • Value in SOL: $${token.valueInSol.toFixed(4)}
              • USD Price: $${token.priceUsd?.toFixed(6)}

              MARKET METRICS:
              • Market Cap: $${token.marketCap?.toLocaleString() || 'N/A'}
              • Liquidity: $${token.liquidity?.toLocaleString() || 'N/A'}
              • Holder Count: ${token.holderCount?.toLocaleString() || 'N/A'}

              VOLATILITY ANALYSIS:
              • 24h Change: ${token.priceChange24h?.toFixed(2)}%
              • 6h Change: ${token.priceChange6h?.toFixed(2)}%
              • 1h Change: ${token.priceChange1h?.toFixed(2)}%
              • 5m Change: ${token.priceChange5m?.toFixed(2)}%
              • Volatility Score: ${token.volatility24h?.toFixed(2)}%

              SECURITY & RISK:
              • Risk Score: ${token.riskScore}/100 ${token.riskScore <= 20 ? '(LOW RISK)' : token.riskScore <= 50 ? '(MEDIUM RISK)' : '(HIGH RISK)'}
              • Verified: ${token.isVerified ? '✅' : '❌'}
              • Mint Authority Disabled: ${token.mintAuthorityDisabled ? '✅' : '❌'}
              • Freeze Authority Disabled: ${token.freezeAuthorityDisabled ? '✅' : '❌'}
              • Top Holders %: ${token.topHoldersPercentage?.toFixed(1)}%
              • LP Locked: ${token.lpLockedPercentage?.toFixed(1)}%
              • Organic Score: ${token.organicScore}/100 (${token.organicScoreLabel})

              CLASSIFICATION:
              • Is Stablecoin: ${token.isStable ? '✅' : '❌'}
              • Is Blue Chip: ${token.isBlueChip ? '✅' : '❌'}
              • Tags: ${token.tags?.join(', ') || 'none'}
              • Risks: ${token.risks?.join(', ') || 'none'}
              `).join('\n')}

              CRITICAL REQUIREMENTS:
              1. Generate at least ${targetAmount.toFixed(4)} SOL total
              2. ONLY sell stablecoins or blue-chip tokens (USDC, USDT, SOL, BTC, ETH, etc.)
              3. Risk score must be ≤ 20/100
              4. Liquidity must be > $1M
              5. NEVER sell volatile or unverified tokens
              6. Provide brief reason for each sale decision

              Return JSON object with tokenSales array.`,

    )

    console.log('🤖 LLM Decision:', result.object);
    return result.object.tokenSales;

  } catch (error) {
    console.error('Error consulting LLM for token sales:', error);
    return null;
  }
}
