// Callback action handlers for the Telegram bot
import { Markup } from 'telegraf';
import { BackendAPI } from '../utils/api.js';
import {
  handleSwapCallback,
  handleCustomSwap,
  handleDCACallback,
  handleLimitCallback,
  handleRefreshCallback,
  handleCancelCallback,
  handleSellTokenCallback,
  handleSellPercentageCallback,
  handleViewLimitOrdersCallback,
  handleViewDCAOrdersCallback
} from './callbacks.js';

/**
 * Set up all callback action handlers for the bot
 * @param bot - The Telegraf bot instance
 */
export function setupActions(bot: any) {
  // Swap callbacks
  bot.action(/^swap:buy:(.+):(.+)$/, async (ctx: any) => {
    await handleSwapCallback(ctx, ctx.match[1], ctx.match[2]);
  });

  bot.action(/^swap:buy:custom:(.+)$/, async (ctx: any) => {
    await handleCustomSwap(ctx, ctx.match[1]);
  });

  // DCA callbacks
  bot.action(/^dca:(.+)$/, async (ctx: any) => {
    await handleDCACallback(ctx, ctx.match[1]);
  });

  // DCA configuration - set state and send prompt
  bot.action(/^dca_interval:(.+):(.+)$/, async (ctx: any) => {
    console.log('DCA interval button clicked with:', ctx.match[1], ctx.match[2]);
    const currentInterval = ctx.match[1]!;
    const tokenAddress = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    // Set state for awaiting DCA interval input
    if (ctx.session.trading) {
      ctx.session.trading.awaitingDCAConfig = 'interval';
    }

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
      reply_markup: { force_reply: true }
    });

    // Store prompt message ID for cleanup
    if (ctx.session.trading) {
      ctx.session.trading.promptMessageId = promptMessage.message_id;
    }
  });

  bot.action(/^dca_txns:(.+):(.+)$/, async (ctx: any) => {
    console.log('DCA transactions button clicked with:', ctx.match[1], ctx.match[2]);
    const currentTxns = ctx.match[1]!;
    const tokenAddress = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    // Set state for awaiting DCA transaction count input
    if (ctx.session.trading) {
      ctx.session.trading.awaitingDCAConfig = 'txns';
    }

    await ctx.answerCbQuery();
    const promptMessage = await ctx.reply(`🔢 **Set Number of DCA Transactions**

Enter desired number of transactions for your DCA order:

Examples:
• \`5\` = 5 transactions
• \`20\` = 20 transactions
• \`100\` = 100 transactions

Current: \`${currentTxns}\``, {
      parse_mode: 'Markdown',
      reply_markup: { force_reply: true }
    });

    // Store prompt message ID for cleanup
    if (ctx.session.trading) {
      ctx.session.trading.promptMessageId = promptMessage.message_id;
    }
  });

  bot.action(/^dca_slippage:(.+):(.+)$/, async (ctx: any) => {
    console.log('DCA slippage button clicked with:', ctx.match[1], ctx.match[2]);
    const currentSlippage = ctx.match[1]!;
    const tokenAddress = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    // Set state for awaiting DCA slippage input
    if (ctx.session.trading) {
      ctx.session.trading.awaitingDCAConfig = 'slippage';
    }

    await ctx.answerCbQuery();
    const promptMessage = await ctx.reply(`📊 **Set DCA Slippage**

Enter desired slippage % for DCA transactions:

Examples:
• \`5\` = 5% slippage
• \`10\` = 10% slippage
• \`20\` = 20% slippage

Current: \`${currentSlippage}%\``, {
      parse_mode: 'Markdown',
      reply_markup: { force_reply: true }
    });

    // Store prompt message ID for cleanup
    if (ctx.session.trading) {
      ctx.session.trading.promptMessageId = promptMessage.message_id;
    }
  });

  // DCA Buy handlers
  bot.action(/^dca_buy:5:(.+)$/, async (ctx: any) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();
    const { BackendAPI } = await import('../utils/api.js');
    const api = new BackendAPI();

    console.log('DCA Buy 5.0 SOL clicked for token:', tokenAddress);

    // Check if this is a group chat - use vault DCA
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
      await ctx.answerCbQuery('❌ Vault trading not yet implemented. Please use private chats for individual trading.');
      return;
    }

    // Get DCA config from session
    if (!ctx.session.trading) {
      await ctx.answerCbQuery('❌ DCA configuration not found. Please start over.');
      return;
    }

    const config = ctx.session.trading;
    if (!config.tokenData) {
      await ctx.answerCbQuery('❌ DCA configuration not found. Please start over.');
      return;
    }

    // Check user balance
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
💰 Available: ${solBalance.toFixed(8)} SOL

