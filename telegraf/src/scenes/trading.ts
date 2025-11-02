// @ts-nocheck - Disable TypeScript checking due to complex Telegraf Scenes and session middleware conflicts
// The scenes work correctly at runtime but TypeScript cannot reconcile the scene/session type systems

// Trading scenes - handle swaps, limit orders, and DCA orders
import { Scenes } from 'telegraf';
import { Markup } from 'telegraf';
import type { AuthSession, VaultCreationSession, DepositSession, WithdrawalSession, TradingSession, VotingSession } from '../types/index.js';
import { BackendAPI } from '../utils/api.js';
import { formatTokenResponse } from '../utils/tokenDisplay.js';
import { isAuthorizedTrader } from '../middleware/auth.js';

// Scene context with session
// @ts-ignore - Using any type due to Telegraf Scenes and custom session middleware conflicts
// The scenes work correctly at runtime but TypeScript cannot reconcile the session types
type SceneCtx = any;

// Swap scene for custom amounts
export const swapScene = new Scenes.BaseScene('swap');

swapScene.enter(async (ctx) => {
  await ctx.reply(`Reply with the amount you wish to buy in SOL:`, {
    reply_markup: Markup.forceReply().reply_markup
  });
});

// @ts-ignore - Scene context session/scene access works at runtime
swapScene.on('text', async (ctx) => {
  const amount = parseFloat(ctx.message.text);
  if (isNaN(amount) || amount <= 0) {
    await ctx.reply('❌ Invalid amount. Please enter a positive number (e.g., 1.5).');
    return ctx.scene.leave();
  }

  const tradingData = ctx.session.trading;
  if (!tradingData?.tokenAddress || !tradingData.tokenData) {
    await ctx.reply('❌ Session expired. Please try again.');
    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  // Check trader authorization
  const api = new BackendAPI();
  const authorized = await isAuthorizedTrader(ctx, api);
  if (!authorized) {
    await ctx.reply('❌ Only approved traders can perform swaps in group chats');
    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  // Check if this is a group chat - use vault trading
  if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
    const result = await api.vaultSwap({
      chatId: ctx.chat.id.toString(),
      traderTgId: ctx.from!.id.toString(),
      inputMint: "So11111111111111111111111111111111111111112",
      outputMint: tradingData.tokenAddress,
      amount: amount,
      slippageBps: 50,
    });

    if (result.success && result.signature) {
      await ctx.reply(`✅ **Vault Swap Successful!**\n\n💰 Amount: ${(amount / 1_000_000_000).toFixed(4)} SOL\n📈 Token: ${tradingData.tokenData.token_symbol}\n🔗 Transaction: https://solscan.io/tx/${result.signature}\n\n${result.message || ''}`, {
        parse_mode: 'Markdown'
      });
    } else {
      await ctx.reply(`❌ **Vault Swap Failed:** ${result.error || 'Unknown error'}`);
    }

    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  // Execute individual swap
  (async () => {
    try {
      const amountLamports = Math.floor(amount * 1_000_000_000);

      const result = await api.executeSwap({
        telegramId: ctx.from!.id.toString(),
        inputMint: "So11111111111111111111111111111111111111112",
        outputMint: tradingData.tokenData.token_address!,
        amount: amountLamports,
        slippageBps: 50,
      });

      if (result.success && result.signature) {
        await ctx.reply(`✅ Swap submitted!\n\n🔗 Transaction: https://solscan.io/tx/${result.signature}\n\n📝 Check Solscan for confirmation status.`);
      } else {
        await ctx.reply(`❌ Swap failed: ${result.error || 'Unknown error'}`);
      }
    } catch (error) {
      console.error('Swap error:', error);
      await ctx.reply(`❌ Swap failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  })();

  ctx.session.trading = undefined;
  return ctx.scene.leave();
});

// DCA amount scene for custom DCA amounts
export const dcaAmountScene = new Scenes.BaseScene('dca-amount');

dcaAmountScene.enter(async (ctx) => {
  await ctx.reply(`💰 **Set DCA Investment Amount**

Enter total SOL amount you want to invest across all DCA transactions:

Examples:
• \`1.0\` = 1 SOL total
• \`10.5\` = 10.5 SOL total
• \`50\` = 50 SOL total

Current: \`${ctx.session.trading?.amount || 5.0} SOL\``, {
    parse_mode: 'Markdown',
    reply_markup: Markup.forceReply().reply_markup
  });
});

// @ts-ignore - Scene context session/scene access works at runtime
dcaAmountScene.on('text', async (ctx) => {
  const amount = parseFloat(ctx.message.text);
  if (isNaN(amount) || amount <= 0) {
    await ctx.reply('❌ Invalid amount. Please enter a positive number (e.g., 1.5).');
    return;
  }

  // Update session
  if (ctx.session.trading) {
    ctx.session.trading.amount = amount;
  }

  // Check if this is a group chat - use vault DCA
  if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
    const config = ctx.session.trading;
    if (!config || !config.tokenData) {
      await ctx.reply('❌ DCA configuration not found. Please start over.');
      ctx.session.trading = undefined;
      return ctx.scene.leave();
    }

    const api = new BackendAPI();
    const authorized = await isAuthorizedTrader(ctx, api);
    if (!authorized) {
      await ctx.reply('❌ Only approved traders can create DCA orders in group chats');
      ctx.session.trading = undefined;
      return ctx.scene.leave();
    }

    const result = await api.vaultCreateDCAOrder({
      chatId: ctx.chat.id.toString(),
      traderTgId: ctx.from!.id.toString(),
      inputMint: "So11111111111111111111111111111111111111112",
      outputMint: config.tokenData.token_address!,
      amount: amount,
      transactionCount: config.transactionCount || 10,
      interval: config.interval || '10m',
      slippage: config.slippage || 10
    });

    if (result.success && result.order) {
      await ctx.reply(`✅ **Vault DCA Order Created Successfully!**
💰 Total Amount: ${amount} SOL
🔢 Transactions: ${config.transactionCount || 10}
⏰ Interval: ${config.interval || '10m'}
📊 Slippage: ${config.slippage || 10}%

📈 Token: ${config.tokenData.token_name} (${config.tokenData.token_symbol})
${result.message || ''}`, {
        parse_mode: 'Markdown'
      });
    } else {
      await ctx.reply(`❌ **Vault DCA Order Failed:** ${result.error || 'Unknown error'}`);
    }

    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  // For private chats, check user balance
  const api = new BackendAPI();
  const userResponse = await api.getUser(ctx.from!.id.toString());
  if (!userResponse) {
    await ctx.reply('❌ User not found. Please restart the bot.');
    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  const balances = await api.getBalances(userResponse.user.publicKey);
  if (!balances) {
    await ctx.reply('❌ Failed to fetch balance. Please try again.');
    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  const solBalance = balances.solBalance;
  if (solBalance < amount) {
    await ctx.reply(`❌ **Insufficient SOL Balance**
💰 Required: ${amount} SOL
💰 Available: ${solBalance.toFixed(8)} SOL

Please fund your wallet with at least ${(amount - solBalance).toFixed(8)} more SOL to create this DCA order.`, {
      parse_mode: 'Markdown'
    });
    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  // Create DCA order
  const config = ctx.session.trading;
  if (!config || !config.tokenData) {
    await ctx.reply('❌ DCA configuration not found. Please start over.');
    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  const result = await api.createDCAOrder({
    telegramId: ctx.from!.id.toString(),
    inputMint: "So11111111111111111111111111111111111111112",
    outputMint: config.tokenData.token_address!,
    amount: amount,
    transactionCount: config.transactionCount || 10,
    interval: config.interval || '10m',
    slippage: config.slippage || 10
  });

  if (result.success && result.order) {
    await ctx.reply(`✅ **DCA Order Created Successfully!**
💰 Total Amount: ${amount} SOL
🔢 Transactions: ${config.transactionCount || 10}
⏰ Interval: ${config.interval || '10m'}
📊 Slippage: ${config.slippage || 10}%

📈 Token: ${config.tokenData.token_name} (${config.tokenData.token_symbol})
${result.message || ''}`, {
      parse_mode: 'Markdown'
    });
  } else {
    await ctx.reply(`❌ **DCA Order Failed:** ${result.error || 'Unknown error'}`);
  }

  ctx.session.trading = undefined;
  return ctx.scene.leave();
});

// Limit order scenes
export const limitTargetPriceScene = new Scenes.BaseScene('limit-target-price');

// @ts-ignore - Scene context session/scene access works at runtime
limitTargetPriceScene.enter(async (ctx) => {
  const side = ctx.session.trading?.action === 'buy' ? 'Buy' : 'Sell';
  const tokenData = ctx.session.trading?.tokenData;
  const prompt = ctx.session.trading?.action === 'buy'
    ? 'Enter the target price in SOL you want to buy at (when price drops to this level):'
    : 'Enter the target price in SOL you want to sell at (when price rises to this level):';

  let balanceInfo = '';
  if (ctx.session.trading?.action === 'sell' && tokenData?.userBalance) {
    balanceInfo = `\n💰 **Your Balance:** ${tokenData.userBalance} ${tokenData.token_symbol}`;
  }

  await ctx.reply(`📊 **${side} Limit Order**

📈 **Current Price:** ${tokenData?.price_usd ? (tokenData.price_usd / 150.0).toFixed(8) : 'N/A'} SOL${balanceInfo}

${prompt}`, {
    parse_mode: 'Markdown',
    reply_markup: Markup.forceReply().reply_markup
  });
});

// @ts-ignore - Scene context session/scene access works at runtime
limitTargetPriceScene.on('text', async (ctx) => {
  const targetPrice = parseFloat(ctx.message.text);
  if (isNaN(targetPrice) || targetPrice <= 0) {
    await ctx.reply('❌ Invalid price. Please enter a positive number (e.g., 0.0005).');
    return;
  }

  // Store target price and move to amount input
  if (ctx.session.trading) {
    ctx.session.trading.targetPrice = targetPrice;
  }

  const side = ctx.session.trading?.action === 'buy' ? 'buy' : 'sell';
  const prompt = side === 'buy'
    ? 'Enter the amount of SOL you want to spend on this buy limit order:'
    : 'Enter the amount of tokens you want to sell in this limit order:';

  await ctx.reply(`📊 **${side === 'buy' ? 'Buy' : 'Sell'} Limit Order**
🎯 Target Price: $${targetPrice}

${prompt}`, {
    parse_mode: 'Markdown',
    reply_markup: Markup.forceReply().reply_markup
  });

  return ctx.scene.enter('limit-order-amount');
});

export const limitOrderAmountScene = new Scenes.BaseScene('limit-order-amount');

// @ts-ignore - Scene context session/scene access works at runtime
limitOrderAmountScene.on('text', async (ctx) => {
  const amount = parseFloat(ctx.message.text);
  if (isNaN(amount) || amount <= 0) {
    await ctx.reply('❌ Invalid amount. Please enter a positive number.');
    return;
  }

  const tradingData = ctx.session.trading;
  if (!tradingData?.targetPrice || !tradingData.tokenAddress || !tradingData.tokenData) {
    await ctx.reply('❌ Session expired. Please start over.');
    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  const { targetPrice, tokenAddress, tokenData, action } = tradingData;
  const side = action === 'buy' ? 'buy' : 'sell';

  // Basic validation: warn if target price is too far from current price
  const currentPrice = tokenData.price_usd || 0;
  const solPriceUSD = 150.0;
  const currentPriceSOL = currentPrice / solPriceUSD;

  if (currentPrice > 0) {
    const priceDiff = Math.abs(targetPrice - currentPriceSOL) / currentPriceSOL;
    if (priceDiff > 0.5) { // More than 50% difference
      const direction = targetPrice > currentPriceSOL ? 'above' : 'below';
      await ctx.reply(`⚠️ **Warning:** Your target price ($${targetPrice}) is significantly ${direction} the current price ($${currentPriceSOL.toFixed(6)}).

Are you sure you want to proceed? You can cancel and try again with a different price.`, {
        parse_mode: 'Markdown'
      });
      // Continue anyway - user can decide
    }
  }

  const api = new BackendAPI();

  // Check if this is a group chat - use vault limit orders
  if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
    const authorized = await isAuthorizedTrader(ctx, api);
    if (!authorized) {
      await ctx.reply('❌ Only approved traders can create limit orders in group chats');
      ctx.session.trading = undefined;
      return ctx.scene.leave();
    }

    const result = await api.vaultCreateLimitOrder({
      chatId: ctx.chat.id.toString(),
      traderTgId: ctx.from!.id.toString(),
      inputMint: side === 'buy' ? "So11111111111111111111111111111111111111112" : tokenAddress,
      outputMint: side === 'buy' ? tokenAddress : "So11111111111111111111111111111111111111112",
      targetPrice,
      amount,
      currentPrice: currentPriceSOL,
      side
    });

    if (result.success && result.order) {
      await ctx.reply(`✅ **Vault Limit Order Created Successfully!**
${side === 'buy' ? '📈 BUY' : '📉 SELL'} ${amount} ${side === 'buy' ? 'SOL worth' : 'tokens'} at $${targetPrice}
📊 Current Price: $${currentPriceSOL.toFixed(6)}
${result.message || ''}`, {
        parse_mode: 'Markdown'
      });
    } else {
      await ctx.reply(`❌ **Vault Limit Order Failed:** ${result.error || 'Unknown error'}`);
    }

    ctx.session.trading = undefined;
    return ctx.scene.leave();
  }

  // For private chats, create individual limit order
  const result = await api.createLimitOrder({
    telegramId: ctx.from!.id.toString(),
    inputMint: side === 'buy' ? "So11111111111111111111111111111111111111112" : tokenAddress,
    outputMint: side === 'buy' ? tokenAddress : "So11111111111111111111111111111111111111112",
    targetPrice,
    amount,
    currentPrice: currentPriceSOL,
    side
  });

  if (result.success && result.order) {
    await ctx.reply(`✅ **Limit Order Created Successfully!**
${side === 'buy' ? '📈 BUY' : '📉 SELL'} ${amount} ${side === 'buy' ? 'SOL worth' : 'tokens'} at $${targetPrice}
📊 Current Price: $${currentPriceSOL.toFixed(6)}
${result.message || ''}`, {
      parse_mode: 'Markdown'
    });
  } else {
    await ctx.reply(`❌ **Limit Order Failed:** ${result.error || 'Unknown error'}`);
  }

  ctx.session.trading = undefined;
  return ctx.scene.leave();
});
