import type { TokenDataResponse } from './api';

export type UserState =
  | 'idle'
  | 'token_displayed'
  | 'awaiting_custom_amount'
  | 'awaiting_limit_target_price'
  | 'awaiting_limit_order_amount'
  | 'awaiting_limit_sell_percentage'
  | 'awaiting_limit_sell_custom_amount'
  | 'awaiting_dca_interval'
  | 'awaiting_dca_transaction_count'
  | 'awaiting_dca_slippage'
  | 'awaiting_dca_amount_input'
  | 'awaiting_vault_name'
  | 'awaiting_vault_description'
  | 'awaiting_deposit_amount'
  | 'awaiting_withdrawal_custom_amount';

export interface UserContext {
  state: UserState;
  tokensByMessage: Map<number, TokenDataResponse>;  // Message-scoped token cache
  pendingAction?: 'swap' | 'limit' | 'dca' | 'sell';
  pendingMessageId?: number | string;  // For custom amount flows (string for token mints in sell)
  pendingTokenAddress?: string;  // Token address for pending actions
  timestamp: number;
  // Limit order creation data
  limitOrderData?: {
    side: 'buy' | 'sell';
    targetPrice?: number;
    amount?: number;
    percentage?: number; // For sell orders: percentage of holdings (25, 50, 100) or -1 for custom
    tokenAddress?: string;
    tokenData?: TokenDataResponse;
    tokenBalance?: number; // For sell orders
    currentPrice?: number; // Current price when order was created
  };

  // DCA configuration data
  dcaConfig?: {
    interval: string; // "10m", "1h", "1d", etc.
    transactionCount: number; // Number of transactions
    slippage: number; // Slippage percentage
    amount: number; // Total SOL amount
    tokenData?: TokenDataResponse;
    messageId?: number; // ID of the original DCA config message to edit
  };

  // Vault creation data
  vaultCreation?: {
    name?: string;
    description?: string;
    groupChatId?: string; // For group chat context
  };

  // Deposit data
  depositData?: {
    vaultId?: string;
    groupChatId?: string; // For group chat context
  };

  // Withdrawal data
  withdrawalData?: {
    chatId: string;
    totalShares: string;
    shareValue: string;
    percentage?: number; // For percentage-based withdrawals (25, 50, 75, 100)
  };
}

// Global state storage
export const userContexts = new Map<string, UserContext>();

// Simple state management for token caching
export class TokenStateMachine {
  static getContext(telegramId: string): UserContext {
    if (!userContexts.has(telegramId)) {
      userContexts.set(telegramId, {
        state: 'idle',
        tokensByMessage: new Map(),
        timestamp: Date.now()
      });
    }
    return userContexts.get(telegramId)!;
  }

  static setTokenDisplayed(telegramId: string, tokenData: TokenDataResponse, messageId: number): void {
    const context = this.getContext(telegramId);
    context.tokensByMessage.set(messageId, tokenData);
    context.state = 'token_displayed';
    context.timestamp = Date.now();
  }

  static setAwaitingLimitOrder(telegramId: string, side: 'buy' | 'sell', tokenAddress: string): void {
    const context = this.getContext(telegramId);
    context.state = 'awaiting_limit_target_price';
    context.limitOrderData = {
      side,
      tokenAddress
    };
    context.timestamp = Date.now();
  }

  static getTokenForMessage(telegramId: string, messageId: number): TokenDataResponse | undefined {
    const context = this.getContext(telegramId);
    const tokenData = context.tokensByMessage.get(messageId);
    return tokenData;
  }

