// Callback query handlers
import { BackendAPI } from '../utils/api.js';
import { formatTokenResponse } from '../utils/tokenDisplay.js';
import { buildSwapMenu, buildSellMenu, buildDCAMenu } from '../utils/menus.js';
import { isAuthorizedTrader } from '../middleware/auth.js';

// Handle swap callbacks
export async function handleSwapCallback(ctx: any, action: string, token: string) {
  const telegramId = ctx.from!.id.toString();
  const api = new BackendAPI();

  // Check trader authorization
  const authorized = await isAuthorizedTrader(ctx, api);
  if (!authorized) {
    await ctx.answerCbQuery('❌ Only approved traders can perform swaps in group chats');
    return;
  }

  await ctx.answerCbQuery(`🔄 Processing swap...`);

  // Check if this is a group chat - use vault trading
  if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
    // Parse action (e.g., "buy:1" -> amount = 1)
    const parts = action.split(':');
    if (parts.length < 2 || !parts[1]) return;

    const amount = parseFloat(parts[1]);

    const result = await api.vaultSwap({
      chatId: ctx.chat.id.toString(),
      traderTgId: telegramId,
      inputMint: "So11111111111111111111111111111111111111112",
      outputMint: token,
      amount: Math.floor(amount * 1_000_000_000),
      slippageBps: 50
    });

    if (result.success && result.signature) {
      // Get token data for display
      const tokenResponse = await api.getTokenData(token);
      const tokenSymbol = tokenResponse.status === 'success' && tokenResponse.data ? tokenResponse.data.token_symbol : 'Unknown';

      await ctx.reply(`✅ **Vault Swap Successful!**\n\n💰 Amount: ${amount} SOL\n📈 Token: ${tokenSymbol}\n🔗 Transaction: https://solscan.io/tx/${result.signature}\n\n${result.message || ''}`, {
        parse_mode: 'Markdown'
      });
    } else {
      await ctx.reply(`❌ **Vault Swap Failed:** ${result.error || 'Unknown error'}`);
    }
    return;
  }

  // Individual swap for private chats
  (async () => {
    try {
      const parts = action.split(':');
      if (parts.length < 2 || !parts[1]) return;

      const amount = parseFloat(parts[1]);
      const amountLamports = amount * 1_000_000_000;

      const result = await api.executeSwap({
        telegramId,
        inputMint: "So11111111111111111111111111111111111111112",
        outputMint: token,
        amount: Math.floor(amountLamports),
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
}

// Handle custom swap amount
export async function handleCustomSwap(ctx: any, token: string) {
  const authorized = await isAuthorizedTrader(ctx, ctx);
  if (!authorized) {
    await ctx.answerCbQuery('❌ Only approved traders can perform swaps in group chats');
    return;
  }

  // Store trading session and enter swap scene
  ctx.session.trading = {
    tokenAddress: token,
    action: 'swap'
  };

  await ctx.scene.enter('swap');
  await ctx.answerCbQuery();
}

// Handle DCA callbacks
export async function handleDCACallback(ctx: any, token: string) {
  console.log('handleDCACallback - callback message ID:', ctx.update.callback_query.message?.message_id);
  const telegramId = ctx.from!.id.toString();
  const api = new BackendAPI();

  // Get the message ID of the token message
  const dcaMessageId = ctx.update.callback_query.message?.message_id;
  console.log('Storing DCA message ID:', dcaMessageId);

  // Get token data
  let tokenData;
  const tokenResponse = await api.getTokenData(token);
  if (tokenResponse.status === 'success' && tokenResponse.data) {
    tokenData = tokenResponse.data;
  } else {
    await ctx.answerCbQuery('❌ Token data not found');
    return;
  }

  // Start DCA configuration
  ctx.session.trading = {
    tokenAddress: token,
    tokenData,
    action: 'dca',
    interval: '10m',
    transactionCount: 10,
    slippage: 10,
    amount: 5.0,
    messageId: Number(dcaMessageId)
  };


  await ctx.answerCbQuery();

  // Edit the inline keyboard to show DCA configuration
  await ctx.editMessageReplyMarkup(buildDCAMenu(token, ctx.session.trading));
}


// Handle fixed amount DCA
async function handleFixedDCACallback(ctx: any, token: string, amount: number) {
  const telegramId = ctx.from!.id.toString();
  const config = ctx.session.trading;

  if (!config || !config.tokenData) {
    await ctx.answerCbQuery('❌ DCA configuration not found');
    return;
  }

  const api = new BackendAPI();

  // Check if this is a group chat - use vault DCA
  if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
    const authorized = await isAuthorizedTrader(ctx, api);
    if (!authorized) {
      await ctx.answerCbQuery('❌ Only approved traders can create DCA orders in group chats');
      return;
    }

    const result = await api.vaultCreateDCAOrder({
      chatId: ctx.chat.id.toString(),
      traderTgId: telegramId,
      inputMint: "So11111111111111111111111111111111111111112",
      outputMint: config.tokenData.token_address!,
      amount: amount,
      transactionCount: config.transactionCount || 10,
      interval: config.interval || '10m',
      slippage: config.slippage || 10
    });

    if (result.success && result.order) {
      await ctx.answerCbQuery();
      await ctx.editMessageReplyMarkup({
        inline_keyboard: [
          [{ text: '✅ Vault DCA Started!', callback_data: `dca_started:${token}` }],
          [{ text: '🔄 Refresh', callback_data: `refresh:${token}` }]
        ]
      });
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
      await ctx.answerCbQuery();
      await ctx.reply(`❌ **Vault DCA Order Failed:** ${result.error || 'Unknown error'}`);
    }

    ctx.session.trading = undefined;
    return;
  }

  // For private chats, check user balance
  const userResponse = await api.getUser(telegramId);
  if (!userResponse) {
    await ctx.answerCbQuery('❌ User not found');
    return;
  }

  const balances = await api.getBalances(userResponse.user.publicKey);
  if (!balances) {
    await ctx.answerCbQuery('❌ Failed to fetch balance');
    return;
  }

  const solBalance = balances.solBalance;
  if (solBalance < amount) {
    await ctx.answerCbQuery();
    await ctx.reply(`❌ **Insufficient SOL Balance**
💰 Required: ${amount} SOL
💰 Available: ${solBalance.toFixed(8)} SOL

Please fund your wallet with at least ${(amount - solBalance).toFixed(8)} more SOL to create this DCA order.`, {
      parse_mode: 'Markdown'
    });
    return;
  }

  // Create DCA order
  const result = await api.createDCAOrder({
    telegramId,
    inputMint: "So11111111111111111111111111111111111111112",
    outputMint: config.tokenData.token_address!,
    amount: amount,
    transactionCount: config.transactionCount || 10,
    interval: config.interval || '10m',
    slippage: config.slippage || 10
  });

  if (result.success && result.order) {
    await ctx.answerCbQuery();
    await ctx.editMessageReplyMarkup({
      inline_keyboard: [
        [{ text: '✅ DCA Started!', callback_data: `dca_started:${token}` }],
        [{ text: '🔄 Refresh', callback_data: `refresh:${token}` }]
      ]
    });
    await ctx.reply(`✅ **DCA Order Created Successfully!**
💰 Total Amount: 5.0 SOL
🔢 Transactions: ${config.transactionCount || 10}
⏰ Interval: ${config.interval || '10m'}
📊 Slippage: ${config.slippage || 10}%

📈 Token: ${config.tokenData.token_name} (${config.tokenData.token_symbol})
${result.message || ''}`, {
      parse_mode: 'Markdown'
    });
  } else {
    await ctx.answerCbQuery();
    await ctx.reply(`❌ **DCA Order Failed:** ${result.error || 'Unknown error'}`);
  }

  ctx.session.trading = undefined;
}

// Handle limit order callbacks
export async function handleLimitCallback(ctx: any, action: string, token: string) {
  const api = new BackendAPI();
  const telegramId = ctx.from!.id.toString();
  const authorized = await isAuthorizedTrader(ctx, api);
  if (!authorized) {
    await ctx.answerCbQuery('❌ Only approved traders can create limit orders in group chats');
    return;
  }

  // Get token data
  let tokenData;
  const tokenResponse = await api.getTokenData(token);
  if (tokenResponse.status === 'success' && tokenResponse.data) {
    tokenData = tokenResponse.data;
  } else {
    await ctx.answerCbQuery('❌ Token data not found');
    return;
  }

  const parts = action.split(':');
  const side = parts[0]; // 'buy' or 'sell'

  // For sell orders, check if user has token balance first
  if (side === 'sell') {
    const userResponse = await api.getUser(telegramId);
    if (!userResponse) {
      await ctx.answerCbQuery('❌ User not found. Please restart the bot.');
      return;
    }

    const balances = await api.getBalances(userResponse.user.publicKey);
    if (!balances) {
      await ctx.answerCbQuery('❌ Failed to fetch balance. Please try again.');
      return;
    }

    // Check token balance
    const tokenBalance = balances.tokenBalances?.find((t: any) => t.mint === token)?.balance || 0;

    if (tokenBalance <= 0) {
      await ctx.answerCbQuery();
      await ctx.reply(`❌ **Cannot Create Sell Limit Order**

You don't own any tokens of this asset. You need to hold tokens to create sell limit orders.

💰 **Your Balance:** 0 ${tokenData.token_symbol}
📈 **Current Price:** ${tokenData.price_usd ? (tokenData.price_usd / 150.0).toFixed(8) : 'N/A'} SOL

Buy some tokens first, then you can create sell limit orders.`, {
        parse_mode: 'Markdown'
      });
      return;
    }

    // Store token balance in session for later use
    ctx.session.trading = {
      tokenAddress: token,
      tokenData: { ...tokenData, userBalance: tokenBalance },
      action: side
    };
  } else {
    // For buy orders, just store the data
    ctx.session.trading = {
      tokenAddress: token,
      tokenData,
      action: side
    };
  }

  await ctx.scene.enter('limit-target-price');
  await ctx.answerCbQuery();
}

// Handle refresh callback
export async function handleRefreshCallback(ctx: any, token: string) {
  const telegramId = ctx.from!.id.toString();
  const api = new BackendAPI();

  await ctx.answerCbQuery('Refreshing…');

  try {
    const response = await api.getTokenData(token);
    if (response.status === 'success' && response.data) {
      const formatted = formatTokenResponse(response.data);
      await ctx.editMessageText(formatted, {
        parse_mode: 'HTML',
        reply_markup: buildSwapMenu(response.data.token_address!),
        link_preview_options: { is_disabled: true }
      });
    } else {
      await ctx.answerCbQuery('Refresh failed');
    }
  } catch (e) {
    await ctx.answerCbQuery('Refresh failed');
  }
}

// Handle cancel callback
export async function handleCancelCallback(ctx: any) {
  const telegramId = ctx.from!.id.toString();

  try {
    await ctx.deleteMessage();
    // Clear any session data
    ctx.session.trading = undefined;
    ctx.session.withdrawal = undefined;
  } catch {
    try {
      await ctx.answerCbQuery('Already deleted');
    } catch {}
  }
}

// Handle sell token callback
export async function handleSellTokenCallback(ctx: any, tokenMint: string, tokenSymbol: string) {
  try {
    await ctx.editMessageReplyMarkup(buildSellMenu(tokenMint, tokenSymbol));
    await ctx.answerCbQuery();
  } catch (e) {
    console.error('Error showing sell menu:', e);
    await ctx.answerCbQuery('Error opening sell menu');
  }
}

// Handle sell percentage callback
export async function handleSellPercentageCallback(ctx: any, percentage: number, tokenMint: string) {
  const telegramId = ctx.from!.id.toString();
  const api = new BackendAPI();

  // Check trader authorization
  const authorized = await isAuthorizedTrader(ctx, api);
  if (!authorized) {
    await ctx.answerCbQuery('❌ Only approved traders can perform sells in group chats');
    return;
  }

  // Check if this is a group chat - disable for now
  if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
    await ctx.answerCbQuery('❌ Vault trading not yet implemented. Please use private chats for individual trading.');
    return;
  }

  try {
    await ctx.answerCbQuery(`🔄 Processing sell...`);

    // Get user data
    const userResponse = await api.getUser(telegramId);
    if (!userResponse?.user?.publicKey) {
      await ctx.reply("❌ User not found or wallet not set up");
      return;
    }

    // Get token balance
    const balances = await api.getBalances(userResponse.user.publicKey);
    if (!balances) {
      await ctx.reply("❌ Failed to fetch balances");
      return;
    }

    const tokenBalance = balances.tokenBalances.find(t => t.mint === tokenMint);
    if (!tokenBalance || tokenBalance.balance <= 0) {
      await ctx.reply("❌ Token balance not found or insufficient balance");
      return;
    }

    const sellAmount = (tokenBalance.balance * percentage) / 100;

    // Execute sell swap
    const result = await api.executeSwap({
      telegramId,
      inputMint: tokenMint,
      outputMint: "So11111111111111111111111111111111111111112",
      amount: Math.floor(sellAmount * Math.pow(10, tokenBalance.decimals || 9)),
      slippageBps: 50,
    });

    if (result.success && result.signature) {
      await ctx.reply(`✅ Sold ${sellAmount.toFixed(4)} ${tokenBalance.symbol || 'tokens'} for SOL!\n\n🔗 Transaction: https://solscan.io/tx/${result.signature}\n\n📝 Check Solscan for confirmation status.`);
    } else {
      await ctx.reply(`❌ Sell failed: ${result.error || 'Unknown error'}`);
    }
  } catch (error) {
    console.error('Sell error:', error);
    await ctx.reply(`❌ Sell failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

// Handle order management callbacks
export async function handleViewLimitOrdersCallback(ctx: any) {
  const telegramId = ctx.from!.id.toString();
  const api = new BackendAPI();

  await ctx.answerCbQuery();

  const result = await api.getLimitOrders(telegramId);

  if (!result.success) {
    await ctx.reply(`❌ **Failed to fetch limit orders:** ${result.error || 'Unknown error'}`);
    return;
  }

  const { activeOrders = [] } = result;

  if (activeOrders.length === 0) {
    await ctx.reply('📋 **Your Active Limit Orders**\n\nYou have no active limit orders.', {
      parse_mode: 'Markdown'
    });
    return;
  }

  let message = '📋 **Your Active Limit Orders**\n\n';
  activeOrders.slice(0, 5).forEach((order: any, index: number) => {
    const direction = order.side === 'buy' ? '📈 BUY' : '📉 SELL';
    const amount = order.makingAmount ? (parseFloat(order.makingAmount) / 1e9).toFixed(4) : 'N/A';
    message += `${index + 1}. ${direction} ${amount} tokens\n`;
  });
  if (activeOrders.length > 5) {
    message += `...and ${activeOrders.length - 5} more\n`;
  }

  await ctx.reply(message, {
    parse_mode: 'Markdown'
  });
}

export async function handleViewDCAOrdersCallback(ctx: any) {
  const telegramId = ctx.from!.id.toString();
  const api = new BackendAPI();

  await ctx.answerCbQuery();

  const result = await api.getDCAOrders(telegramId);

  if (!result.success) {
    await ctx.reply(`❌ **Failed to fetch DCA orders:** ${result.error || 'Unknown error'}`);
    return;
  }

  const { activeOrders = [] } = result;

  if (activeOrders.length === 0) {
    await ctx.reply('📊 **DCA Orders**\n\nYou have no DCA orders.', {
      parse_mode: 'Markdown'
    });
    return;
  }

  let message = '📊 **DCA Orders**\n\n';
  message += `🔄 **Active DCA (${activeOrders.length})**\n`;
  activeOrders.slice(0, 5).forEach((order: any, index: number) => {
    const amount = order.inAmount ? (parseFloat(order.inAmount) / 1e9).toFixed(4) : 'N/A';
    message += `${index + 1}. DCA ${amount} SOL\n`;
  });
  if (activeOrders.length > 5) {
    message += `...and ${activeOrders.length - 5} more\n`;
  }

  await ctx.reply(message, {
    parse_mode: 'Markdown'
  });
}