Please fund your wallet with at least ${(requiredAmount - solBalance).toFixed(8)} more SOL to create this DCA order.`, {
        parse_mode: 'Markdown'
      });
      return;
    }

    // Create DCA order
    const result = await api.createDCAOrder({
      telegramId,
      inputMint: "So11111111111111111111111111111111111111112", // SOL
      outputMint: config.tokenData.token_address!,
      amount: requiredAmount,
      transactionCount: config.transactionCount,
      interval: config.interval,
      slippage: config.slippage
    });

    if (result.success && result.order) {
      await ctx.answerCbQuery();
      // Update the message to show success
      await ctx.editMessageReplyMarkup({
        inline_keyboard: [
          [
            { text: '✅ DCA Started!', callback_data: `dca_started:${tokenAddress}` }
          ],
          [
            { text: '🔄 Refresh', callback_data: `refresh:${tokenAddress}` }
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
  });

  bot.action(/^dca_buy:custom:(.+)$/, async (ctx: any) => {
    const tokenAddress = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    console.log('DCA Buy X SOL clicked for token:', tokenAddress);

    // Check if this is a group chat - not implemented yet
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {
      await ctx.answerCbQuery('❌ Vault trading not yet implemented. Please use private chats for individual trading.');
      return;
    }

    // Set state for awaiting DCA amount input
    if (ctx.session.trading) {
      ctx.session.trading.awaitingDCAConfig = 'amount';
    }

    await ctx.answerCbQuery();
    const promptMessage = await ctx.reply(`💰 **Set DCA Amount**

Enter the total SOL amount you want to spend on DCA:

