// Authentication and user management scenes
import { Scenes } from 'telegraf';
import type { AuthSession, VaultCreationSession, DepositSession, WithdrawalSession, TradingSession, VotingSession } from '../types/index.js';
import { BackendAPI } from '../utils/api.js';

// Scene context with session
type SceneCtx = any;

// Authentication scene - handles user registration and wallet creation
export const authScene = new Scenes.BaseScene('auth');

authScene.enter(async (ctx) => {
  const telegramId = ctx.from!.id.toString();
  const username = ctx.from!.username || ctx.from!.first_name;

  // Create or get user from backend
  const api = new BackendAPI();
  const result = await api.createOrGetUser(telegramId, username);

  if (result?.user) {
    await ctx.reply(`✅ **Welcome to Blink Fund Bot!**\n\nYour wallet: \`${result.user.publicKey}\`\n\nYou can now use the bot to trade, create vaults, and manage your investments.`, {
      parse_mode: 'Markdown'
    });
    return (ctx as SceneCtx).scene.leave();
  } else {
    await ctx.reply("❌ Error creating wallet. Please try again.");
    return (ctx as SceneCtx).scene.leave();
  }
});

// Balance scene - shows user's balance and token holdings
export const balanceScene = new Scenes.BaseScene('balance');

balanceScene.enter(async (ctx) => {
  try {
    const telegramId = ctx.from!.id.toString();
    const api = new BackendAPI();

    // Get user
    const userResponse = await api.getUser(telegramId);
    if (!userResponse?.user?.publicKey) {
      await ctx.reply("❌ No wallet found. Please use /start to create one.");
      return (ctx as SceneCtx).scene.leave();
    }

    await ctx.reply("🔄 Fetching your balances...");

    // Fetch SOL and token balances from backend
    const balances = await api.getBalances(userResponse.user.publicKey);

    if (!balances) {
      await ctx.reply("❌ Failed to fetch balances");
      return (ctx as SceneCtx).scene.leave();
    }

    // Format the response
    let response = `💰 **Your Balances**\n\n`;
    response += `**SOL:** ${balances.solBalance.toFixed(8)} SOL\n\n`;

    // Create inline keyboard for selling tokens
    const inlineKeyboard = [];

    if (balances.tokenBalances.length > 0) {
      response += `**Tokens:**\n`;
      for (const token of balances.tokenBalances) {
        const symbol = token.symbol || 'Unknown';
        const name = token.name ? ` (${token.name})` : '';
        response += `• ${token.balance.toFixed(6)} ${symbol}${name}\n`;

        // Add sell button for this token
        inlineKeyboard.push([{
          text: `💸 Sell ${symbol}`,
          callback_data: `sell_token:${token.mint}:${token.symbol || 'Unknown'}`
        }]);
      }
    } else {
      response += `**Tokens:** No token balances found\n`;
    }

    response += `\n🔗 Wallet: \`${userResponse.user.publicKey}\``;

    const replyOptions = inlineKeyboard.length > 0
      ? { parse_mode: 'Markdown' as const, reply_markup: { inline_keyboard: inlineKeyboard } }
      : { parse_mode: 'Markdown' as const };

    await ctx.reply(response, replyOptions);

  } catch (error) {
    console.error('Balance scene error:', error);
    await ctx.reply(`❌ Failed to fetch balances: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }

  return (ctx as SceneCtx).scene.leave();
});

// Orders scene - shows user's trading orders
export const ordersScene = new Scenes.BaseScene('orders');

ordersScene.enter(async (ctx) => {
  const { buildOrderManagementMenu } = await import('../utils/menus.js');

  await ctx.reply('📋 **Order Management**\n\nChoose what you want to view:', {
    parse_mode: 'Markdown',
    reply_markup: buildOrderManagementMenu()
  });

  return (ctx as SceneCtx).scene.leave();
});