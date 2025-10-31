import express, { Request, Response } from 'express';

// Import the actual route handlers
import { healthCheck } from './src/health.js';
import { createOrGetUser, getUser } from './src/users.js';
import { getTokenData } from './src/tokendata.js';
import { getBalances, getTokenBalanceEndpoint } from './src/balances.js';
import { createDCA, createLimit, cancelLimit, getLimitOrders, getLimitOrdersFromJupiter, getDCAOrdersFromJupiter } from './src/orders.js';
import { swap, vaultSwap, vaultCreateDCA, vaultCreateLimitOrder } from './src/trading.js';
import { createVaultEndpoint } from './src/vaults.js';
import { depositToVault } from './src/deposit.js';
import { getVaultPortfolio } from './src/vaultPortfolio.js';
import { getVaultShares } from './src/vaultShares.js';
import { getVaultTraders } from './src/vaultTraders.js';
import { getVaultShareholders } from './src/vaultShareholders.js';
import { createTraderPoll, voteTraderPoll, resolveTraderPoll, getActiveTraderPoll, getPotentialTraders, getCurrentTraders } from './src/traderVoting.js';
import { withdrawFromVault } from './src/vaultWithdrawals.js';
import { getPrismaClient } from './src/database.js';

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