Examples:
• \`10\` = 10 SOL total
• \`25.5\` = 25.5 SOL total
• \`100\` = 100 SOL total

This amount will be split across ${ctx.session.trading?.transactionCount || 10} transactions.`, {
      parse_mode: 'Markdown',
      reply_markup: { force_reply: true }
    });

    // Store prompt message ID for cleanup
    if (ctx.session.trading) {
      ctx.session.trading.promptMessageId = promptMessage.message_id;
    }
  });

  // Limit order callbacks
  bot.action(/^limit:(buy|sell):(.+)$/, async (ctx: any) => {
    await handleLimitCallback(ctx, ctx.match[1], ctx.match[2]);
  });

  // Handle malformed limit callbacks (like limit:sell:sell:token)
  bot.action(/^limit:.+:(buy|sell):(.+)$/, async (ctx: any) => {
    const callbackData = ctx.update.callback_query.data;
    console.log('Malformed limit callback:', callbackData);
    const parts = callbackData.split(':');
    const action = ctx.match[1]; // buy or sell
    const token = ctx.match[2]; // token address
    console.log('Extracted action:', action, 'token:', token);
    await handleLimitCallback(ctx, action, token);
  });

  // Handle top mode row "Limit" button
  bot.action(/^limit:(.+)$/, async (ctx: any) => {
    const token = ctx.match[1];
    // Make sure this is not a buy/sell command (should be just the token)
    if (token.includes(':')) {
      console.log('Skipping malformed limit callback in top handler:', ctx.update.callback_query.data);
      return;
    }
    const { buildLimitOrderMenu } = await import('../utils/menus.js');
    await ctx.editMessageReplyMarkup(buildLimitOrderMenu(token));
    await ctx.answerCbQuery();
  });

  // Refresh callbacks
  bot.action(/^refresh:(.+)$/, async (ctx: any) => {
    await handleRefreshCallback(ctx, ctx.match[1]);
  });

  // Cancel callbacks
  bot.action('cancel', async (ctx: any) => {
    await handleCancelCallback(ctx);
  });

  // Balance and selling callbacks
  bot.action(/^sell_token:(.+):(.+)$/, async (ctx: any) => {
    await handleSellTokenCallback(ctx, ctx.match[1], ctx.match[2]);
  });

  bot.action(/^sell:(\d+|custom):(.+)$/, async (ctx: any) => {
    await handleSellPercentageCallback(ctx, ctx.match[1], ctx.match[2]);
  });

  // Order management callbacks
  bot.action('view_limit_orders', async (ctx: any) => {
    await handleViewLimitOrdersCallback(ctx);
  });

  bot.action('view_dca_orders', async (ctx: any) => {
    await handleViewDCAOrdersCallback(ctx);
  });

  // Vault management callbacks
  bot.action(/^vault:traders:(.+)$/, async (ctx: any) => {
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

        const buttons = [
          [{ text: '➕ Vote to Add Trader', callback_data: `vault:add_trader:${chatId}` }],
          [{ text: '➖ Vote to Remove Trader', callback_data: `vault:remove_trader:${chatId}` }]
        ];

        await ctx.reply(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: buttons
          }
        });
      } else {
        await ctx.reply('❌ Failed to fetch vault traders.');
      }
    } catch (error) {
      console.error('Error fetching vault traders:', error);
      await ctx.reply('❌ Error fetching vault traders. Please try again.');
    }
  });

  // Add trader voting system
  bot.action(/^vault:add_trader:(.+)$/, async (ctx: any) => {
    const chatId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    try {
      const api = new BackendAPI();

      // Check if there's already an active poll
      const activePollData = await api.getActiveTraderPoll(chatId);

      if (activePollData.success && activePollData.poll) {
        await ctx.reply('❌ **Active Poll Exists**\n\nThere\'s already an active trader poll. Please wait for it to complete or vote on it.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Get potential traders
      const tradersData = await api.getPotentialTraders(chatId);

      if (!tradersData.success) {
        throw new Error(tradersData.error || 'Failed to load potential traders');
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
        { text: trader.username || `User ${trader.telegramId.slice(-4)}`, callback_data: `add_trader_select:${chatId}:${trader.telegramId}` }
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
      await ctx.reply('❌ Error loading potential traders. Please try again.');
    }
  });

  // Remove trader voting system
  bot.action(/^vault:remove_trader:(.+)$/, async (ctx: any) => {
    const chatId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    try {
      const api = new BackendAPI();

      // Check if there's already an active poll
      const activePollData = await api.getActiveTraderPoll(chatId);

      if (activePollData.success && activePollData.poll) {
        await ctx.reply('❌ **Active Poll Exists**\n\nThere\'s already an active trader poll. Please wait for it to complete or vote on it.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Get current traders
      const tradersData = await api.getCurrentTraders(chatId);

      if (!tradersData.success) {
        throw new Error(tradersData.error || 'Failed to load current traders');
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
        { text: trader.username || `User ${trader.telegramId.slice(-4)}`, callback_data: `remove_trader_select:${chatId}:${trader.telegramId}` }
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
      await ctx.reply('❌ Error loading current traders. Please try again.');
    }
  });

  // Handle trader selection for adding
  bot.action(/^add_trader_select:(.+):(.+)$/, async (ctx: any) => {
    const chatId = ctx.match[1]!;
    const targetUserId = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    try {
      const api = new BackendAPI();

      // Get user details - if user doesn't exist, create them first
      let userData = await api.getUser(targetUserId);

      if (!userData?.user) {
        // Try to create the user if they don't exist
        const createData = await api.createOrGetUser(targetUserId, undefined);
        if (createData?.user) {
          userData = { user: createData.user };
        } else {
          throw new Error('Failed to create user');
        }
      }

      const username = userData.user.telegramUsername || `User ${targetUserId.slice(-4)}`;

      // Create poll
      const pollData = await api.createTraderPoll(chatId, targetUserId, 'add_trader', telegramId);

      if (!pollData.success) {
        throw new Error(pollData.error || 'Failed to create poll');
      }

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

  // Handle trader selection for removing
  bot.action(/^remove_trader_select:(.+):(.+)$/, async (ctx: any) => {
    const chatId = ctx.match[1]!;
    const targetUserId = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    try {
      const api = new BackendAPI();

      // Get user details
      const userData = await api.getUser(targetUserId);

      if (!userData?.user) {
        throw new Error('User not found');
      }

      const username = userData.user.telegramUsername || `User ${targetUserId.slice(-4)}`;

      // Create poll
      const pollData = await api.createTraderPoll(chatId, targetUserId, 'remove_trader', telegramId);

      if (!pollData.success) {
        throw new Error(pollData.error || 'Failed to create poll');
      }

      // Send poll message to group
      const pollMessage = `🗳️ **TRADER POLL STARTED**\n\n` +
        `**Nominate:** ${username}\n` +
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
      console.error('Error creating trader removal poll:', error);
      await ctx.reply(`❌ **Error**\n\n${error.message || 'Failed to create poll'}.`, {
        parse_mode: 'Markdown'
      });
    }
  });

  // Handle voting on polls
  bot.action(/^vote_poll:(.+):(yes|no)$/, async (ctx: any) => {
    const pollId = ctx.match[1]!;
    const vote = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    try {
      const api = new BackendAPI();
      const voteResult = await api.voteTraderPoll(pollId, telegramId, vote);

      if (!voteResult.success) {
        throw new Error(voteResult.error || 'Failed to cast vote');
      }

      const emoji = vote === 'yes' ? '✅' : '❌';
      await ctx.answerCbQuery(`${emoji} Vote recorded!`);

    } catch (error: any) {
      console.error('Error voting:', error);
      await ctx.answerCbQuery('❌ Failed to record vote');
    }
  });

  // Handle ending polls early
  bot.action(/^end_poll:(.+)$/, async (ctx: any) => {
    const pollId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    try {
      const api = new BackendAPI();
      const resolveResult = await api.resolveTraderPoll(pollId);

      if (!resolveResult.success) {
        throw new Error(resolveResult.error || 'Failed to resolve poll');
      }

      const result = resolveResult.result;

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

  // Cancel handlers for trader selection
  bot.action('add_trader_cancel', async (ctx: any) => {
    await ctx.answerCbQuery('❌ Add trader cancelled');
  });

  bot.action('remove_trader_cancel', async (ctx: any) => {
    await ctx.answerCbQuery('❌ Remove trader cancelled');
  });

  bot.action(/^vault:shares:(.+):(.+)$/, async (ctx: any) => {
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
        await ctx.reply('❌ Failed to fetch vault shareholders.');
      }
    } catch (error) {
      console.error('Error fetching vault shareholders:', error);
      await ctx.reply('❌ Error fetching vault shareholders. Please try again.');
    }
  });

  bot.action(/^vault:portfolio:(.+)$/, async (ctx: any) => {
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
          message += `• Total SOL Deposited: ${(parseInt(stats.totalSolDeposited) / 1_000_000_000).toFixed(8)} SOL\n`;
          message += `• Status: ${stats.isActive ? 'Active' : 'Inactive'}\n`;

          if (portfolio.disclaimer) {
            message += `\n*${portfolio.disclaimer}*`;
          }
        }

        await ctx.reply(message, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.reply('❌ Failed to fetch vault portfolio.');
      }
    } catch (error) {
      console.error('Error fetching vault portfolio:', error);
      await ctx.reply('❌ Error fetching vault portfolio. Please try again.');
    }
  });

  // Withdrawal callbacks
  bot.action(/^withdraw:percentage:(\d+):(.+)$/, async (ctx: any) => {
    const percentage = parseInt(ctx.match[1]!);
    const chatId = ctx.match[2]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    try {
      // Get withdrawal session data
      const withdrawalData = ctx.session.withdrawal;
      if (!withdrawalData || withdrawalData.chatId !== chatId) {
        await ctx.reply('❌ **Session Expired**\n\nPlease start the withdrawal process again.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      const totalShares = parseFloat(withdrawalData.totalShares);
      const sharesToWithdraw = Math.floor((percentage / 100) * totalShares);

      if (sharesToWithdraw <= 0) {
        await ctx.telegram.sendMessage(chatId, '❌ **Invalid withdrawal amount**\n\nCalculated amount is too small.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      if (sharesToWithdraw > totalShares) {
        await ctx.telegram.sendMessage(chatId, '❌ **Invalid withdrawal amount**\n\nCannot withdraw more shares than you own.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Process withdrawal - send sharesAmount as required by backend
      const response = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/withdraw`, {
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

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' })) as { error: string };
        throw new Error(errorData.error || 'Withdrawal failed');
      }

      const withdrawData = await response.json() as { success: boolean; solReceived: string; newUserShares: string; signature: string; error?: string };

      if (withdrawData.success) {
        const formatNumber = (num: string) => parseFloat(num).toLocaleString('en-US');
        const successMessage = `✅ **Withdrawal Successful!**\n\n` +
          `💸 **Shares Withdrawn:** ${formatNumber(sharesToWithdraw.toString())}\n` +
          `💰 **SOL Received:** ${withdrawData.solReceived} SOL\n` +
          `📊 **Remaining Shares:** ${formatNumber(withdrawData.newUserShares)}\n\n` +
          `🔗 **Transaction:** https://solscan.io/tx/${withdrawData.signature}`;

        await ctx.telegram.sendMessage(chatId, successMessage, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.telegram.sendMessage(chatId, `❌ Withdrawal failed: ${withdrawData.error || 'Unknown error'}`);
      }

    } catch (error: any) {
      console.error('Withdrawal processing error:', error);
      await ctx.telegram.sendMessage(chatId, `❌ **Error**\n\n${error.message || 'Failed to process withdrawal'}.`, {
        parse_mode: 'Markdown'
      });
    }

    ctx.session.withdrawal = undefined;
  });

  bot.action(/^withdraw:custom:(.+)$/, async (ctx: any) => {
    const chatId = ctx.match[1]!;
    const telegramId = ctx.from!.id.toString();

    await ctx.answerCbQuery();

    // For custom withdrawal, we need to ask for the amount
    // This could be implemented as a scene or inline input
    await ctx.reply('💰 **Custom Withdrawal Amount**\n\nPlease reply with the amount of SOL you want to withdraw (e.g., 1.5):', {
      parse_mode: 'Markdown',
      reply_markup: { force_reply: true }
    });

    // Store state for custom withdrawal
    if (ctx.session.withdrawal) {
      ctx.session.withdrawal.customMode = true;
    }
  });

  bot.action('withdraw:cancel', async (ctx: any) => {
    await ctx.answerCbQuery('❌ Withdrawal cancelled');
    ctx.session.withdrawal = undefined;
  });

  // Admin check callback for welcome message
  bot.action('check_admin', async (ctx: any) => {
    try {
      await ctx.answerCbQuery();

      // Re-check admin status
      let isAdmin = false;
      try {
        const botMemberInfo = await ctx.getChatMember(ctx.botInfo.id);
        isAdmin = botMemberInfo.status === 'administrator';
      } catch (error) {
        console.error('Error re-checking admin status:', error);
      }

      if (isAdmin) {
        // Update the welcome message to show admin confirmed
        const updatedWelcomeMessage = `🎉 **Thanks for adding me to the group chat!**\n\n` +
          `✅ **Admin permissions confirmed!**\n\n` +
          `You can use me to:\n` +
          `• 🏦 Pool your money together\n` +
          `• 🗳️ Vote for traders\n` +
          `• 📈 Share profits from group trading\n\n` +
          `Let's get started!`;

        // Update keyboard: show admin confirmed and create vault button
        const updatedInlineKeyboard = Markup.inlineKeyboard([
          [
            Markup.button.callback('✅ Admin Confirmed', 'admin_already_confirmed')
          ],
          [Markup.button.callback('🏦 Create Vault', 'create_vault')]
        ]);

        await ctx.editMessageText(updatedWelcomeMessage, {
          parse_mode: 'Markdown',
          reply_markup: updatedInlineKeyboard.reply_markup
        });
      } else {
        // Update the welcome message to show still not admin
        const updatedWelcomeMessage = `🎉 **Thanks for adding me to the group chat!**\n\n` +
          `⚠️ **Admin Required for Full Functionality**\n\n` +
          `❌ **Still Not Admin**\n\n` +
          `To use vault features safely, I need admin permissions:\n` +
          `• Read all trading commands reliably\n` +
          `• Send important vault notifications\n` +
          `• Moderate spam if needed\n\n` +
          `**Please make me an administrator first!**\n\n` +
          `Then use the buttons below:`;

        // Update keyboard: show try again button
        const updatedInlineKeyboard = Markup.inlineKeyboard([
          [
            Markup.button.callback('❌ Try Again - Still Not Admin', 'check_admin')
          ]
        ]);

        await ctx.editMessageText(updatedWelcomeMessage, {
          parse_mode: 'Markdown',
          reply_markup: updatedInlineKeyboard.reply_markup
        });
      }
    } catch (error) {
      console.error('Check admin callback error:', error);
      await ctx.answerCbQuery('Error checking admin status');
    }
  });

  // Placeholder for admin confirmed button (does nothing)
  bot.action('admin_already_confirmed', async (ctx: any) => {
    await ctx.answerCbQuery('Admin status already confirmed!');
  });

  // Create vault button - starts vault creation wizard
  bot.action('create_vault', async (ctx: any) => {
    try {
      await ctx.answerCbQuery();

      // Check if this is a group chat
      if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
        await ctx.reply('❌ Vault creation is only available in group chats.');
        return;
      }

      // Check if bot is admin
      try {
        const botMemberInfo = await ctx.getChatMember(ctx.botInfo.id);
        if (botMemberInfo.status !== 'administrator') {
          await ctx.reply('❌ I need to be an administrator to create vaults in this group.');
          return;
        }
      } catch (error) {
        console.error('Error checking admin status:', error);
        await ctx.reply('❌ Unable to verify admin permissions.');
        return;
      }

      // Start vault creation wizard
      await ctx.scene.enter('vault-creation-wizard');
    } catch (error) {
      console.error('Create vault action error:', error);
      await ctx.answerCbQuery('Error starting vault creation');
    }
  });
}