  static setAwaitingCustomAmount(telegramId: string, action: 'swap' | 'limit' | 'dca' | 'sell', messageId?: number | string, tokenAddress?: string): void {
    const context = this.getContext(telegramId);
    // For sell actions, we directly handle the amount input without changing state
    if (action === 'sell') {
      context.pendingAction = action;
      context.pendingMessageId = messageId;
      context.timestamp = Date.now();
      return;
    }

    // For swap, we use the custom amount state
    if (action === 'swap') {
      context.state = 'awaiting_custom_amount';
      context.pendingAction = action;
      context.pendingMessageId = messageId;
      context.pendingTokenAddress = tokenAddress;
      context.timestamp = Date.now();
      return;
    }

    // For other actions, we use the specific awaiting states
    context.state = action === 'limit' ? 'awaiting_limit_target_price' :
                   'awaiting_dca_amount_input';
    context.pendingAction = action;
    context.pendingMessageId = messageId;
    context.timestamp = Date.now();
  }

  static startLimitOrderCreation(telegramId: string, side: 'buy' | 'sell', tokenData: TokenDataResponse, messageId: number): void {
    const context = this.getContext(telegramId);
    context.state = 'awaiting_limit_target_price';
    context.pendingAction = 'limit';
    context.pendingMessageId = messageId;
    context.limitOrderData = {
      side,
      tokenData
    };
    context.timestamp = Date.now();
  }

  static setLimitOrderTargetPrice(telegramId: string, targetPrice: number): void {
    const context = this.getContext(telegramId);
    if (context.limitOrderData) {
      context.limitOrderData.targetPrice = targetPrice;
      // For sell orders, go to percentage selection, for buy orders go to amount input
      if (context.limitOrderData.side === 'sell') {
        context.state = 'awaiting_limit_sell_percentage';
      } else {
        context.state = 'awaiting_limit_order_amount';
      }
      context.timestamp = Date.now();
    }
  }

  static setLimitOrderPercentage(telegramId: string, percentage: number): void {
    const context = this.getContext(telegramId);
    if (context.limitOrderData) {
      context.limitOrderData.percentage = percentage;
      if (percentage === -1) { // Custom amount
        context.state = 'awaiting_limit_sell_custom_amount';
      } else {
        context.state = 'awaiting_limit_order_amount';
      }
      context.timestamp = Date.now();
    }
  }

  static getLimitOrderData(telegramId: string) {
    const context = this.getContext(telegramId);
    return context.limitOrderData;
  }

  static clearLimitOrderData(telegramId: string): void {
    const context = this.getContext(telegramId);
    context.limitOrderData = undefined;
    context.timestamp = Date.now();
  }

  static startDCAConfig(telegramId: string, tokenData: TokenDataResponse, messageId: number): void {
    const context = this.getContext(telegramId);
    context.state = 'token_displayed';
    context.dcaConfig = {
      interval: '10m',
      transactionCount: 10,
      slippage: 10,
      amount: 5.0,
      tokenData
    };
    context.pendingAction = 'dca';
    context.pendingMessageId = messageId;
    context.timestamp = Date.now();
  }

  static setDCAInterval(telegramId: string, interval: string): void {
    const context = this.getContext(telegramId);
    if (context.dcaConfig) {
      context.dcaConfig.interval = interval;
      context.state = 'token_displayed'; // Back to main DCA menu
      context.timestamp = Date.now();
    }
  }

  static setDCATransactionCount(telegramId: string, count: number): void {
    const context = this.getContext(telegramId);
    if (context.dcaConfig) {
      context.dcaConfig.transactionCount = count;
      context.state = 'token_displayed'; // Back to main DCA menu
      context.timestamp = Date.now();
    }
  }

  static setDCASlippage(telegramId: string, slippage: number): void {
    const context = this.getContext(telegramId);
    if (context.dcaConfig) {
      context.dcaConfig.slippage = slippage;
      context.state = 'token_displayed'; // Back to main DCA menu
      context.timestamp = Date.now();
    }
  }

  static setDCAAmount(telegramId: string, amount: number): void {
    const context = this.getContext(telegramId);
    if (context.dcaConfig) {
      context.dcaConfig.amount = amount;
      context.state = 'token_displayed'; // Back to main DCA menu
      context.timestamp = Date.now();
    }
  }

  static getDCAConfig(telegramId: string) {
    const context = this.getContext(telegramId);
    return context.dcaConfig;
  }

