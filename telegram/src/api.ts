// API client to communicate with the backend
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:3000';

export interface User {
  id: string;
  telegramId: string;
  publicKey: string;
}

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

export interface Balances {
  solBalance: number;
  tokenBalances: Array<{
    mint: string;
    balance: number;
    symbol?: string;
    name?: string;
    decimals?: number;
  }>;
}

export interface SwapResult {
  success: boolean;
  signature?: string;
  message?: string;
  error?: string;
}

export interface LimitOrder {
  id: string;
  userId: number;
  orderAccount: string;
  inputMint: string;
  outputMint: string;
  makingAmount: string;
  takingAmount: string;
  amount: number;
  targetPrice: number;
  currentPrice: number;
  side: 'buy' | 'sell';
  status: 'pending' | 'executed' | 'cancelled' | 'expired';
  createdAt: string;
  expiresAt?: string;
  requestId: string;
  tokenData?: any;
}

export interface LimitOrderResult {
  success: boolean;
  order?: LimitOrder;
  message?: string;
  error?: string;
}

export interface Vault {
  id: string;
  name: string;
  description?: string;
  walletPubkey: string;
  traderTelegramIds: string;
  totalShares: bigint;
  totalSolDeposited: bigint;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateVaultResponse {
  success: boolean;
  vault?: Vault;
  message?: string;
  error?: string;
}

export interface DepositResponse {
  success: boolean;
  signature?: string;
  newShares?: string;
  totalVaultShares?: string;
  message?: string;
  error?: string;
}

export class BackendAPI {
  private baseUrl: string;

  constructor(baseUrl: string = BACKEND_URL) {
    this.baseUrl = baseUrl;
  }

  async createOrGetUser(telegramId: string, username?: string): Promise<{ user: User } | null> {
    try {
      const response = await fetch(`${this.baseUrl}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ telegramId, username }),
      });

      if (!response.ok) {
        console.error('Failed to create/get user:', response.statusText);
        return null;
      }

      const data = await response.json() as { user: User };
      return data;
    } catch (error) {
      console.error('Error creating/getting user:', error);
      return null;
    }
  }

  async getUser(telegramId: string): Promise<{ user: User } | null> {
    try {
      const response = await fetch(`${this.baseUrl}/users/${telegramId}`);

      if (!response.ok) {
        return null;
      }

      const data = await response.json() as { user: User };
      return data;
    } catch (error) {
      console.error('Error fetching user:', error);
      return null;
    }
  }

  async getTokenData(input: string): Promise<TokenResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/token-data?input=${encodeURIComponent(input)}`);

      if (!response.ok) {
        return {
          requestId: 'api',
          status: 'error',
          error: 'Service temporarily unavailable'
        };
      }

      const data = await response.json() as TokenResponse;
      return data;
    } catch (error) {
      console.error('Error fetching token data:', error);
      return {
        requestId: 'api',
        status: 'error',
        error: 'Service temporarily unavailable'
      };
    }
  }

  async getBalances(publicKey: string): Promise<Balances | null> {
    try {
      const response = await fetch(`${this.baseUrl}/balances/${publicKey}`);

      if (!response.ok) {
        console.error('Failed to fetch balances:', response.statusText);
        return null;
      }

      const data = await response.json() as Balances;
      return data;
    } catch (error) {
      console.error('Error fetching balances:', error);
      return null;
    }
  }

  async executeSwap(params: {
    telegramId: string;
    inputMint: string;
    outputMint: string;
    amount: number;
    slippageBps: number;
  }): Promise<SwapResult> {
    try {
      const response = await fetch(`${this.baseUrl}/swap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tgId: params.telegramId,
          inputMint: params.inputMint,
          outputMint: params.outputMint,
          amount: params.amount,
          slippageBps: params.slippageBps,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Swap failed'
        };
      }

      const data = await response.json() as SwapResult;
      return data;
    } catch (error) {
      console.error('Error executing swap:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Swap failed'
      };
    }
  }

  async getTokenBalance(publicKey: string, tokenMint: string): Promise<{ balance: number; symbol?: string; name?: string; decimals?: number } | null> {
    try {
      const response = await fetch(`${this.baseUrl}/token-balance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          publicKey,
          tokenMint
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json() as any;
      return result;
    } catch (error) {
      console.error('Failed to get token balance:', error);
      return null;
    }
  }

  async createLimitOrder(params: {
    telegramId: string;
    inputMint: string;
    outputMint: string;
    targetPrice: number;
    amount: number;
    currentPrice: number;
    side: 'buy' | 'sell';
  }): Promise<LimitOrderResult> {
    try {
      const response = await fetch(`${this.baseUrl}/limit-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tgId: params.telegramId,
          inputMint: params.inputMint,
          outputMint: params.outputMint,
          targetPrice: params.targetPrice,
          amount: params.amount,
          currentPrice: params.currentPrice,
          side: params.side
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Failed to create limit order'
        };
      }

      const data = await response.json() as { success: boolean; order?: LimitOrder; message?: string; error?: string };
      return data;
    } catch (error) {
      console.error('Error creating limit order:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create limit order'
      };
    }
  }

  async createDCAOrder(params: {
    telegramId: string;
    inputMint: string;
    outputMint: string;
    amount: number;
    transactionCount: number;
    interval: string;
    slippage: number;
  }): Promise<LimitOrderResult> {
    try {
      const response = await fetch(`${this.baseUrl}/dca-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tgId: params.telegramId,
          inputMint: params.inputMint,
          outputMint: params.outputMint,
          amount: params.amount,
          transactionCount: params.transactionCount,
          interval: params.interval,
          slippage: params.slippage
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Failed to create DCA order'
        };
      }

      const data = await response.json() as { success: boolean; order?: LimitOrder; message?: string; error?: string };
      return data;
    } catch (error) {
      console.error('Error creating DCA order:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create DCA order'
      };
    }
  }

