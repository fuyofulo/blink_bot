// API client to communicate with the backend
import type {
    User,
    TokenDataResponse,
    TokenResponse,
    Balances,
    SwapResult,
    LimitOrder,
    LimitOrderResult,
    Vault,
    CreateVaultResponse,
    DepositResponse,
    WithdrawResponse
  } from '../types/index.js';
  
  const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:3000';
  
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
  
    async withdrawFromVault(params: {
      chatId: string;
      telegramId: string;
      percentage?: number;
      customAmount?: number;
    }): Promise<WithdrawResponse> {
      try {
        const requestBody = {
          chatId: params.chatId,
          telegramId: params.telegramId,
          ...(params.percentage !== undefined && { percentage: params.percentage }),
          ...(params.customAmount !== undefined && { customAmount: params.customAmount })
        };
  
        const response = await fetch(`${this.baseUrl}/vault/withdraw`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestBody),
        });
  
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
          return {
            success: false,
            error: errorData.error || 'Failed to withdraw'
          };
        }
  
        const data = await response.json() as WithdrawResponse;
        return data;
      } catch (error) {
        console.error('Error withdrawing from vault:', error);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to withdraw'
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
  
    // Trader voting methods
    async getPotentialTraders(chatId: string): Promise<{ success: boolean; potentialTraders?: any[]; error?: string }> {
      try {
        const response = await fetch(`${this.baseUrl}/vault/potential-traders/${chatId}`);
  
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
          return {
            success: false,
            error: errorData.error || 'Failed to get potential traders'
          };
        }
  
        const result = await response.json() as { success: boolean; potentialTraders?: any[]; error?: string };
        return result;
      } catch (error) {
        console.error('Failed to get potential traders:', error);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get potential traders'
        };
      }
    }
  
    async getCurrentTraders(chatId: string): Promise<{ success: boolean; traders?: any[]; error?: string }> {
      try {
        const response = await fetch(`${this.baseUrl}/vault/current-traders/${chatId}`);
  
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
          return {
            success: false,
            error: errorData.error || 'Failed to get current traders'
          };
        }
  
        const result = await response.json() as { success: boolean; traders?: any[]; error?: string };
        return result;
      } catch (error) {
        console.error('Failed to get current traders:', error);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get current traders'
        };
      }
    }
  
    async getActiveTraderPoll(chatId: string): Promise<{ success: boolean; poll?: any; error?: string }> {
      try {
        const response = await fetch(`${this.baseUrl}/vault/active-trader-poll/${chatId}`);
  
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
          return {
            success: false,
            error: errorData.error || 'Failed to get active trader poll'
          };
        }
  
        const result = await response.json() as { success: boolean; poll?: any; error?: string };
        return result;
      } catch (error) {
        console.error('Failed to get active trader poll:', error);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get active trader poll'
        };
      }
    }
  
    async createTraderPoll(chatId: string, targetUserId: string, pollType: 'add_trader' | 'remove_trader', createdBy: string): Promise<{ success: boolean; poll?: any; error?: string }> {
      try {
        const response = await fetch(`${this.baseUrl}/vault/create-trader-poll`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            chatId,
            targetUserId,
            pollType,
            createdBy
          })
        });
  
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
          return {
            success: false,
            error: errorData.error || 'Failed to create trader poll'
          };
        }
  
        const result = await response.json() as { success: boolean; poll?: any; error?: string };
        return result;
      } catch (error) {
        console.error('Failed to create trader poll:', error);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to create trader poll'
        };
      }
    }
  
    async voteTraderPoll(pollId: string, voterTelegramId: string, vote: 'yes' | 'no'): Promise<{ success: boolean; error?: string }> {
      try {
        const response = await fetch(`${this.baseUrl}/vault/vote-trader-poll`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            pollId,
            voterTelegramId,
            vote
          })
        });
  
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
          return {
            success: false,
            error: errorData.error || 'Failed to vote on trader poll'
          };
        }
  
        const result = await response.json() as { success: boolean; error?: string };
        return result;
      } catch (error) {
        console.error('Failed to vote on trader poll:', error);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to vote on trader poll'
        };
      }
    }
  
    async resolveTraderPoll(pollId: string): Promise<{ success: boolean; result?: any; error?: string }> {
      try {
        const response = await fetch(`${this.baseUrl}/vault/resolve-trader-poll`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            pollId
          })
        });
  
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
          return {
            success: false,
            error: errorData.error || 'Failed to resolve trader poll'
          };
        }
  
        const result = await response.json() as { success: boolean; result?: any; error?: string };
        return result;
      } catch (error) {
        console.error('Failed to resolve trader poll:', error);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to resolve trader poll'
        };
      }
    }
  }
  