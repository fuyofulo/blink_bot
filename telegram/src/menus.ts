import { Telegraf, Markup } from 'telegraf';
import { formatTokenResponse } from './showToken';
import { TokenStateMachine } from './statemachine';
import { BackendAPI, type TokenDataResponse } from './api';

// Helper functions for consistent menu layout

// Check if user is authorized to trade in this chat
async function isAuthorizedTrader(ctx: any, api: BackendAPI): Promise<boolean> {
  const telegramId = ctx.from!.id.toString();
  const chatType = ctx.chat?.type;

  // In private chats, anyone can trade
  if (chatType === 'private') {
    return true;
  }

  // In group chats, only approved traders can trade
  if (chatType === 'group' || chatType === 'supergroup') {
    const chatId = ctx.chat.id.toString();

    try {
      // Get current traders for this vault
      const tradersResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/current-traders/${chatId}`);
      const tradersData = await tradersResponse.json() as { success: boolean; traders?: any[] };

      if (tradersData.success && tradersData.traders) {
        return tradersData.traders.some((trader: any) => trader.telegramId === telegramId);
      }
    } catch (error) {
      console.error('Error checking trader authorization:', error);
    }

    return false;
  }

  return false;
}

// Helper functions for consistent menu layout
function headerCancelRow() {
  return [[Markup.button.callback('❌ Cancel', 'cancel')]];
}

function topModeRow(token: string, selected: 'dca' | 'swap' | 'limit') {
  const dca = selected === 'dca' ? '✅ DCA' : 'DCA';
  const swap = selected === 'swap' ? '✅ Swap' : 'Swap';
  const limit = selected === 'limit' ? '✅ Limit' : 'Limit';
  return [
    Markup.button.callback(dca, `dca:${token}`),
    Markup.button.callback(swap, `swap:${token}`),
    Markup.button.callback(limit, `limit:${token}`)
  ];
}

function footerRefreshRow(token: string) {
  return [[Markup.button.callback('🔄 Refresh', `refresh:${token}`)]];
}


export function buildSwapMenu(token: string) {
  const rows = [
    ...headerCancelRow(),
    topModeRow(token, 'swap'),
    [
      Markup.button.callback('Buy 1.0 SOL', `swap:buy:1:${token}`),
      Markup.button.callback('Buy 5.0 SOL', `swap:buy:5:${token}`),
      Markup.button.callback('Buy X SOL', `swap:buy:custom:${token}`)
    ],
    ...footerRefreshRow(token)
  ];
  return Markup.inlineKeyboard(rows).reply_markup;
}

export function buildSellMenu(token: string, tokenSymbol: string) {
  const rows = [
    [Markup.button.callback('❌ Cancel', 'cancel')],
    [
      Markup.button.callback(`Sell 25% ${tokenSymbol}`, `sell:25:${token}`),
      Markup.button.callback(`Sell 50% ${tokenSymbol}`, `sell:50:${token}`),
      Markup.button.callback(`Sell 100% ${tokenSymbol}`, `sell:100:${token}`)
    ],
    [
      Markup.button.callback(`Sell X ${tokenSymbol}`, `sell:custom:${token}`)
    ]
  ];
  return Markup.inlineKeyboard(rows).reply_markup;
}

export function buildLimitMenu(token: string) {
  const rows = [
    ...headerCancelRow(),
    topModeRow(token, 'limit'),
    [
      Markup.button.callback('Limit Buy 5.0 SOL', `limit:buy:5:${token}`),
      Markup.button.callback('Limit Buy X SOL', `limit:buy:custom:${token}`)
    ],
    ...footerRefreshRow(token)
  ];
  return Markup.inlineKeyboard(rows).reply_markup;
}

export function buildDcaMenu(token: string, slippage: '10' | 'x' = '10') {
  const slip10 = slippage === '10' ? '✅ Slippage: 10%' : 'Slippage: 10%';
  const slipX = slippage === 'x' ? '✅ Slippage: X%' : 'Slippage: X%';
  const rows = [
    ...headerCancelRow(),
    topModeRow(token, 'dca'),
    [Markup.button.callback('Interval: 10m', 'noop'), Markup.button.callback('# of txns: 10', 'noop')],
    [Markup.button.callback(slip10, `dca:slippage:10:${token}`), Markup.button.callback(slipX, `dca:slippage:x:${token}`)],
    [Markup.button.callback('DCA Buy 5.0 SOL', `dca:buy:5:${token}`), Markup.button.callback('DCA Buy X SOL', `dca:buy:custom:${token}`)],
    ...footerRefreshRow(token)
  ];
  return Markup.inlineKeyboard(rows).reply_markup;
}

export function buildLimitOrderMenu(token: string) {
    const rows = [
      ...headerCancelRow(),
      topModeRow(token, 'limit'),
      [
        Markup.button.callback('📈 Buy Limit Order', `limit:buy:${token}`),
        Markup.button.callback('📉 Sell Limit Order', `limit:sell:${token}`)
      ],
      [
        Markup.button.callback('📋 View My Orders', `limit:view:${token}`)
      ],
      ...footerRefreshRow(token)
    ];
  return Markup.inlineKeyboard(rows).reply_markup;
}

export function buildDCAMenu(token: string, config: { interval: string; transactionCount: number; slippage: number; amount: number; tokenData?: any }) {
  const { interval, transactionCount, slippage, amount } = config;
  const tokenData = config.tokenData;

  const rows = [
    ...headerCancelRow(),
    topModeRow(token, 'dca'),
    [
      Markup.button.callback(`⏰ interval: ${interval}`, `dca_interval:${interval}:${token}`),
      Markup.button.callback(`🔢 # of txns: ${transactionCount}`, `dca_txns:${transactionCount}:${token}`)
    ],
    [
      Markup.button.callback(`📊 slippage: ${slippage}%`, `dca_slippage:${slippage}:${token}`)
    ],
    [
      Markup.button.callback('DCA Buy 5.0 SOL', `dca_buy:5:${token}`),
      Markup.button.callback('DCA Buy X SOL', `dca_buy:custom:${token}`)
    ],
    ...footerRefreshRow(token)
  ];

  return Markup.inlineKeyboard(rows).reply_markup;
}

// Helper function to calculate DCA duration
function calculateDCADuration(interval: string | undefined, transactionCount: number): string {
  const intervalSeconds = parseIntervalToSeconds(interval ? interval : '10m');
  const totalSeconds = intervalSeconds * (transactionCount - 1); // -1 because first transaction is immediate

  if (totalSeconds < 3600) { // Less than 1 hour
    return `${Math.round(totalSeconds / 60)} minutes`;
  } else if (totalSeconds < 86400) { // Less than 1 day
    return `${Math.round(totalSeconds / 3600)} hours`;
  } else {
    return `${Math.round(totalSeconds / 86400)} days`;
  }
}

// Helper function to parse interval string to seconds
function parseIntervalToSeconds(interval: string): number {
  if (!interval) return 600; // Default 10 minutes
  const match = interval.match(/^(\d+)([mhd])$/);
  if (!match) return 600; // Default 10 minutes

  const value = parseInt(match[1] || '10');
  const unit = match[2] || 'm';

  switch (unit) {
    case 'm': return value * 60; // minutes
    case 'h': return value * 3600; // hours
    case 'd': return value * 86400; // days
    default: return 600; // default 10 minutes
  }
}

