// Type definitions for the Telegram bot
import type { Context } from 'telegraf';
import type { Scenes } from 'telegraf';

export interface User {
  id: string;
  telegramId: string;
  publicKey: string;
  telegramUsername?: string;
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

export interface WithdrawResponse {
  success: boolean;
  signature?: string;
  solReceived?: string;
  newUserShares?: string;
  message?: string;
  error?: string;
}

// Scene session data types
export interface AuthSession {
  telegramId: string;
  username?: string;
}

export interface VaultCreationSession {
  name?: string;
  description?: string;
  groupChatId: string;
}

export interface DepositSession {
  vaultId: string;
  groupChatId: string;
  amount?: number;
}

export interface WithdrawalSession {
  chatId: string;
  totalShares: string;
  shareValue: string;
  sharePrice?: string;
  amount?: number;
  percentage?: number;
  customMode?: boolean;
}

export interface TradingSession {
  tokenAddress?: string;
  tokenData?: TokenDataResponse;
  action: 'swap' | 'limit' | 'dca';
  amount?: number;
  targetPrice?: number;
  interval?: string;
  transactionCount?: number;
  slippage?: number;
  messageId?: number; // ID of the original DCA menu message
  promptMessageId?: number; // ID of the temporary prompt message
  awaitingDCAConfig?: 'interval' | 'txns' | 'slippage' | 'amount'; // Current DCA config being awaited
  currentInterval?: string; // Current interval value for prompts
  currentTxns?: number; // Current transaction count for prompts
  currentSlippage?: number; // Current slippage value for prompts
}

export interface VotingSession {
  pollId?: string;
  targetUserId?: string;
  pollType?: 'add_trader' | 'remove_trader';
  vote?: 'yes' | 'no';
}

// Extended Telegraf context with session data
export interface BotContext extends Context {
  session: {
    auth?: AuthSession;
    vaultCreation?: VaultCreationSession;
    deposit?: DepositSession;
    withdrawal?: WithdrawalSession;
    trading?: TradingSession;
    voting?: VotingSession;
  };
}

// Scene context type (use Telegraf's built-in scene context with our session middleware)
export type SceneContext = Scenes.SceneContext;