  async cancelLimitOrder(telegramId: string, orderId: string): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
      const response = await fetch(`${this.baseUrl}/limit-order/${orderId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ telegramId }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Failed to cancel limit order'
        };
      }

      const data = await response.json() as { success: boolean; message?: string; error?: string };
      return data;
    } catch (error) {
      console.error('Error cancelling limit order:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to cancel limit order'
      };
    }
  }

  async getLimitOrders(telegramId: string): Promise<{ success: boolean; activeOrders?: any[]; orderHistory?: any[]; error?: string }> {
    try {
      const response = await fetch(`${this.baseUrl}/limit-orders/${telegramId}`);

      if (!response.ok) {
        console.error('Failed to fetch limit orders:', response.statusText);
        return {
          success: false,
          error: 'Failed to fetch limit orders'
        };
      }

      const data = await response.json() as { success: boolean; activeOrders?: any[]; orderHistory?: any[]; error?: string };
      return data;
    } catch (error) {
      console.error('Error fetching limit orders:', error);
      return {
        success: false,
        error: 'Failed to fetch limit orders'
      };
    }
  }

  async getDCAOrders(telegramId: string): Promise<{ success: boolean; activeOrders?: any[]; orderHistory?: any[]; error?: string }> {
    try {
      const response = await fetch(`${this.baseUrl}/dca-orders/${telegramId}`);

      if (!response.ok) {
        console.error('Failed to fetch DCA orders:', response.statusText);
        return {
          success: false,
          error: 'Failed to fetch DCA orders'
        };
      }

      const data = await response.json() as { success: boolean; activeOrders?: any[]; orderHistory?: any[]; error?: string };
      return data;
    } catch (error) {
      console.error('Error fetching DCA orders:', error);
      return {
        success: false,
        error: 'Failed to fetch DCA orders'
      };
    }
  }

  async createVault(params: {
    name: string;
    description?: string;
    chatId: string;
    groupChatUsers: string[];
  }): Promise<CreateVaultResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/vaults`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Failed to create vault'
        };
      }

      const data = await response.json() as CreateVaultResponse;
      return data;
    } catch (error) {
      console.error('Error creating vault:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create vault'
      };
    }
  }

  async depositToVault(params: {
    chatId: string;
    telegramId: string;
    amount: number;
  }): Promise<DepositResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/deposit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Failed to deposit'
        };
      }

      const data = await response.json() as DepositResponse;

      return data;
    } catch (error) {
      console.error('Error depositing to vault:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to deposit'
      };
    }
  }

  async vaultSwap(params: {
    chatId: string;
    traderTgId: string;
    inputMint: string;
    outputMint: string;
    amount: number;
    slippageBps: number;
  }): Promise<SwapResult> {
    try {
      const response = await fetch(`${this.baseUrl}/vault/swap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Failed to execute vault swap'
        };
      }

      const result = await response.json() as { success: boolean; signature?: string; message?: string; error?: string };
      return result;
    } catch (error) {
      console.error('Failed to execute vault swap:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to execute vault swap'
      };
    }
  }

  async vaultCreateDCAOrder(params: {
    chatId: string;
    traderTgId: string;
    inputMint: string;
    outputMint: string;
    amount: number;
    transactionCount: number;
    interval: string;
    slippage: number;
  }): Promise<LimitOrderResult> {
    try {
      const response = await fetch(`${this.baseUrl}/vault/dca-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Failed to create vault DCA order'
        };
      }

      const result = await response.json() as { success: boolean; order?: any; message?: string; error?: string };
      return result;
    } catch (error) {
      console.error('Failed to create vault DCA order:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create vault DCA order'
      };
    }
  }

  async vaultCreateLimitOrder(params: {
    chatId: string;
    traderTgId: string;
    inputMint: string;
    outputMint: string;
    targetPrice: number;
    amount: number;
    currentPrice: number;
    side: 'buy' | 'sell';
  }): Promise<LimitOrderResult> {
    try {
      const response = await fetch(`${this.baseUrl}/vault/limit-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        return {
          success: false,
          error: errorData.error || 'Failed to create vault limit order'
        };
      }

      const result = await response.json() as { success: boolean; order?: any; message?: string; error?: string };
      return result;
    } catch (error) {
      console.error('Failed to create vault limit order:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create vault limit order'
      };
    }
  }
}
