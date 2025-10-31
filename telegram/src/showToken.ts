// Import TokenDataResponse from api
import type { TokenDataResponse } from './api';

/**
 * Formats a comprehensive token response for display to users
 * Similar to BonkBot's interface but with enhanced security analysis
 */
// Helper function to normalize data from token data interface
function normalizeTokenData(result: TokenDataResponse) {
  return {
    isValid: result.is_valid,
    tokenAddress: result.token_address,
    tokenName: result.token_name,
    tokenSymbol: result.token_symbol,
    priceUsd: result.price_usd,
    liquidityUsd: result.liquidity_usd,
    marketCap: result.market_cap,
    holderCount: result.holder_count,
    organicScore: result.organic_score,
    organicScoreLabel: result.organic_score_label,
    isVerified: result.is_verified,
    tags: result.tags,
    priceChange5m: result.price_change_5m,
    priceChange1h: result.price_change_1h,
    priceChange6h: result.price_change_6h,
    priceChange24h: result.price_change_24h,
    mintAuthorityDisabled: result.mint_authority_disabled,
    freezeAuthorityDisabled: result.freeze_authority_disabled,
    topHoldersPercentage: result.top_holders_percentage,
    riskScore: result.risk_score,
    lpLockedPercentage: result.lp_locked_percentage,
    risks: result.risks?.map((risk: string) => ({ name: risk, level: 'high', description: '', score: 0 })),
    error: result.error
  };
}

