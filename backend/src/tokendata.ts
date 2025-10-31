import { createErrorFromException } from './errors.ts';

export interface TokenDataResponse {
  is_valid: boolean;
  token_address?: string;
  token_name?: string;
  token_symbol?: string;
  price_usd?: number;
  liquidity_usd?: number;
  market_cap?: number;
  holder_count?: number;
  organic_score?: number;
  organic_score_label?: string;
  is_verified?: boolean;
  tags?: string[];
  price_change_5m?: number;
  price_change_1h?: number;
  price_change_6h?: number;
  price_change_24h?: number;
  mint_authority_disabled?: boolean;
  freeze_authority_disabled?: boolean;
  top_holders_percentage?: number;
  risk_score?: number;
  lp_locked_percentage?: number;
  risks?: string[];
  error?: string;
}

export interface TokenResponse {
  requestId: string;
  status: 'success' | 'error';
  data?: TokenDataResponse;
  error?: string;
}

// Jupiter API interfaces
interface JupiterStats {
  priceChange?: number;
}

interface JupiterAudit {
  mintAuthorityDisabled?: boolean;
  freezeAuthorityDisabled?: boolean;
  topHoldersPercentage?: number;
}

interface JupiterTokenData {
  name: string;
  symbol: string;
  usdPrice?: number;
  mcap?: number;
  liquidity?: number;
  holderCount?: number;
  organicScore?: number;
  organicScoreLabel?: string;
  isVerified?: boolean;
  tags?: string[];
  stats5m?: JupiterStats;
  stats1h?: JupiterStats;
  stats6h?: JupiterStats;
  stats24h?: JupiterStats;
  audit?: JupiterAudit;
}

// DEX Screener API interfaces
interface DexToken {
  address: string;
  name: string;
  symbol: string;
}

interface PairLiquidity {
  usd?: number;
}

interface DexPair {
  baseToken: DexToken;
  priceUsd?: string;
  liquidity?: PairLiquidity;
}

interface DexResponse {
  pairs?: DexPair[];
}

// RugCheck API interfaces
interface RugRisk {
  name?: string;
}

interface RugSummary {
  score?: number;
  lpLockedPct?: number;
  risks?: RugRisk[];
}

// Express route handler
import { Request, Response } from 'express';

export async function getTokenData(req: Request, res: Response) {
  try {
    const { input } = req.query;

    if (!input || typeof input !== 'string') {
      return res.status(400).json({ error: 'input parameter is required' });
    }

    console.log(`📤 Fetching token data for: ${input}`);
    const tokenDataClient = new TokenDataClient();
    const response = await tokenDataClient.requestTokenData(input);

    res.json(response);
  } catch (error) {
    console.error('Error fetching token data:', error);
    res.status(500).json({
      requestId: 'api',
      status: 'error',
      error: 'Service temporarily unavailable'
    });
  }
}

export class TokenDataClient {
  private alchemyUrl: string;

  constructor() {
    this.alchemyUrl = process.env.ALCHEMY_SOLANA_URL!;
  }

  /**
   * Fetch token data directly from APIs
   */
  async requestTokenData(input: string): Promise<TokenResponse> {
    try {
      const parsed = this.parseInput(input);

      switch (parsed.type) {
        case 'address':
          return await this.handleAddress(parsed.value);
        case 'url':
          return await this.handleUrl(parsed.value);
        default:
          return {
            requestId: 'direct',
            status: 'error',
            error: 'Unknown input format'
          };
      }
    } catch (error) {
      console.error('Error in requestTokenData:', error);
      const appError = createErrorFromException(error);
      return {
        requestId: 'direct',
        status: 'error',
        error: appError.userMessage
      };
    }
  }

  private parseInput(input: string): { type: 'address' | 'url' | 'unknown'; value: string } {
    const trimmed = input.trim();
    // Check if it's a Solana address (base58, ~32-44 chars)
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
      return { type: 'address', value: trimmed };
    }