export function setupMenus(bot: Telegraf, api: BackendAPI) {

  // IMPORTANT: More specific handlers MUST come BEFORE general ones!



  // Sell limit order - percentage selection
  bot.action(/^sell_percentage:(.+)$/i, async (ctx) => {
    const percentageStr = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    const percentage = percentageStr === 'custom' ? -1 : parseInt(percentageStr);

    TokenStateMachine.setLimitOrderPercentage(telegramId, percentage);

    const limitData = TokenStateMachine.getLimitOrderData(telegramId);
    if (!limitData || !limitData.tokenData || !limitData.targetPrice) {
      await ctx.answerCbQuery('❌ Invalid state. Please start over.');
      return;
    }

    if (percentage === -1) {
      // Custom amount - ask user to type
      await ctx.answerCbQuery();
      await ctx.reply(`💰 **Custom Amount**

How many ${limitData.tokenData.token_symbol} tokens do you want to sell?

You have: ${limitData.tokenBalance?.toFixed(4) || 0} ${limitData.tokenData.token_symbol}

Reply with the amount (e.g., 100.5):`, {
        parse_mode: 'Markdown',
        reply_markup: Markup.forceReply().reply_markup
      });
    } else {
      // Calculate amount based on percentage
      const tokenBalance = limitData.tokenBalance || 0;
      const amount = (tokenBalance * percentage) / 100;

      await ctx.answerCbQuery();
      await ctx.reply(`📊 **${percentage}% of Holdings Selected**

Amount to sell: ${amount.toFixed(4)} ${limitData.tokenData.token_symbol}
Target price: ${limitData.targetPrice.toFixed(6)} SOL

⚡ Order will execute when price RISES to ${limitData.targetPrice.toFixed(6)} SOL

Confirm and create this sell limit order?`, {
        parse_mode: 'Markdown',
        reply_markup: Markup.inlineKeyboard([
          [Markup.button.callback('✅ Create Order', `confirm_sell_limit:${amount}`)],
          [Markup.button.callback('❌ Cancel', 'cancel_limit')]
        ]).reply_markup
      });
    }
  });

  // Confirm sell limit order
  bot.action(/^confirm_sell_limit:(.+)$/i, async (ctx) => {
    const amountStr = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can create limit orders in group chats');
      return;
    }

    // Check if this is a group chat - use vault limit orders
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
      // For group chats, create vault limit order directly
      // This handler is for confirming sell limit orders, so we need to get the limit order data
      const context = TokenStateMachine.getContext(telegramId);
      if (!context.limitOrderData || !context.limitOrderData.targetPrice) {
        await ctx.answerCbQuery('❌ Limit order data not found. Please start over.');
        return;
      }

      const { targetPrice, tokenAddress } = context.limitOrderData;
      if (!tokenAddress) {
        await ctx.answerCbQuery('❌ Token address not found. Please start over.');
        return;
      }

      const amount = parseFloat(amountStr);

      // Create vault limit order
      const result = await api.vaultCreateLimitOrder({
        chatId: ctx.chat.id.toString(),
        traderTgId: telegramId,
        inputMint: tokenAddress, // Token to sell
        outputMint: "So11111111111111111111111111111111111111112", // SOL to receive
        targetPrice,
        amount,
        currentPrice: context.limitOrderData.currentPrice || 0,
        side: 'sell'
      });

      if (result.success && result.order) {
        await ctx.answerCbQuery();
        await ctx.reply(`✅ **Vault Sell Limit Order Created Successfully!**\n\n📉 SELL ${amount} tokens at $${targetPrice}\n${result.message || ''}`, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.answerCbQuery();
        await ctx.reply(`❌ **Vault Sell Limit Order Failed:** ${result.error || 'Unknown error'}`);
      }

      // Clear limit order data
      context.limitOrderData = undefined;
      context.state = 'idle';
      return;
    }

    const amount = parseFloat(amountStr);

    const limitData = TokenStateMachine.getLimitOrderData(telegramId);
    if (!limitData || !limitData.tokenData || !limitData.targetPrice) {
      await ctx.answerCbQuery('❌ Invalid state. Please start over.');
      return;
    }

    // Create the limit order
    const result = await api.createLimitOrder({
      telegramId,
      inputMint: limitData.tokenData.token_address!, // Token to sell
      outputMint: "So11111111111111111111111111111111111111112", // SOL to receive
      targetPrice: limitData.targetPrice,
      amount,
      currentPrice: limitData.tokenData.price_usd || 0,
      side: 'sell'
    });

    if (result.success && result.order) {
      await ctx.answerCbQuery();
      await ctx.editMessageText(`✅ **Sell Limit Order Created!**

🎯 Target Price: ${limitData.targetPrice.toFixed(6)} SOL
📊 Tokens to sell: ${amount.toFixed(4)} ${limitData.tokenData.token_symbol}
📈 Token: ${limitData.tokenData.token_name} (${limitData.tokenData.token_symbol})

⚡ Order will execute when price RISES to ${limitData.targetPrice.toFixed(6)} SOL
📱 Use "📋 View My Orders" to manage your active limit orders!`, {
        parse_mode: 'Markdown'
      });
    } else {
      await ctx.answerCbQuery();
      await ctx.editMessageText(`❌ **Failed to create sell limit order:** ${result.error || 'Unknown error'}`);
    }

    // Clear limit order data
    TokenStateMachine.clearLimitOrderData(telegramId);
  });

  // DCA configuration
  bot.action(/^dca:(.+)$/i, async (ctx) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();
    const messageId = ctx.update.callback_query.message?.message_id;

    if (!messageId) {
      await ctx.answerCbQuery('❌ Invalid request.');
      return;
    }

    // Get token data from cache first, then API if needed
    let tokenData = TokenStateMachine.getTokenForMessage(telegramId, messageId);

    if (!tokenData) {
      const tokenResponse = await api.getTokenData(tokenAddress);
      if (tokenResponse.status === 'success' && tokenResponse.data) {
        tokenData = tokenResponse.data;
        // Cache it for future use
        TokenStateMachine.setTokenDisplayed(telegramId, tokenData, messageId);
      } else {
        await ctx.answerCbQuery('❌ Token data not found. Please try again.');
        return;
      }
    }

    // Start DCA configuration
    TokenStateMachine.startDCAConfig(telegramId, tokenData, messageId);
    const config = TokenStateMachine.getDCAConfig(telegramId)!;

    await ctx.answerCbQuery();

    // Edit the inline keyboard to show DCA configuration
    await ctx.editMessageReplyMarkup(buildDCAMenu(tokenAddress, config));

    // Store the message ID for future keyboard edits
    const dcaMessageId = ctx.update.callback_query.message?.message_id;
    TokenStateMachine.getContext(telegramId).dcaConfig!.messageId = dcaMessageId;
  });

  // DCA interval setting
  bot.action(/^dca_interval:(.+):(.+)$/i, async (ctx) => {
    const currentInterval = ctx.match[1]!;
    const tokenAddress = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    TokenStateMachine.getContext(telegramId).state = 'awaiting_dca_interval';

    await ctx.answerCbQuery();
    const promptMessage = await ctx.reply(`⏰ **Set DCA Interval**

Enter desired interval between each DCA transaction in minutes, hours or days:

Examples:
• \`10m\` = 10 minutes
• \`1h\` = 1 hour
• \`6h\` = 6 hours
• \`1d\` = 1 day

Current: \`${currentInterval}\``, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    // Store the prompt message ID for later deletion
    if (promptMessage && 'message_id' in promptMessage) {
      TokenStateMachine.getContext(telegramId).pendingMessageId = promptMessage.message_id;
    }
  });

  // DCA transaction count setting
  bot.action(/^dca_txns:(.+):(.+)$/i, async (ctx) => {
    const currentCount = ctx.match[1]!;
    const tokenAddress = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    TokenStateMachine.getContext(telegramId).state = 'awaiting_dca_transaction_count';

    await ctx.answerCbQuery();
    const promptMessage = await ctx.reply(`🔢 **Set Number of DCA Transactions**

Enter desired number of transactions for your DCA order:

Examples:
• \`5\` = 5 transactions
• \`20\` = 20 transactions
• \`100\` = 100 transactions

Current: \`${currentCount}\``, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    // Store the prompt message ID for later deletion
    if (promptMessage && 'message_id' in promptMessage) {
      TokenStateMachine.getContext(telegramId).pendingMessageId = promptMessage.message_id;
    }
  });

  // DCA slippage setting
  bot.action(/^dca_slippage:(.+):(.+)$/i, async (ctx) => {
    const currentSlippage = ctx.match[1]!;
    const tokenAddress = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    TokenStateMachine.getContext(telegramId).state = 'awaiting_dca_slippage';

    await ctx.answerCbQuery();
    const promptMessage = await ctx.reply(`📊 **Set DCA Slippage**

Enter desired slippage % for DCA transactions:

Examples:
• \`5\` = 5% slippage
• \`10\` = 10% slippage
• \`20\` = 20% slippage

Current: \`${currentSlippage}%\``, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    // Store the prompt message ID for later deletion
    if (promptMessage && 'message_id' in promptMessage) {
      TokenStateMachine.getContext(telegramId).pendingMessageId = promptMessage.message_id;
    }
  });

  // DCA amount setting
  bot.action(/^dca_amount:(.+):(.+)$/i, async (ctx) => {
    const currentAmount = ctx.match[1]!;
    const tokenAddress = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    TokenStateMachine.getContext(telegramId).state = 'awaiting_dca_amount_input';

    await ctx.answerCbQuery();
    const promptMessage = await ctx.reply(`💰 **Set DCA Investment Amount**

Enter total SOL amount you want to invest across all DCA transactions:

Examples:
• \`1.0\` = 1 SOL total
• \`10.5\` = 10.5 SOL total
• \`50\` = 50 SOL total

Current: \`${currentAmount} SOL\``, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    // Store the prompt message ID for later deletion
    if (promptMessage && 'message_id' in promptMessage) {
      TokenStateMachine.getContext(telegramId).pendingMessageId = promptMessage.message_id;
    }
  });

  // DCA Buy fixed amount (5.0 SOL)
  bot.action(/^dca_buy:5:(.+)$/i, async (ctx) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can create DCA orders in group chats');
      return;
    }

    // Check if this is a group chat - use vault DCA
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
      const config = TokenStateMachine.getDCAConfig(telegramId);
      if (!config || !config.tokenData) {
        await ctx.answerCbQuery('❌ DCA configuration not found. Please start over.');
        return;
      }

      const requiredAmount = 5.0;

      // Create vault DCA order
      const result = await api.vaultCreateDCAOrder({
        chatId: ctx.chat.id.toString(),
        traderTgId: telegramId,
        inputMint: "So11111111111111111111111111111111111111112", // SOL
        outputMint: config.tokenData.token_address!, // Token
        amount: requiredAmount,
        transactionCount: config.transactionCount,
        interval: config.interval,
        slippage: config.slippage
      });

      if (result.success && result.order) {
        await ctx.answerCbQuery();
        // Keep the original token data message but update the keyboard to show success
        await ctx.editMessageReplyMarkup({
          inline_keyboard: [
            [
              Markup.button.callback('✅ Vault DCA Started!', `dca_started:${tokenAddress}`)
            ],
            [
              Markup.button.callback('🔄 Refresh', `refresh:${tokenAddress}`)
            ]
          ]
        });
        await ctx.reply(`✅ **Vault DCA Order Created Successfully!**
💰 Total Amount: ${requiredAmount} SOL
🔢 Transactions: ${config.transactionCount}
⏰ Interval: ${config.interval}
📊 Slippage: ${config.slippage}%

📈 Token: ${config.tokenData.token_name} (${config.tokenData.token_symbol})
${result.message || ''}`, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.answerCbQuery();
        await ctx.reply(`❌ **Vault DCA Order Failed:** ${result.error || 'Unknown error'}`);
      }

      // Clear DCA config
      TokenStateMachine.clearDCAConfig(telegramId);
      return;
    }

    const config = TokenStateMachine.getDCAConfig(telegramId);
    if (!config || !config.tokenData) {
      await ctx.answerCbQuery('❌ DCA configuration not found. Please start over.');
      return;
    }


    // Check user balance before creating DCA order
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

    const solBalance = balances.solBalance;
    const requiredAmount = 5.0;

    if (solBalance < requiredAmount) {
      await ctx.answerCbQuery();
      await ctx.reply(`❌ **Insufficient SOL Balance**
💰 Required: ${requiredAmount} SOL
💰 Available: ${solBalance.toFixed(4)} SOL

Please fund your wallet with at least ${(requiredAmount - solBalance).toFixed(4)} more SOL to create this DCA order.`, {
        parse_mode: 'Markdown'
      });
      return;
    }

    // Create DCA order via API with fixed 5.0 SOL amount
    const result = await api.createDCAOrder({
      telegramId,
      inputMint: "So11111111111111111111111111111111111111112", // SOL
      outputMint: config.tokenData.token_address!, // Token
      amount: requiredAmount,
      transactionCount: config.transactionCount,
      interval: config.interval,
      slippage: config.slippage
    });

    if (result.success && result.order) {
      await ctx.answerCbQuery();
      // Keep the original token data message but update the keyboard to show success
      await ctx.editMessageReplyMarkup({
        inline_keyboard: [
          [
            Markup.button.callback('✅ DCA Started!', `dca_started:${tokenAddress}`)
          ],
          [
            Markup.button.callback('🔄 Refresh', `refresh:${tokenAddress}`)
          ]
        ]
      });
      await ctx.reply(`✅ **DCA Order Created Successfully!**
💰 Total Amount: 5.0 SOL
🔢 Transactions: ${config.transactionCount}
⏰ Interval: ${config.interval}
📊 Slippage: ${config.slippage}%

📈 Token: ${config.tokenData.token_name} (${config.tokenData.token_symbol})
${result.message || ''}`, {
        parse_mode: 'Markdown'
      });
    } else {
      await ctx.answerCbQuery();
      await ctx.reply(`❌ **DCA Order Failed:** ${result.error || 'Unknown error'}`);
    }

    // Clear DCA config
    TokenStateMachine.clearDCAConfig(telegramId);
  });

  // DCA Buy custom amount
  bot.action(/^dca_buy:custom:(.+)$/i, async (ctx) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();
    const messageId = ctx.update.callback_query.message?.message_id;

    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can create DCA orders in group chats');
      return;
    }

    // Check if this is a group chat - for now, disable DCA in group chats until vault trading is implemented
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
      await ctx.answerCbQuery('❌ Vault trading not yet implemented. Please use private chats for individual trading.');
      return;
    }

    const config = TokenStateMachine.getDCAConfig(telegramId);
    if (config) {
      config.messageId = messageId; // Store the original message ID for editing
      TokenStateMachine.getContext(telegramId).state = 'awaiting_dca_amount_input';
    }

    await ctx.answerCbQuery();
    await ctx.reply(`Reply with the total SOL amount you want to spend on DCA:`, {
      reply_markup: Markup.forceReply().reply_markup
    });
  });

  // View limit orders
  bot.action(/^limit:view:(.+)$/i, async (ctx) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    try {
      const result = await api.getLimitOrders(telegramId);

      if (!result.success) {
        await ctx.answerCbQuery('❌ Failed to fetch orders');
        return;
      }

      const { activeOrders = [] } = result;

      if (activeOrders.length === 0) {
        await ctx.answerCbQuery('📋 You have no active limit orders');
        await ctx.reply('📋 **Your Active Limit Orders**\n\nYou have no active limit orders.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      let message = '📋 **Your Active Limit Orders**\n\n';
      const inlineKeyboard = [];

      for (const order of activeOrders) {
        const direction = order.side === 'buy' ? '📈 BUY' : '📉 SELL';
        const amount = order.makingAmount ? (parseFloat(order.makingAmount) / 1e9).toFixed(4) : 'N/A';
        const targetPrice = order.takingAmount ? (parseFloat(order.takingAmount) / 1e9).toFixed(6) : 'N/A';
        message += `${direction} ${amount} tokens\n`;
        message += `Target: ${targetPrice} SOL\n\n`;

        // Note: Jupiter API doesn't provide order IDs in this format, so no cancel buttons for now
      }

      await ctx.answerCbQuery();
      await ctx.reply(message, {
        parse_mode: 'Markdown'
      });

    } catch (error) {
      console.error('Error viewing limit orders:', error);
      await ctx.answerCbQuery('❌ Error fetching orders');
    }
  });

  // Cancel limit order
  bot.action(/^cancel_limit:(.+)$/i, async (ctx) => {
    const orderId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can cancel limit orders in group chats');
      return;
    }

    // Check if this is a group chat - for now, disable limit order cancellation in group chats until vault trading is implemented
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
      await ctx.answerCbQuery('❌ Vault trading not yet implemented. Please use private chats for individual trading.');
      return;
    }


    try {
      const result = await api.cancelLimitOrder(telegramId, orderId);

      if (result.success) {
        await ctx.answerCbQuery('✅ Order cancelled successfully');
        await ctx.reply('✅ **Limit order cancelled successfully!**', {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.answerCbQuery(result.error || '❌ Failed to cancel order');
      }
    } catch (error) {
      console.error('Error cancelling limit order:', error);
      await ctx.answerCbQuery('❌ Error cancelling order');
    }
  });

  // Swap fixed amount - most specific
  bot.action(/^swap:buy:(\d+):(.*)$/i, async (ctx) => {
    const amount = ctx.match[1]!;
    const tokenAddress = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();


    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can perform swaps in group chats');
      return;
    }

    // Respond to callback query immediately to avoid timeout
    await ctx.answerCbQuery(`🔄 Processing swap...`);

    // Check if this is a group chat - use vault trading
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
      // For group chats, use vault trading instead of individual trading
      const result = await api.vaultSwap({
        chatId: ctx.chat.id.toString(),
        traderTgId: telegramId,
        inputMint: "So11111111111111111111111111111111111111112", // SOL
        outputMint: tokenAddress,
        amount: Math.floor(parseFloat(amount) * 1_000_000_000), // Convert SOL to lamports
        slippageBps: 50
      });

      if (result.success && result.signature) {
        // Get token data for display
        const tokenResponse = await api.getTokenData(tokenAddress);
        const tokenSymbol = tokenResponse.status === 'success' && tokenResponse.data ? tokenResponse.data.token_symbol : 'Unknown';

        await ctx.reply(`✅ **Vault Swap Successful!**\n\n💰 Amount: ${amount} SOL\n📈 Token: ${tokenSymbol}\n🔗 Transaction: https://solscan.io/tx/${result.signature}\n\n${result.message || ''}`, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.reply(`❌ **Vault Swap Failed:** ${result.error || 'Unknown error'}`);
      }
      return;
    }

    // Execute swap in background (don't await to avoid blocking)
    (async () => {
      try {
        // Convert SOL to lamports (1 SOL = 1e9 lamports)
        const amountLamports = parseFloat(amount) * 1_000_000_000;

        // Execute swap: SOL -> Token
        const result = await api.executeSwap({
          telegramId,
          inputMint: "So11111111111111111111111111111111111111112", // SOL
          outputMint: tokenAddress,
          amount: Math.floor(amountLamports), // Ensure integer
          slippageBps: 50, // 0.5%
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
  });

  // Swap custom amount
  bot.action(/^swap:buy:custom:(.+)$/i, async (ctx) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();
    const messageId = ctx.update.callback_query.message?.message_id;


    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can perform swaps in group chats');
      return;
    }

    TokenStateMachine.setAwaitingCustomAmount(telegramId, 'swap', messageId, tokenAddress);

    await ctx.answerCbQuery();
    await ctx.reply(`Reply with the amount you wish to buy in SOL:`, {
      reply_markup: Markup.forceReply().reply_markup
    });
  });

  // Swap menu - general
  bot.action(/^swap:(.+)$/i, async (ctx) => {
    const token = ctx.match[1]!;
    try {
      await ctx.editMessageReplyMarkup(buildSwapMenu(token));
      await ctx.answerCbQuery();
    } catch (e) {
      // Ignore errors (message might be deleted)
    }
  });

  // Limit orders - not implemented yet
  bot.action(/^limit:buy:(.+)$/i, async (ctx) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();


    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can create limit orders in group chats');
      return;
    }

    // Get token data for better messaging
    const tokenDataResponse = await api.getTokenData(tokenAddress);
    const tokenData = tokenDataResponse.status === 'success' ? tokenDataResponse.data : null;

    // Start limit order creation flow (works for both private and group chats)
    TokenStateMachine.setAwaitingLimitOrder(telegramId, 'buy', tokenAddress);
    await ctx.answerCbQuery();

    const chatType = ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup' ? 'Vault ' : '';
    const tokenName = tokenData?.token_name || 'Unknown';
    const tokenSymbol = tokenData?.token_symbol || 'UNKNOWN';
    const currentPriceUSD = tokenData?.price_usd || 0;
    const solPriceUSD = 150.0; // Fallback SOL price in USD
    const currentPriceSOL = currentPriceUSD / solPriceUSD;

    await ctx.reply(`📈 **${chatType}Buy Limit Order for ${tokenName} (${tokenSymbol})**

Current Price: ${currentPriceSOL.toFixed(6)} SOL

💡 Buy Limit: Buy when price DROPS to your target price or lower
💰 You need SOL in your wallet to buy with

Reply with your target price in SOL (e.g., ${(currentPriceSOL * 0.8).toFixed(6)}):`, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });
    return;
  });

  bot.action(/^limit:sell:(.+)$/i, async (ctx) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can create limit orders in group chats');
      return;
    }

    // Get token data for better messaging
    const tokenDataResponse = await api.getTokenData(tokenAddress);
    const tokenData = tokenDataResponse.status === 'success' ? tokenDataResponse.data : null;

    // Start limit order creation flow (works for both private and group chats)
    TokenStateMachine.setAwaitingLimitOrder(telegramId, 'sell', tokenAddress);
    await ctx.answerCbQuery();

    const chatType = ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup' ? 'Vault ' : '';
    const tokenName = tokenData?.token_name || 'Unknown';
    const tokenSymbol = tokenData?.token_symbol || 'UNKNOWN';
    const currentPriceUSD = tokenData?.price_usd || 0;
    const solPriceUSD = 150.0; // Fallback SOL price in USD
    const currentPriceSOL = currentPriceUSD / solPriceUSD;

    await ctx.reply(`📉 **${chatType}Sell Limit Order for ${tokenName} (${tokenSymbol})**

Current Price: ${currentPriceSOL.toFixed(6)} SOL

💡 Sell Limit: Sell when price RISES to your target price or higher
💰 You need tokens in your wallet to sell

Reply with your target price in SOL (e.g., ${(currentPriceSOL * 1.2).toFixed(6)}):`, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });
    return;
  });

  // Limit menu
  bot.action(/^limit:(.+)$/i, async (ctx) => {
    const token = ctx.match[1]!;
    try {
      await ctx.editMessageReplyMarkup(buildLimitOrderMenu(token));
      await ctx.answerCbQuery();
    } catch {}
  });

  // DCA slippage toggle
  bot.action(/^dca:slippage:(10|x):(.+)$/i, async (ctx) => {
    const sel = ctx.match[1] as '10' | 'x';
    const token = ctx.match[2]!;
    try {
      await ctx.editMessageReplyMarkup(buildDcaMenu(token, sel));
      await ctx.answerCbQuery(sel === '10' ? 'Slippage set to 10%' : 'Custom slippage selected');
    } catch {}
  });

  // DCA - not implemented yet
  bot.action(/^dca:buy:(\d+|custom):(.+)$/i, async (ctx) => {
    await ctx.answerCbQuery(`🚧 DCA not yet implemented`);
  });


  // Refresh: re-fetch and replace message text + keyboard
  bot.action(/^refresh:(.+)$/i, async (ctx) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();
    const messageId = ctx.update.callback_query.message?.message_id;

    if (!messageId) {
      await ctx.answerCbQuery('❌ Invalid request.');
      return;
    }

    try {
      await ctx.answerCbQuery('Refreshing…');
      const response = await api.getTokenData(tokenAddress);
      if (response.status === 'success' && response.data) {
        // Update cached token data for this message
        TokenStateMachine.getContext(telegramId).tokensByMessage.set(messageId, response.data);

        const formatted = formatTokenResponse(response.data);
        await ctx.editMessageText(formatted, {
          parse_mode: 'HTML',
          reply_markup: buildSwapMenu(response.data.token_address!),
          link_preview_options: { is_disabled: true }
        });
      } else {
        await ctx.answerCbQuery(response.error || 'Refresh failed');
      }
    } catch (e) {
      try { await ctx.answerCbQuery('Refresh failed'); } catch {}
    }
  });

  // Cancel: delete the card and reset state
  bot.action('cancel', async (ctx) => {
    const telegramId = ctx.from!.id.toString();

    try {
      await ctx.deleteMessage();
      // Reset user state to idle
      TokenStateMachine.setIdle(telegramId);
    } catch {
      try { await ctx.answerCbQuery('Already deleted'); } catch {}
    }
  });

  // Sell token from balance - shows sell menu
  bot.action(/^sell_token:(.+):(.+)$/, async (ctx) => {
    const tokenMint = ctx.match[1]!;
    const tokenSymbol = ctx.match[2]!;


    try {
      await ctx.editMessageReplyMarkup(buildSellMenu(tokenMint, tokenSymbol));
      await ctx.answerCbQuery();
    } catch (e) {
      console.error('Error showing sell menu:', e);
      await ctx.answerCbQuery('Error opening sell menu');
    }
  });

  // Sell percentage amounts
  bot.action(/^sell:(\d+|custom):(.+)$/, async (ctx) => {
    const sellType = ctx.match[1]!;
    const tokenMint = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    // Check trader authorization in group chats
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.answerCbQuery('❌ Only approved traders can perform sells in group chats');
      return;
    }


    // Check if this is a group chat - for now, disable sells in group chats until vault trading is implemented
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

      // Get token balance to calculate sell amount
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

      let sellAmount: number;
      if (sellType === 'custom') {
        // For custom amount, we need to ask the user
        // This will be handled by the text handler when user responds
        TokenStateMachine.setAwaitingCustomAmount(telegramId, 'sell', tokenMint);
        await ctx.reply(`Reply with the amount of ${tokenBalance.symbol || 'tokens'} you want to sell:`, {
          reply_markup: Markup.forceReply().reply_markup
        });
        return;
      } else {
        // Calculate percentage amount
        const percentage = parseInt(sellType) / 100;
        sellAmount = tokenBalance.balance * percentage;
      }


      // Execute sell swap: Token -> SOL
      const result = await api.executeSwap({
        telegramId,
        inputMint: tokenMint, // Token to sell
        outputMint: "So11111111111111111111111111111111111111112", // SOL
        amount: Math.floor(sellAmount * Math.pow(10, tokenBalance.decimals || 9)), // Convert to smallest unit using correct decimals
        slippageBps: 50, // 0.5%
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
  });

  // No-op action for disabled buttons
  bot.action('noop', async (ctx) => {
    await ctx.answerCbQuery('This feature is not yet configurable');
  });

  // View limit orders
  bot.action('view_limit_orders', async (ctx) => {
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    const result = await api.getLimitOrders(telegramId);

    if (!result.success) {
      await ctx.reply(`❌ **Failed to fetch limit orders:** ${result.error || 'Unknown error'}`);
      return;
    }

    const { activeOrders = [], orderHistory = [] } = result;

    if (activeOrders.length === 0 && orderHistory.length === 0) {
      await ctx.reply('📋 **Limit Orders**\n\nYou have no limit orders.', {
        parse_mode: 'Markdown'
      });
      return;
    }

    let message = '📋 **Limit Orders**\n\n';

    if (activeOrders.length > 0) {
      message += `🎯 **Active Orders (${activeOrders.length})**\n`;
      activeOrders.slice(0, 5).forEach((order: any, index: number) => {
        const side = order.side === 'buy' ? '📈 BUY' : '📉 SELL';
        const amount = order.makingAmount ? (parseFloat(order.makingAmount) / 1e9).toFixed(4) : 'N/A';
        message += `${index + 1}. ${side} ${amount} at $${order.takingAmount ? (parseFloat(order.takingAmount) / 1e9).toFixed(6) : 'N/A'}\n`;
      });
      if (activeOrders.length > 5) {
        message += `...and ${activeOrders.length - 5} more\n`;
      }
      message += '\n';
    }

    if (orderHistory.length > 0) {
      message += `📚 **Order History (${orderHistory.length})**\n`;
      orderHistory.slice(0, 3).forEach((order: any, index: number) => {
        const side = order.side === 'buy' ? '📈 BUY' : '📉 SELL';
        const status = order.status || 'completed';
        message += `${index + 1}. ${side} - ${status}\n`;
      });
      if (orderHistory.length > 3) {
        message += `...and ${orderHistory.length - 3} more\n`;
      }
    }

    await ctx.reply(message, {
      parse_mode: 'Markdown'
    });
  });

  // View DCA orders
  bot.action('view_dca_orders', async (ctx) => {
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    const result = await api.getDCAOrders(telegramId);

    if (!result.success) {
      await ctx.reply(`❌ **Failed to fetch DCA orders:** ${result.error || 'Unknown error'}`);
      return;
    }

    const { activeOrders = [], orderHistory = [] } = result;

    if (activeOrders.length === 0 && orderHistory.length === 0) {
      await ctx.reply('📊 **DCA Orders**\n\nYou have no DCA orders.', {
        parse_mode: 'Markdown'
      });
      return;
    }

    let message = '📊 **DCA Orders**\n\n';

    if (activeOrders.length > 0) {
      message += `🔄 **Active DCA (${activeOrders.length})**\n`;
      activeOrders.slice(0, 5).forEach((order: any, index: number) => {
        const amount = order.inAmount ? (parseFloat(order.inAmount) / 1e9).toFixed(4) : 'N/A';
        const remaining = order.numberOfOrders || 0;
        message += `${index + 1}. DCA ${amount} SOL (${remaining} remaining)\n`;
      });
      if (activeOrders.length > 5) {
        message += `...and ${activeOrders.length - 5} more\n`;
      }
      message += '\n';
    }

    if (orderHistory.length > 0) {
      message += `📚 **DCA History (${orderHistory.length})**\n`;
      orderHistory.slice(0, 3).forEach((order: any, index: number) => {
        const amount = order.inAmount ? (parseFloat(order.inAmount) / 1e9).toFixed(4) : 'N/A';
        const status = order.status || 'completed';
        message += `${index + 1}. DCA ${amount} SOL - ${status}\n`;
      });
      if (orderHistory.length > 3) {
        message += `...and ${orderHistory.length - 3} more\n`;
      }
    }

    await ctx.reply(message, {
      parse_mode: 'Markdown'
    });
  });

  // Vault management handlers
  bot.action(/^vault:traders:(.+)$/i, async (ctx) => {
    const chatId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      // Fetch traders from backend
      const response = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/traders/${chatId}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json() as { success: boolean; traders: any[] };

      if (data.success && data.traders) {
        let message = '👥 **Vault Traders**\n\n';

        if (data.traders.length === 0) {
          message += 'No approved traders yet.\n\nUse "➕ Vote to Add Trader" to propose new traders.';
        } else {
          message += `**Approved Traders (${data.traders.length}):**\n\n`;
          data.traders.forEach((trader: any, index: number) => {
            message += `${index + 1}. **${trader.name}**\n`;
            if (trader.username !== 'Unknown' && trader.username !== trader.name) {
              message += `   @${trader.username}\n`;
            }
            message += '\n';
          });
        }

        await ctx.reply(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              data.traders.length === 0
                ? [{ text: '➕ Vote to Add Trader', callback_data: `vault:add_trader:${chatId}` }]
                : [
                    { text: '➕ Vote to Add Trader', callback_data: `vault:add_trader:${chatId}` },
                    { text: '➖ Vote to Remove Trader', callback_data: `vault:remove_trader:${chatId}` }
                  ]
            ]
          }
        });
      } else {
        await ctx.reply('❌ **Failed to fetch traders**\n\nUnable to load trader information. Please try again later.', {
          parse_mode: 'Markdown'
        });
      }
    } catch (error) {
      console.error('Error fetching vault traders:', error);
      await ctx.reply('❌ **Error fetching traders**\n\nThere was a problem loading the trader list. Please try again later.', {
        parse_mode: 'Markdown'
      });
    }
  });

  bot.action(/^vault:add_trader:(.+)$/i, async (ctx) => {
    const chatId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      // Check if there's already an active poll
      const activePollResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/active-trader-poll/${chatId}`);
      const activePollData = await activePollResponse.json() as { success: boolean; poll: any };

      if (activePollData.success && activePollData.poll) {
        await ctx.reply('❌ **Active Poll Exists**\n\nThere\'s already an active trader poll. Please wait for it to complete or vote on it.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Get potential traders
      const tradersResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/potential-traders/${chatId}`);
      const tradersData = await tradersResponse.json() as { success: boolean; potentialTraders?: any[]; traders?: any[] };

      if (!tradersData.success) {
        throw new Error('Failed to load potential traders');
      }

      const potentialTraders = tradersData.potentialTraders || [];

      if (potentialTraders.length === 0) {
        await ctx.reply('❌ **No Potential Traders**\n\nAll depositors are already traders or there are no depositors.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Create menu with potential traders
      const buttons = potentialTraders.map((trader: any) => [
        { text: trader.username, callback_data: `add_trader_select:${chatId}:${trader.telegramId}` }
      ]);

      // Add cancel button
      buttons.push([{ text: '❌ Cancel', callback_data: 'add_trader_cancel' }]);

      await ctx.reply('👥 **Select Trader to Add**\n\nChoose a depositor to nominate as a trader:', {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: buttons
        }
      });

    } catch (error) {
      console.error('Error in add trader:', error);
      await ctx.reply('❌ **Error**\n\nFailed to load trader selection. Please try again.', {
        parse_mode: 'Markdown'
      });
    }
  });

  bot.action(/^vault:remove_trader:(.+)$/i, async (ctx) => {
    const chatId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      // Check if there's already an active poll
      const activePollResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/active-trader-poll/${chatId}`);
      const activePollData = await activePollResponse.json() as { success: boolean; poll: any };

      if (activePollData.success && activePollData.poll) {
        await ctx.reply('❌ **Active Poll Exists**\n\nThere\'s already an active trader poll. Please wait for it to complete or vote on it.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Get current traders
      const tradersResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/current-traders/${chatId}`);
      const tradersData = await tradersResponse.json() as { success: boolean; potentialTraders?: any[]; traders?: any[] };

      if (!tradersData.success) {
        throw new Error('Failed to load current traders');
      }

      const currentTraders = tradersData.traders || [];

      if (currentTraders.length === 0) {
        await ctx.reply('❌ **No Traders**\n\nThere are no traders to remove.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Create menu with current traders
      const buttons = currentTraders.map((trader: any) => [
        { text: trader.username, callback_data: `remove_trader_select:${chatId}:${trader.telegramId}` }
      ]);

      // Add cancel button
      buttons.push([{ text: '❌ Cancel', callback_data: 'remove_trader_cancel' }]);

      await ctx.reply('👥 **Select Trader to Remove**\n\nChoose a trader to remove:', {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: buttons
        }
      });

    } catch (error) {
      console.error('Error in remove trader:', error);
      await ctx.reply('❌ **Error**\n\nFailed to load trader selection. Please try again.', {
        parse_mode: 'Markdown'
      });
    }
  });

  // Trader selection handlers
  bot.action(/^add_trader_select:(.+):(.+)$/, async (ctx) => {
    const chatId = ctx.match[1]!;
    const targetUserId = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      // Get user details - if user doesn't exist, create them first
      let userData: { success: boolean; user: any };
      const userResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/users/${targetUserId}`);
      userData = await userResponse.json() as { success: boolean; user: any };

      if (!userData.success) {
        // Try to create the user if they don't exist
        // Creating user that doesn't exist
        const createResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/users`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            telegramId: targetUserId,
            username: null
          })
        });

        if (createResponse.ok) {
          const createData = await createResponse.json() as { user: any };
          userData = { success: true, user: { telegramUsername: null, ...createData.user } };
        } else {
          throw new Error('Failed to create user');
        }
      }

      const username = userData.user.telegramUsername || `User ${targetUserId.slice(-4)}`;

      // Create poll
      const pollResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/create-trader-poll`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chatId,
          targetUserId,
          pollType: 'add_trader',
          createdBy: telegramId
        })
      });

      if (!pollResponse.ok) {
        const errorData = await pollResponse.json() as { error?: string };
        throw new Error(errorData.error || 'Failed to create poll');
      }

      const pollData = await pollResponse.json() as { success: boolean; poll: any };

      // Send poll message to group
      const pollMessage = `🗳️ **TRADER POLL STARTED**\n\n` +
        `**Nominate:** ${username}\n` +
        `**Action:** Add as trader\n` +
        `**Ends:** ${new Date(pollData.poll.endsAt).toLocaleString()}\n\n` +
        `Vote using the buttons below:`;

      await ctx.telegram.sendMessage(chatId, pollMessage, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ Yes - Add Trader', callback_data: `vote_poll:${pollData.poll.id}:yes` }],
            [{ text: '❌ No - Keep Current', callback_data: `vote_poll:${pollData.poll.id}:no` }],
            [{ text: '🏁 End Poll', callback_data: `end_poll:${pollData.poll.id}` }]
          ]
        }
      });


    } catch (error: any) {
      console.error('Error creating trader poll:', error);
      await ctx.reply(`❌ **Error**\n\n${error.message || 'Failed to create poll'}.`, {
        parse_mode: 'Markdown'
      });
    }
  });

  bot.action(/^remove_trader_select:(.+):(.+)$/, async (ctx) => {
    const chatId = ctx.match[1]!;
    const targetUserId = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      // Get user details - if user doesn't exist, create them first
      let userData: { success: boolean; user: any };
      const userResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/users/${targetUserId}`);
      userData = await userResponse.json() as { success: boolean; user: any };

      if (!userData.success) {
        // Try to create the user if they don't exist
        // Creating user that doesn't exist
        const createResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/users`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            telegramId: targetUserId,
            username: null
          })
        });

        if (createResponse.ok) {
          const createData = await createResponse.json() as { user: any };
          userData = { success: true, user: { telegramUsername: null, ...createData.user } };
        } else {
          throw new Error('Failed to create user');
        }
      }

      const username = userData.user.telegramUsername || `User ${targetUserId.slice(-4)}`;

      // Create poll
      const pollResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/create-trader-poll`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chatId,
          targetUserId,
          pollType: 'remove_trader',
          createdBy: telegramId
        })
      });

      if (!pollResponse.ok) {
        const errorData = await pollResponse.json() as { error?: string };
        throw new Error(errorData.error || 'Failed to create poll');
      }

      const pollData = await pollResponse.json() as { success: boolean; poll: any };

      // Send poll message to group
      const pollMessage = `🗳️ **TRADER POLL STARTED**\n\n` +
        `**Target:** ${username}\n` +
        `**Action:** Remove as trader\n` +
        `**Ends:** ${new Date(pollData.poll.endsAt).toLocaleString()}\n\n` +
        `Vote using the buttons below:`;

      await ctx.telegram.sendMessage(chatId, pollMessage, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ Yes - Remove Trader', callback_data: `vote_poll:${pollData.poll.id}:yes` }],
            [{ text: '❌ No - Keep Trader', callback_data: `vote_poll:${pollData.poll.id}:no` }],
            [{ text: '🏁 End Poll', callback_data: `end_poll:${pollData.poll.id}` }]
          ]
        }
      });


    } catch (error: any) {
      console.error('Error creating trader poll:', error);
      await ctx.reply(`❌ **Error**\n\n${error.message || 'Failed to create poll'}.`, {
        parse_mode: 'Markdown'
      });
    }
  });

  // Poll voting handlers
  bot.action(/^vote_poll:(.+):(yes|no)$/, async (ctx) => {
    const pollId = ctx.match[1]!;
    const vote = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      const voteResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/vote-trader-poll`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          pollId,
          voterTelegramId: telegramId,
          vote
        })
      });

      if (!voteResponse.ok) {
        const errorData = await voteResponse.json() as { error?: string };
        throw new Error(errorData.error || 'Failed to cast vote');
      }

      const emoji = vote === 'yes' ? '✅' : '❌';
      await ctx.answerCbQuery(`${emoji} Vote recorded!`);

    } catch (error: any) {
      console.error('Error voting:', error);
      await ctx.answerCbQuery('❌ Failed to record vote');
    }
  });

  // End poll handler
  bot.action(/^end_poll:(.+)$/, async (ctx) => {
    const pollId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      const resolveResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/resolve-trader-poll`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          pollId
        })
      });

      if (!resolveResponse.ok) {
        const errorData = await resolveResponse.json() as { error?: string };
        throw new Error(errorData.error || 'Failed to resolve poll');
      }

      const resolveData = await resolveResponse.json() as { success: boolean; result: any };
      const result = resolveData.result;

      let resultMessage = `🏁 **POLL RESULTS**\n\n`;

      if (result.passed) {
        resultMessage += `✅ **PASSED**\n`;
        resultMessage += result.pollType === 'ADD_TRADER' ? `New trader added!\n` : `Trader removed!\n`;
      } else {
        resultMessage += `❌ **FAILED**\n`;
        resultMessage += result.pollType === 'ADD_TRADER' ? `Trader nomination rejected.\n` : `Trader removal rejected.\n`;
      }

      resultMessage += `\n**Votes:** ${result.yesVotes} Yes, ${result.noVotes} No\n`;
      resultMessage += `**Total Depositors:** ${result.totalDepositors}\n`;
      resultMessage += `**Required:** ${Math.floor(result.totalDepositors / 2) + 1} Yes votes`;

      await ctx.editMessageReplyMarkup({ inline_keyboard: [] }); // Remove buttons
      await ctx.editMessageText(resultMessage, { parse_mode: 'Markdown' });

    } catch (error: any) {
      console.error('Error ending poll:', error);
      await ctx.answerCbQuery('❌ Failed to end poll');
    }
  });

  // Cancel handlers
  bot.action('add_trader_cancel', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.reply('❌ **Add Trader Cancelled**', { parse_mode: 'Markdown' });
  });

  bot.action('remove_trader_cancel', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.reply('❌ **Remove Trader Cancelled**', { parse_mode: 'Markdown' });
  });

  bot.action(/^vault:shares:(.+):(.+)$/i, async (ctx) => {
    const chatId = ctx.match[1]!;
    const requestedUserId = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    try {
      // Fetch shareholders data from backend
      const response = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/shareholders/${chatId}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json() as { success: boolean; vault: any; shareholders: any[]; error?: string };

      if (data.success && data.vault && data.shareholders) {
        const vault = data.vault;
        const shareholders = data.shareholders;

        // Helper function to format large numbers with commas
        const formatNumber = (num: string) => {
          return parseFloat(num).toLocaleString('en-US');
        };

        let message = '📊 **Vault Shareholders**\n\n';

        // Vault overview
        message += `🏦 **Vault Overview:**\n`;
        message += `• Total Shares: ${formatNumber(vault.totalShares)}\n`;
        message += `• Value per Share: ${vault.sharePrice} SOL\n`;
        message += `• Total Portfolio: ${vault.totalPortfolioValue} SOL\n\n`;

        if (shareholders.length === 0) {
          message += 'No shareholders yet.\n\nUse `/deposit` to become the first shareholder!';
        } else {
          message += `👥 **Shareholders (${shareholders.length}):**\n\n`;

          shareholders.forEach((shareholder, index) => {
            message += `${index + 1}. **${shareholder.username}**\n`;
            message += `   • Ownership: ${shareholder.ownershipPercent}%\n`;
            message += `   • Shares: ${formatNumber(shareholder.shares)}\n`;
            message += `   • Value: ${shareholder.value} SOL\n\n`;
          });
        }

        await ctx.reply(message, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.reply('❌ **Failed to fetch shareholders**\n\nUnable to load shareholder information. Please try again later.', {
          parse_mode: 'Markdown'
        });
      }
    } catch (error) {
      console.error('Error fetching vault shareholders:', error);
      await ctx.reply('❌ **Error fetching shareholders**\n\nThere was a problem loading the shareholder data. Please try again later.', {
        parse_mode: 'Markdown'
      });
    }
  });

  bot.action(/^vault:portfolio:(.+)$/i, async (ctx) => {
    const chatId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      // Fetch portfolio data from backend
      const response = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/portfolio/${chatId}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json() as { success: boolean; portfolio: any; error?: string };

      if (data.success && data.portfolio) {
        const portfolio = data.portfolio;
        const stats = portfolio.vaultStats;

        let message = '💼 **Vault Portfolio**\n\n';

        if (portfolio.breakdown.length === 0) {
          message += 'No assets in the vault yet.\n\nUse `/deposit` to add funds to the vault!';
        } else {
          message += `**Total Value:** ${portfolio.totalValue} SOL\n\n`;
          message += `**Holdings:**\n`;

          portfolio.breakdown.forEach((asset: any, index: number) => {
            message += `${index + 1}. **${asset.symbol}** (${asset.name})\n`;
            message += `   • Balance: ${asset.balance}\n`;
            message += `   • Price: ${asset.price} SOL\n`;
            message += `   • Value: ${asset.value} SOL\n`;
            if (asset.note) {
              message += `   • ${asset.note}\n`;
            }
            message += '\n';
          });

          message += `**Vault Stats:**\n`;
          message += `• Total Shares: ${stats.totalShares}\n`;
          message += `• Total SOL Deposited: ${(parseInt(stats.totalSolDeposited) / 1_000_000_000).toFixed(4)} SOL\n`;
          message += `• Status: ${stats.isActive ? 'Active' : 'Inactive'}\n`;

          if (portfolio.disclaimer) {
            message += `\n*${portfolio.disclaimer}*`;
          }
        }

        await ctx.reply(message, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.reply('❌ **Failed to fetch portfolio**\n\nUnable to load portfolio information. Please try again later.', {
          parse_mode: 'Markdown'
        });
      }
    } catch (error) {
      console.error('Error fetching vault portfolio:', error);
      await ctx.reply('❌ **Error fetching portfolio**\n\nThere was a problem loading the portfolio data. Please try again later.', {
        parse_mode: 'Markdown'
      });
    }
  });

  // Withdrawal handlers
  bot.action(/^withdraw:percentage:(\d+):(.+)$/, async (ctx) => {
    const percentage = parseInt(ctx.match[1]!);
    const chatId = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    try {
      // Get user's current shares to calculate amount
      const sharesResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/shares/${chatId}/${telegramId}`);
      if (!sharesResponse.ok) {
        throw new Error('Failed to get share information');
      }

      const sharesData = await sharesResponse.json() as { success: boolean; shares: { owned: string } };
      if (!sharesData.success) {
        throw new Error('Failed to load shares');
      }

      const totalShares = parseFloat(sharesData.shares.owned);
      const sharesToWithdraw = Math.floor((percentage / 100) * totalShares);

      if (sharesToWithdraw <= 0) {
        await ctx.reply('❌ **Invalid withdrawal amount**\n\nCalculated amount is too small.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Process withdrawal
      const withdrawResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/withdraw`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chatId,
          telegramId,
          sharesAmount: sharesToWithdraw
        })
      });

      if (!withdrawResponse.ok) {
        const errorData = await withdrawResponse.json() as { error?: string };
        throw new Error(errorData.error || 'Withdrawal failed');
      }

      const withdrawData = await withdrawResponse.json() as { success: boolean; solReceived: string; newUserShares: string; signature: string };

      if (withdrawData.success) {
        const formatNumber = (num: string) => parseFloat(num).toLocaleString('en-US');
        await ctx.reply(`✅ **Withdrawal Successful!**\n\n` +
          `💸 **Shares Withdrawn:** ${formatNumber(sharesToWithdraw.toString())}\n` +
          `💰 **SOL Received:** ${withdrawData.solReceived} SOL\n` +
          `📊 **Remaining Shares:** ${formatNumber(withdrawData.newUserShares)}\n\n` +
          `🔗 **Transaction:** https://solscan.io/tx/${withdrawData.signature}`, {
          parse_mode: 'Markdown'
        });
      } else {
        throw new Error('Withdrawal failed');
      }
    } catch (error) {
      console.error('Withdrawal error:', error);
      await ctx.reply(`❌ **Withdrawal Failed**\n\n${error instanceof Error ? error.message : 'Unknown error occurred'}`, {
        parse_mode: 'Markdown'
      });
    }
  });

  bot.action(/^withdraw:custom:(.+)$/, async (ctx) => {
    const chatId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();


    await ctx.answerCbQuery();

    // Get user's shares data for the custom amount flow
    try {
      const response = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/shares/${chatId}/${telegramId}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json() as { success: boolean; shares: any };

      if (data.success && data.shares) {
        const shares = data.shares;

        // Start the custom withdrawal amount flow
        TokenStateMachine.startWithdrawalCustomAmount(telegramId, chatId, shares.owned, shares.value);

        const formatNumber = (num: string) => parseFloat(num).toLocaleString('en-US');
        await ctx.reply(`💸 **Custom Withdrawal Amount**\n\nYou own **${formatNumber(shares.owned)}** shares ($${shares.value} value).\n\nHow many shares would you like to withdraw?\n\nSend me a number (e.g., 1000):`, {
          parse_mode: 'Markdown',
          reply_markup: {
            force_reply: true
          }
        });
      } else {
        await ctx.reply('❌ **Error loading shares data**\n\nUnable to load your share information for custom withdrawal.', {
          parse_mode: 'Markdown'
        });
      }
    } catch (error) {
      console.error('Error fetching shares for custom withdrawal:', error);
      await ctx.reply('❌ **Error**\n\nUnable to load your share information for custom withdrawal.', {
        parse_mode: 'Markdown'
      });
    }
  });

  bot.action('withdraw:cancel', async (ctx) => {

    await ctx.answerCbQuery();

    await ctx.reply('❌ **Withdrawal Cancelled**\n\nYour withdrawal request has been cancelled.', {
      parse_mode: 'Markdown'
    });
  });
}