  static clearDCAConfig(telegramId: string): void {
    const context = this.getContext(telegramId);
    context.dcaConfig = undefined;
    context.state = 'idle';
    context.timestamp = Date.now();
  }

  static setIdle(telegramId: string): void {
    const context = this.getContext(telegramId);
    context.state = 'idle';
    context.pendingAction = undefined;
    context.pendingMessageId = undefined;
    context.timestamp = Date.now();
  }

  static isAwaitingAmount(telegramId: string): boolean {
    const context = this.getContext(telegramId);
    return ['awaiting_limit_target_price', 'awaiting_limit_order_amount', 'awaiting_limit_sell_percentage', 'awaiting_limit_sell_custom_amount', 'awaiting_dca_interval', 'awaiting_dca_transaction_count', 'awaiting_dca_slippage', 'awaiting_dca_amount_input', 'awaiting_deposit_amount', 'awaiting_withdrawal_custom_amount'].includes(context.state);
  }

  static getPendingAction(telegramId: string): 'swap' | 'limit' | 'dca' | 'sell' | undefined {
    return this.getContext(telegramId).pendingAction;
  }

  static getPendingMessageId(telegramId: string): number | string | undefined {
    return this.getContext(telegramId).pendingMessageId;
  }

  // Vault creation methods
  static startVaultCreation(telegramId: string, groupChatId: string): void {
    const context = this.getContext(telegramId);
    context.state = 'awaiting_vault_name';
    context.vaultCreation = {
      groupChatId
    };
    context.timestamp = Date.now();
  }

  static setVaultName(telegramId: string, name: string): void {
    const context = this.getContext(telegramId);
    if (context.vaultCreation) {
      context.vaultCreation.name = name;
      context.state = 'awaiting_vault_description';
      context.timestamp = Date.now();
    }
  }

  static setVaultDescription(telegramId: string, description?: string): void {
    const context = this.getContext(telegramId);
    if (context.vaultCreation) {
      context.vaultCreation.description = description;
      context.timestamp = Date.now();
    }
  }

  static getVaultCreationData(telegramId: string) {
    const context = this.getContext(telegramId);
    return context.vaultCreation;
  }

  static clearVaultCreationData(telegramId: string): void {
    const context = this.getContext(telegramId);
    context.vaultCreation = undefined;
    context.state = 'idle';
    context.timestamp = Date.now();
  }

  // Deposit methods
  static startDeposit(telegramId: string, vaultId: string, groupChatId: string): void {
    const context = this.getContext(telegramId);
    context.state = 'awaiting_deposit_amount';
    context.depositData = {
      vaultId,
      groupChatId
    };
    context.timestamp = Date.now();
  }

  static getDepositData(telegramId: string) {
    const context = this.getContext(telegramId);
    return context.depositData;
  }

  static startWithdrawalCustomAmount(telegramId: string, chatId: string, totalShares: string, shareValue: string): void {
    const context = this.getContext(telegramId);
    context.state = 'awaiting_withdrawal_custom_amount';
    context.withdrawalData = {
      chatId,
      totalShares,
      shareValue
    };
    context.timestamp = Date.now();
  }

  static getWithdrawalData(telegramId: string) {
    const context = this.getContext(telegramId);
    return context.withdrawalData;
  }

  static clearDepositData(telegramId: string): void {
    const context = this.getContext(telegramId);
    context.depositData = undefined;
    context.state = 'idle';
  }

  static clearWithdrawalData(telegramId: string): void {
    const context = this.getContext(telegramId);
    context.withdrawalData = undefined;
    context.state = 'idle';
    context.timestamp = Date.now();
  }

  // Cleanup old contexts (older than 10 minutes)
  static cleanup(): void {
    const now = Date.now();
    const timeout = 10 * 60 * 1000; // 10 minutes

    for (const [telegramId, context] of userContexts.entries()) {
      if (now - context.timestamp > timeout) {
        userContexts.delete(telegramId);
      }
    }
  }

  // Start cleanup interval
  static startCleanup(): void {
    setInterval(() => this.cleanup(), 5 * 60 * 1000); // Run every 5 minutes
  }
}