    // Check if it's a URL
    try {
      const url = new URL(trimmed);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return { type: 'url', value: trimmed };
      }
    } catch {
      // Not a valid URL
    }

    // Try to extract an embedded base58 token address (e.g., pump fun codes)
    const embedded = trimmed.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
    if (embedded?.[0]) {
      return { type: 'address', value: embedded[0] };
    }

    return { type: 'unknown', value: input };
  }

  private async handleAddress(address: string): Promise<TokenResponse> {
    // Validate token mint
    const isValid = await this.isTokenMint(address);
    if (!isValid) {
      return {
        requestId: 'direct',
        status: 'error',
        data: {
          is_valid: false,
          error: 'Invalid token address'
        }
      };
    }

    // Fetch data from Jupiter and RugCheck in parallel
    const [jupiterData, rugcheckData] = await Promise.all([
      this.fetchJupiter(address),
      this.fetchRugCheck(address)
    ]);

    const response = this.buildResponse(address, null, jupiterData, rugcheckData);

    return {
      requestId: 'direct',
      status: 'success',
      data: response
    };
  }

  private async handleUrl(url: string): Promise<TokenResponse> {
    // Check if it's a DEX Screener URL
    if (url.includes('dexscreener.com')) {
      return await this.handleDexScreenerUrl(url);
    }

    // For other URLs, extract token address directly
    const tokenAddress = this.extractTokenFromUrl(url);
    if (!tokenAddress) {
      return {
        requestId: 'direct',
        status: 'error',
        data: {
          is_valid: false,
          error: 'Could not extract token from URL'
        }
      };
    }

    // Validate token mint
    const isValid = await this.isTokenMint(tokenAddress);
    if (!isValid) {
      return {
        requestId: 'direct',
        status: 'error',
        data: {
          is_valid: false,
          error: `Invalid token from URL`
        }
      };
    }

    // Fetch data from Jupiter and RugCheck in parallel
    const [jupiterData, rugcheckData] = await Promise.all([
      this.fetchJupiter(tokenAddress),
      this.fetchRugCheck(tokenAddress)
    ]);

    const response = this.buildResponse(tokenAddress, null, jupiterData, rugcheckData);

    return {
      requestId: 'direct',
      status: 'success',
      data: response
    };
  }

  private async handleDexScreenerUrl(url: string): Promise<TokenResponse> {
    // Extract pair ID from DEX Screener URL
    const pairId = this.extractDexPairId(url);
    if (!pairId) {
      return {
        requestId: 'direct',
        status: 'error',
        data: {
          is_valid: false,
          error: 'Could not extract pair ID from DEX Screener URL'
        }
      };
    }

    // Fetch pair data from DEX Screener API
    const pairData = await this.fetchDexPair(pairId);
    if (!pairData) {
      return {
        requestId: 'direct',
        status: 'error',
        data: {
          is_valid: false,
          error: 'Could not fetch pair data from DEX Screener'
        }
      };
    }

    const tokenAddress = pairData.baseToken.address;

    // Validate token mint
    const isValid = await this.isTokenMint(tokenAddress);
    if (!isValid) {
      return {
        requestId: 'direct',
        status: 'error',
        data: {
          is_valid: false,
          error: `Invalid token from DEX Screener pair`
        }
      };
    }

    // Fetch data from Jupiter and RugCheck in parallel
    const [jupiterData, rugcheckData] = await Promise.all([
      this.fetchJupiter(tokenAddress),
      this.fetchRugCheck(tokenAddress)
    ]);

    const response = this.buildResponse(tokenAddress, pairData, jupiterData, rugcheckData);

    return {
      requestId: 'direct',
      status: 'success',
      data: response
    };
  }

  private async isTokenMint(address: string): Promise<boolean> {
    try {
      const response = await fetch(this.alchemyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getAccountInfo',
          params: [address]
        })
      });

      if (!response.ok) return false;

      const data = await response.json() as any;
      const result = data.result?.value;
      if (!result) return false;

      const owner = result.owner;
      // Check if owner is the Token Program
      return owner === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
    } catch (error) {
      console.error('Error validating token mint:', error);
      return false;
    }
  }

  private async fetchJupiter(token: string): Promise<JupiterTokenData | null> {
    try {
      const response = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${token}`);
      if (!response.ok) return null;

      const data = await response.json() as JupiterTokenData[];
      return data.length > 0 ? data[0]! : null;
    } catch (error) {
      console.error('Error fetching Jupiter data:', error);
      return null;
    }
  }

  private async fetchRugCheck(token: string): Promise<RugSummary | null> {
    try {
      const response = await fetch(`https://api.rugcheck.xyz/v1/tokens/${token}/report/summary`);
      if (response.status === 404) return null;
      if (!response.ok) return null;

      return await response.json() as RugSummary;
    } catch (error) {
      console.error('Error fetching RugCheck data:', error);
      return null;
    }
  }

  private extractDexPairId(url: string): string | null {
    try {
      const urlObj = new URL(url);
      const path = urlObj.pathname;

      // DEX Screener URL format: /solana/{pair_id}
      const match = path.match(/\/solana\/([a-zA-Z0-9]+)/);
      return match?.[1] || null;
    } catch (error) {
      console.error('Error extracting DEX pair ID from URL:', error);
      return null;
    }
  }

  private extractTokenFromUrl(url: string): string | null {
    try {
      const urlObj = new URL(url);
      const hostname = urlObj.hostname.toLowerCase();
      const path = urlObj.pathname;

      // Pump.fun
      if (hostname.includes('pump.fun')) {
        const match = path.match(/\/coin\/([A-Za-z0-9]+)/);
        return match?.[1] || null;
      }

      // Solscan
      if (hostname.includes('solscan.io')) {
        const match = path.match(/\/token\/([A-Za-z0-9]+)/);
        return match?.[1] || null;
      }

      // Direct token address in path
      const match = path.match(/\/([A-Za-z0-9]{32,44})/);
      return match?.[1] || null;
    } catch (error) {
      console.error('Error extracting token from URL:', error);
      return null;
    }
  }

  private async fetchDexPair(pairId: string): Promise<DexPair | null> {
    try {
      const response = await fetch(`https://api.dexscreener.com/latest/dex/pairs/solana/${pairId}`);
      if (!response.ok) return null;

      const data = await response.json() as DexResponse;
      return data.pairs?.[0] || null;
    } catch (error) {
      console.error('Error fetching DEX pair data:', error);
      return null;
    }
  }

  private buildResponse(
    tokenAddr: string,
    pairData: DexPair | null,
    jupiterData: JupiterTokenData | null,
    rugcheckData: RugSummary | null
  ): TokenDataResponse {
    const response: TokenDataResponse = {
      is_valid: true,
      token_address: tokenAddr,
    };

    // Fill from pair data if available (DEX Screener)
    if (pairData) {
      response.token_name = pairData.baseToken.name;
      response.token_symbol = pairData.baseToken.symbol;
      if (pairData.priceUsd) {
        response.price_usd = parseFloat(pairData.priceUsd);
      }
      if (pairData.liquidity?.usd) {
        response.liquidity_usd = pairData.liquidity.usd;
      }
    }

    // Fill from Jupiter data (will override pair data if available)
    if (jupiterData) {
      if (!response.token_name) response.token_name = jupiterData.name;
      if (!response.token_symbol) response.token_symbol = jupiterData.symbol;
      if (!response.price_usd) response.price_usd = jupiterData.usdPrice;
      if (!response.liquidity_usd) response.liquidity_usd = jupiterData.liquidity;

      response.market_cap = jupiterData.mcap;
      response.holder_count = jupiterData.holderCount;
      response.organic_score = jupiterData.organicScore;
      response.organic_score_label = jupiterData.organicScoreLabel;
      response.is_verified = jupiterData.isVerified;
      response.tags = jupiterData.tags;

      response.price_change_5m = jupiterData.stats5m?.priceChange;
      response.price_change_1h = jupiterData.stats1h?.priceChange;
      response.price_change_6h = jupiterData.stats6h?.priceChange;
      response.price_change_24h = jupiterData.stats24h?.priceChange;

      if (jupiterData.audit) {
        response.mint_authority_disabled = jupiterData.audit.mintAuthorityDisabled;
        response.freeze_authority_disabled = jupiterData.audit.freezeAuthorityDisabled;
        response.top_holders_percentage = jupiterData.audit.topHoldersPercentage;
      }
    }

    // Fill from RugCheck data
    if (rugcheckData) {
      response.risk_score = rugcheckData.score;
      response.lp_locked_percentage = rugcheckData.lpLockedPct;
      if (rugcheckData.risks) {
        response.risks = rugcheckData.risks
          .filter(risk => risk.name)
          .map(risk => risk.name!);
      }
    }

    return response;
  }
}
