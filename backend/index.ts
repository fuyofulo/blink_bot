import express from 'express';

// Import the actual route handlers
import { healthCheck } from './src/health.ts';
import { createOrGetUser, getUser } from './src/users.ts';
import { getTokenData } from './src/tokendata.ts';
import { getBalances, getTokenBalanceEndpoint } from './src/balances.ts';
import { createDCA, createLimit, cancelLimit, getLimitOrders, getLimitOrdersFromJupiter, getDCAOrdersFromJupiter } from './src/orders.ts';
import { swap, vaultSwap, vaultCreateDCA, vaultCreateLimitOrder } from './src/trading.ts';
import { createVaultEndpoint } from './src/vaults.ts';
import { depositToVault } from './src/deposit.ts';
import { getVaultPortfolio } from './src/vaultPortfolio.ts';
import { getVaultShares } from './src/vaultShares.ts';
import { getVaultTraders } from './src/vaultTraders.ts';
import { getVaultShareholders } from './src/vaultShareholders.ts';
import { createTraderPoll, voteTraderPoll, resolveTraderPoll, getActiveTraderPoll, getPotentialTraders, getCurrentTraders } from './src/traderVoting.ts';
import { withdrawFromVault } from './src/withdraw.ts';

const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// API Routes using the actual handlers

// Health check
app.get('/health', healthCheck);

// User management
app.post('/users', createOrGetUser);
app.get('/users/:tgId', getUser);

// Vault management
app.post('/vaults', createVaultEndpoint);
app.post('/deposit', depositToVault);

// Token data
app.get('/token-data', getTokenData);

// Balances
app.get('/balances/:publicKey', getBalances);
app.post('/token-balance', getTokenBalanceEndpoint);

// Trading
app.post('/swap', swap);
app.post('/vault/swap', vaultSwap);

// DCA Orders
app.post('/dca-order', createDCA);
app.post('/vault/dca-order', vaultCreateDCA);
app.get('/dca-orders/:tgId', getDCAOrdersFromJupiter);

// Limit Orders
app.post('/limit-order', createLimit);
app.post('/vault/limit-order', vaultCreateLimitOrder);
app.delete('/limit-order/:orderId', cancelLimit);
app.get('/limit-orders/:tgId', getLimitOrdersFromJupiter);

// Vault portfolio
app.get('/vault/portfolio/:chatId', getVaultPortfolio);

// Vault shareholders (all depositors in vault)
app.get('/vault/shareholders/:chatId', getVaultShareholders);

// Vault shares (individual user)
app.get('/vault/shares/:chatId/:userId', getVaultShares);

// Vault traders
app.get('/vault/traders/:chatId', getVaultTraders);

// Trader voting
app.post('/vault/create-trader-poll', createTraderPoll);
app.post('/vault/vote-trader-poll', voteTraderPoll);
app.post('/vault/resolve-trader-poll', resolveTraderPoll);
app.get('/vault/active-trader-poll/:chatId', getActiveTraderPoll);
app.get('/vault/potential-traders/:chatId', getPotentialTraders);
app.get('/vault/current-traders/:chatId', getCurrentTraders);

// Vault withdrawal
app.post('/vault/withdraw', withdrawFromVault);

app.listen(port, () => {
  console.log(`🚀 Backend server running on port ${port}`);
});