export function formatTokenResponse(result: TokenDataResponse): string {
  // Normalize the data structure
  const normalized = normalizeTokenData(result);

  if (!normalized.isValid) {
    let response = `❌ <b>${normalized.error || 'Invalid token'}</b>`;

    if (normalized.tokenAddress) {
      response += `\n<b>Address:</b> <code>${normalized.tokenAddress}</code>`;
    }

    return response;
  }

  // Format comprehensive token response like BonkBot
  let response = `<b>${normalized.tokenName}</b> | <b>${normalized.tokenSymbol}</b> | <code>${normalized.tokenAddress}</code>\n`;

  // Add explorer and chart links
  response += `<b>Explorer</b> | <b>Chart</b>\n\n`;

  // Price and market data
  if (normalized.priceUsd) {
    const priceUSD = typeof normalized.priceUsd === 'string' ? parseFloat(normalized.priceUsd) : normalized.priceUsd;
    const solPriceUSD = 150.0; // Fallback SOL price in USD
    const priceSOL = priceUSD / solPriceUSD;

    // Format price in SOL
    if (priceSOL < 0.0001) {
      // For very small prices, show more decimal places
      response += `Price: <b>${priceSOL.toFixed(8)}</b> SOL\n`;
    } else if (priceSOL < 0.01) {
      response += `Price: <b>${priceSOL.toFixed(6)}</b> SOL\n`;
    } else {
      response += `Price: <b>${priceSOL.toFixed(4)}</b> SOL\n`;
    }
  }

  // Price changes with bold formatting for percentages only
  let priceChanges = [];
  if (normalized.priceChange5m !== undefined && normalized.priceChange5m !== null) {
    const change = normalized.priceChange5m; // Jupiter API already provides percentage values
    const formattedChange = change.toFixed(2);
    const sign = change >= 0 ? '+' : '';
    priceChanges.push(`5m: <b>${sign}${formattedChange}%</b>`);
  }
  if (normalized.priceChange1h !== undefined && normalized.priceChange1h !== null) {
    const change = normalized.priceChange1h; // Jupiter API already provides percentage values
    const formattedChange = change.toFixed(2);
    const sign = change >= 0 ? '+' : '';
    priceChanges.push(`1h: <b>${sign}${formattedChange}%</b>`);
  }
  if (normalized.priceChange6h !== undefined && normalized.priceChange6h !== null) {
    const change = normalized.priceChange6h; // Jupiter API already provides percentage values
    const formattedChange = change.toFixed(2);
    const sign = change >= 0 ? '+' : '';
    priceChanges.push(`6h: <b>${sign}${formattedChange}%</b>`);
  }
  if (normalized.priceChange24h !== undefined && normalized.priceChange24h !== null) {
    const change = normalized.priceChange24h; // Jupiter API already provides percentage values
    const formattedChange = change.toFixed(2);
    const sign = change >= 0 ? '+' : '';
    priceChanges.push(`24h: <b>${sign}${formattedChange}%</b>`);
  }
  if (priceChanges.length > 0) {
    response += `${priceChanges.join(', ')}\n`;
  }

  // Market cap
  if (normalized.marketCap !== undefined && normalized.marketCap !== null) {
    const marketCapUSD = normalized.marketCap;
    const solPriceUSD = 150.0; // Fallback SOL price in USD
    const marketCapSOL = marketCapUSD / solPriceUSD;

    if (marketCapSOL >= 1000000) {
      response += `Market Cap: <b>${(marketCapSOL / 1000000).toFixed(2)}M</b> SOL\n`;
    } else if (marketCapSOL >= 1000) {
      response += `Market Cap: <b>${(marketCapSOL / 1000).toFixed(2)}K</b> SOL\n`;
    } else {
      response += `Market Cap: <b>${marketCapSOL.toFixed(2)}</b> SOL\n`;
    }
  }

  // Liquidity
  if (normalized.liquidityUsd !== undefined && normalized.liquidityUsd !== null) {
    const liquidityUSD = normalized.liquidityUsd;
    const solPriceUSD = 150.0; // Fallback SOL price in USD
    const liquiditySOL = liquidityUSD / solPriceUSD;

    response += `Liquidity: <b>${liquiditySOL.toLocaleString()}</b> SOL\n`;
  }

  // Additional metrics
  if (normalized.holderCount !== undefined && normalized.holderCount !== null) {
    response += `Holders: <b>${normalized.holderCount.toLocaleString()}</b>\n`;
  }

  if (normalized.organicScore !== undefined && normalized.organicScore !== null) {
    response += `Organic Score: <b>${normalized.organicScore.toFixed(1)}</b> (${normalized.organicScoreLabel})\n`;
  }

  // Security info (keep reassuring items only; omit concentration % to avoid duplication/negativity)
  if (normalized.mintAuthorityDisabled !== undefined || normalized.freezeAuthorityDisabled !== undefined) {
    response += `\nSecurity:\n`;
    if (normalized.mintAuthorityDisabled) response += `✅ Mint Authority Disabled\n`;
    if (normalized.freezeAuthorityDisabled) response += `✅ Freeze Authority Disabled\n`;
  }

  // RugCheck minimal presentation (BonkBot-style)
  if (normalized.riskScore !== undefined && normalized.riskScore !== null) {
    const riskLabel = normalized.riskScore <= 30 ? 'Low' : normalized.riskScore <= 60 ? 'Medium' : 'Danger';
    const riskEmoji = riskLabel === 'Low' ? '🟢' : riskLabel === 'Medium' ? '🟡' : '🚨';
    const learnMoreLink = normalized.tokenAddress ? `https://rugcheck.xyz/tokens/${normalized.tokenAddress}` : undefined;
    if (learnMoreLink) {
      response += `\nRisk Level: ${riskLabel} ${riskEmoji} <a href="${learnMoreLink}">Learn more</a>\n`;
    } else {
      response += `\nRisk Level: ${riskLabel} ${riskEmoji}\n`;
    }

    // Show only two top risk highlights (neutral warning icon, no red circles)
    let showedRiskWarnings = false;
    if (normalized.risks && normalized.risks.length > 0) {
      const highlights = normalized.risks.slice(0, 2);
      highlights.forEach((risk: { name: string; level: string; description: string; score: number }) => {
        response += `⚠️ ${risk.name}\n`;
      });
      showedRiskWarnings = highlights.length > 0;
    }
  }

  return response;
}
