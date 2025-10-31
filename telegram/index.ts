import { Telegraf, Markup } from "telegraf";
import { message } from "telegraf/filters";
import { BackendAPI, type Balances } from "./src/api";
import { formatTokenResponse } from "./src/showToken";
import { buildSwapMenu, buildSellMenu, buildDCAMenu, setupMenus } from "./src/menus";
import { TokenStateMachine } from "./src/statemachine";

const bot = new Telegraf(process.env.BOT_TOKEN!);
const api = new BackendAPI();

// Middleware to ensure command is used in private chat only
const privateChatOnly = async (ctx: any, next: () => Promise<void>) => {
  if (ctx.chat?.type !== 'private') {
    await ctx.reply('❌ This command can only be used in a private chat with me. Please message me directly.');
    return;
  }
  await next();
};

// Check if user is authorized to trade in this chat
const isAuthorizedTrader = async (ctx: any, api: BackendAPI): Promise<boolean> => {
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
};

bot.start(privateChatOnly, async (ctx) => {
  try {
    const telegramId = ctx.from!.id.toString();
    // Use username if available, otherwise use first name
    const username = ctx.from!.username || ctx.from!.first_name;

    // Create or get user from backend
    const result = await api.createOrGetUser(telegramId.toString(), username);

    if (result?.user) {
      ctx.reply(`welcome to fuyo fund bot, your wallet is ${result.user.publicKey}`);
    } else {
      ctx.reply("error creating wallet");
    }
  } catch (error) {
    console.error("Start command error:", error);
    ctx.reply("error");
  }
});

// Balance command
bot.command("balance", async (ctx) => {
  try {
    const telegramId = ctx.from!.id.toString();

    // Get user
    const userResponse = await api.getUser(telegramId.toString());
    if (!userResponse?.user?.publicKey) {
      await ctx.reply("❌ No wallet found. Please use /start to create one.");
      return;
    }

    await ctx.reply("🔄 Fetching your balances...");

    // Fetch SOL and token balances from backend
    const balances = await api.getBalances(userResponse.user.publicKey);

    if (!balances) {
      await ctx.reply("❌ Failed to fetch balances");
      return;
    }

    // Format the response
    let response = `💰 **Your Balances**\n\n`;
    response += `**SOL:** ${balances.solBalance.toFixed(4)} SOL\n\n`;

    // Create inline keyboard for selling tokens
    const inlineKeyboard = [];

    if (balances.tokenBalances.length > 0) {
      response += `**Tokens:**\n`;
      for (const token of balances.tokenBalances) {
        const symbol = token.symbol || 'Unknown';
        const name = token.name ? ` (${token.name})` : '';
        response += `• ${token.balance.toFixed(4)} ${symbol}${name}\n`;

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
    console.error('Balance command error:', error);
    await ctx.reply(`❌ Failed to fetch balances: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
});

// Vault command - show vault management options
bot.command('vault', async (ctx) => {
  const telegramId = ctx.from!.id.toString();

  // Check if this is a group chat (vaults only exist in groups)
  if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
    await ctx.reply('❌ Vault commands are only available in group chats where vaults exist.');
    return;
  }

  const chatId = ctx.chat.id.toString();

  await ctx.reply('🏦 **Vault Management**\n\nChoose what you want to view:', {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [
        [{ text: '👥 See Traders', callback_data: `vault:traders:${chatId}` }],
        [{ text: '➕ Vote to Add Trader', callback_data: `vault:add_trader:${chatId}` }],
        [{ text: '➖ Vote to Remove Trader', callback_data: `vault:remove_trader:${chatId}` }],
        [{ text: '📊 See Shares', callback_data: `vault:shares:${chatId}:${telegramId}` }],
        [{ text: '💼 See Portfolio', callback_data: `vault:portfolio:${chatId}` }]
      ]
    }
  });
});

// Withdraw command - initiate withdrawal request
bot.command('withdraw', async (ctx) => {
  const telegramId = ctx.from!.id.toString();

  // Check if this is a group chat (vaults only exist in groups)
  if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
    await ctx.reply('❌ Withdrawal commands are only available in group chats where vaults exist.');
    return;
  }

  const chatId = ctx.chat.id.toString();

  // Get user's shares data first
  try {
    const response = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/shares/${chatId}/${telegramId}`);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json() as { success: boolean; shares: any; error?: string };

    if (data.success && data.shares) {
      const shares = data.shares;

      if (shares.owned === '0') {
        await ctx.reply('❌ **No Shares Available**\n\nYou don\'t own any shares in this vault. Use `/deposit` to invest first.', {
          parse_mode: 'Markdown'
        });
        return;
      }

      // Get username for display
      let displayName = 'User';
      try {
        const userResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/users/${telegramId}`);
        if (userResponse.ok) {
          const userData = await userResponse.json() as { user: { telegramUsername: string | null } };
          if (userData.user?.telegramUsername) {
            displayName = userData.user.telegramUsername;
          } else {
            displayName = `User ${telegramId.slice(-4)}`;
          }
        }
      } catch (error) {
        displayName = `User ${telegramId.slice(-4)}`;
      }

      // Helper function to format large numbers with commas
      const formatNumber = (num: string) => {
        return parseFloat(num).toLocaleString('en-US');
      };

      const message = `💸 **Withdrawal Request**\n\n` +
        `**${displayName}'s Current Shares:**\n` +
        `• Shares Owned: ${formatNumber(shares.owned)}\n` +
        `• Share Value: $${shares.value}\n` +
        `• Ownership: ${shares.percentage}%\n` +
        `• Your SOL Deposited: ${(parseInt(shares.userSolDeposited) / 1_000_000_000).toFixed(4)} SOL\n\n` +
        `Choose withdrawal amount:`;

      await ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: '25%', callback_data: `withdraw:percentage:25:${chatId}` },
              { text: '50%', callback_data: `withdraw:percentage:50:${chatId}` }
            ],
            [
              { text: '100%', callback_data: `withdraw:percentage:100:${chatId}` },
              { text: 'Custom Amount', callback_data: `withdraw:custom:${chatId}` }
            ],
            [{ text: '❌ Cancel my withdraw request', callback_data: 'withdraw:cancel' }]
          ]
        }
      });
    } else {
      await ctx.reply('❌ **Error loading shares data**\n\nUnable to load your share information. Please try again later.', {
        parse_mode: 'Markdown'
      });
    }
  } catch (error) {
    console.error('Error fetching shares for withdrawal:', error);
    await ctx.reply('❌ **Error**\n\nThere was a problem loading your share information. Please try again later.', {
      parse_mode: 'Markdown'
    });
  }
});

// Orders command - show order management options
bot.command('orders', async (ctx) => {
  const telegramId = ctx.from!.id.toString();

  await ctx.reply('📋 **Order Management**\n\nChoose what you want to view:', {
    parse_mode: 'Markdown',
    reply_markup: Markup.inlineKeyboard([
      [Markup.button.callback('🎯 View Limit Orders', 'view_limit_orders')],
      [Markup.button.callback('📊 View DCA Orders', 'view_dca_orders')]
    ]).reply_markup
  });
});

// Deposit command
bot.command('deposit', async (ctx) => {
  try {
    const message = ctx.message;
    if (!message || message.chat.type !== 'group' && message.chat.type !== 'supergroup') {
      await ctx.reply('❌ Deposits are only available in group chats.');
      return;
    }

    const telegramId = ctx.from!.id.toString();
    const groupChatId = message.chat.id;

    // Check if user has a wallet set up
    const backendApi = new BackendAPI();
    const userResponse = await backendApi.getUser(telegramId);

    if (!userResponse?.user?.publicKey) {
      await ctx.reply('❌ You need to set up a wallet first. Use `/start` in a private chat with the bot to create your wallet.');
      return;
    }

    // For now, we'll assume there's only one vault per group
    // TODO: Implement vault selection logic
    // For simplicity, we'll use a placeholder vault ID for now

    await ctx.reply('🏦 **Deposit to Vault**\n\n' +
      'Please reply with the amount of SOL you want to deposit (e.g., 1.5):', {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    // Set state to await deposit amount
    // TODO: Replace with actual vault ID selection
    TokenStateMachine.startDeposit(telegramId, 'placeholder-vault-id', groupChatId.toString());

  } catch (error) {
    console.error('Deposit command error:', error);
    await ctx.reply('❌ An error occurred while starting the deposit process.');
  }
});

// Register menus/actions BEFORE launching
setupMenus(bot, api);

// Group chat welcome message
bot.on('my_chat_member', async (ctx) => {
  try {
    if (ctx.myChatMember && ctx.chat) {
      const chat = ctx.chat;
      const newStatus = ctx.myChatMember.new_chat_member.status;
      const oldStatus = ctx.myChatMember.old_chat_member?.status;

      const chatTitle = (chat?.type === 'group' || chat?.type === 'supergroup') ? chat.title : 'unknown';

      if (chat && (chat.type === 'group' || chat.type === 'supergroup') && newStatus === 'member') {
        let isAdmin = false;
        try {
          const botMemberInfo = await ctx.getChatMember(ctx.botInfo.id);
          isAdmin = botMemberInfo.status === 'administrator';
        } catch (error) {
          // Could not check admin status
        }

        let welcomeMessage = `🎉 **Thanks for adding me to the group chat!**\n\n`;
        let inlineKeyboard;

        if (!isAdmin) {
          welcomeMessage += `⚠️ **Admin Required for Full Functionality**\n\n` +
            `To use vault features safely, I need admin permissions:\n` +
            `• Read all trading commands reliably\n` +
            `• Send important vault notifications\n` +
            `• Moderate spam if needed\n\n` +
            `**Please make me an administrator first!**\n\n` +
            `Then use the buttons below:`;

          inlineKeyboard = Markup.inlineKeyboard([
            [Markup.button.callback('✅ I Made You Admin', 'check_admin')]
          ]);
    } else {
          welcomeMessage += `✅ **Admin permissions confirmed!**\n\n` +
            `You can use me to:\n` +
            `• 🏦 Pool your money together\n` +
            `• 🗳️ Vote for traders\n` +
            `• 📈 Share profits from group trading\n\n` +
            `Let's get started!`;

          inlineKeyboard = Markup.inlineKeyboard([
            [Markup.button.callback('🏦 Create Vault', 'create_vault')]
          ]);
        }

        await ctx.reply(welcomeMessage, {
        parse_mode: 'Markdown',
          reply_markup: inlineKeyboard.reply_markup
        });
      }
    }
  } catch (error) {
    console.error('Group welcome error:', error);
  }
});

// Handle callback queries for vault actions
bot.action('create_vault', async (ctx) => {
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

    const telegramId = ctx.from!.id.toString();
    const groupChatId = ctx.chat.id;

    // Start vault creation conversation
    TokenStateMachine.startVaultCreation(telegramId, groupChatId.toString());

    await ctx.reply(`🏦 **Let's create a vault for this group!**\n\n` +
      `📝 **Step 1:** Reply with a name for your vault:`, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

  } catch (error) {
    console.error('Create vault callback error:', error);
    await ctx.reply('❌ Error preparing vault creation.');
  }
});

bot.action('show_details', async (ctx) => {
  try {
    await ctx.answerCbQuery();

    const detailsMessage = `📋 **Group Trading Details**\n\n` +
      `Details will be shown to group members in this message.\n\n` +
      `Coming soon... 🚧`;

    await ctx.reply(detailsMessage, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error('Show details callback error:', error);
  }
});

bot.action('check_admin', async (ctx) => {
  try {
    await ctx.answerCbQuery();

    // Re-check admin status
    let isAdmin = false;
    try {
      const botMemberInfo = await ctx.getChatMember(ctx.botInfo.id);
      isAdmin = botMemberInfo.status === 'administrator';
    } catch (error) {
      // Could not re-check admin status
    }

    if (isAdmin) {
      // Keep the original welcome message but update the keyboard
      const updatedWelcomeMessage = `🎉 **Thanks for adding me to the group chat!**\n\n` +
        `✅ **Admin permissions confirmed!**\n\n` +
        `You can use me to:\n` +
        `• 🏦 Pool your money together\n` +
        `• 🗳️ Vote for traders\n` +
        `• 📈 Share profits from group trading\n\n` +
        `Let's get started!`;

      // Update keyboard: change "I Made You Admin" to "✅ Admin Confirmed" and disable it
      const updatedInlineKeyboard = Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Admin Confirmed', 'admin_already_confirmed') // Disabled button
        ],
        [Markup.button.callback('🏦 Create Vault', 'create_vault')]
      ]);

      await ctx.editMessageText(updatedWelcomeMessage, {
        parse_mode: 'Markdown',
        reply_markup: updatedInlineKeyboard.reply_markup
      });
    } else {
      // Keep the original welcome message but update the keyboard with error state
      const updatedWelcomeMessage = `🎉 **Thanks for adding me to the group chat!**\n\n` +
        `⚠️ **Admin Required for Full Functionality**\n\n` +
        `❌ **Still Not Admin**\n\n` +
        `To use vault features safely, I need admin permissions:\n` +
        `• Read all trading commands reliably\n` +
        `• Send important vault notifications\n` +
        `• Moderate spam if needed\n\n` +
        `**Please make me an administrator first!**\n\n` +
        `Then use the buttons below:`;

      // Update keyboard: keep the same buttons but maybe change the text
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

bot.action('admin_already_confirmed', async (ctx) => {
  try {
    await ctx.answerCbQuery('✅ Admin permissions are already confirmed! Use the Create Vault button to get started.');
  } catch (error) {
    console.error('Admin already confirmed callback error:', error);
  }
});

bot.action('show_how_to_use', async (ctx) => {
  try {
    await ctx.answerCbQuery();

    const howToUseMessage = `📖 **How to Use Your Vault**\n\n` +
      `Details to be added here.`;

    await ctx.reply(howToUseMessage, { parse_mode: 'Markdown' });

  } catch (error) {
    console.error('Show how to use callback error:', error);
    await ctx.answerCbQuery('Error showing instructions');
  }
});

// Helper function to create vault from state machine data
async function createVaultFromState(ctx: any, telegramId: string) {
  const vaultData = TokenStateMachine.getVaultCreationData(telegramId);
  if (!vaultData?.name || !vaultData.groupChatId) {
    await ctx.telegram.sendMessage(vaultData?.groupChatId || telegramId, '❌ Session expired. Please start vault creation again.');
    TokenStateMachine.clearVaultCreationData(telegramId);
    return;
  }

  try {

    // Get group chat context to verify permissions and get members
    let groupChat;
    try {
      groupChat = await ctx.telegram.getChat(vaultData.groupChatId);
    } catch (error) {
      console.error('Error getting group chat:', error);
      // Try to reply in the group chat if possible
      try {
        await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ Unable to access the group chat. Please try again.');
      } catch (replyError) {
        console.error('Error sending error message to group:', replyError);
        await ctx.reply('❌ Unable to access the group chat. Please try again.');
      }
      TokenStateMachine.clearVaultCreationData(telegramId);
      return;
    }

    // Verify bot is still admin
    try {
      const botMemberInfo = await ctx.telegram.getChatMember(vaultData.groupChatId, ctx.botInfo.id);
      if (botMemberInfo.status !== 'administrator') {
        await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ I am no longer an administrator in the group. Please make me admin and try again.');
        TokenStateMachine.clearVaultCreationData(telegramId);
      return;
    }
    } catch (error) {
      console.error('Error checking admin status:', error);
      await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ Unable to verify admin permissions.');
      TokenStateMachine.clearVaultCreationData(telegramId);
      return;
    }

    // Get all group members (administrators - Telegram API limitation)
    let groupMembers: any[] = [];
    try {
      const admins = await ctx.telegram.getChatAdministrators(vaultData.groupChatId);
      groupMembers = admins.map((admin: any) => admin.user);
    } catch (error) {
      console.error('Error getting group members:', error);
      await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ Unable to get group member information.');
      TokenStateMachine.clearVaultCreationData(telegramId);
      return;
    }

    // Filter out bots and get telegram IDs
    const memberIds = groupMembers
      .filter(member => !member.is_bot)
      .map(member => member.id.toString());

    if (memberIds.length === 0) {
      await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ No valid members found in the group.');
      TokenStateMachine.clearVaultCreationData(telegramId);
      return;
    }

    // Call backend API to create vault
    const backendApi = new BackendAPI();
    const response = await backendApi.createVault({
      name: vaultData.name,
      description: vaultData.description,
      chatId: vaultData.groupChatId.toString(),
      groupChatUsers: memberIds
    });

    // Clear state machine data
    TokenStateMachine.clearVaultCreationData(telegramId);

    if (response && response.vault) {
      const vault = response.vault;
      const successMessage = `🎉 **Vault Created Successfully!**\n\n` +
        `🏦 **${vault.name}**\n` +
        `${vault.description ? `📝 ${vault.description}\n\n` : ''}` +
        `💰 **Initial Balance:** 0 SOL\n` +
        `📈 **Shares:** 0`;

      await ctx.telegram.sendMessage(vaultData.groupChatId, successMessage, {
        parse_mode: 'Markdown',
        reply_markup: Markup.inlineKeyboard([
          [Markup.button.callback('📖 Show How to Use', 'show_how_to_use')]
        ]).reply_markup
      });
    } else {
      await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ Failed to create vault. Please try again.');
    }

  } catch (error) {
    console.error('Create vault from state error:', error);
    TokenStateMachine.clearVaultCreationData(telegramId);
    await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ An error occurred while creating the vault.');
  }
}

bot.on(message("text"), async (ctx) => {
  const input = ctx.message.text.trim();
  const telegramId = ctx.from!.id.toString();

  // Skip commands - let command handlers process them
  if (input.startsWith('/')) {
    return;
  }

  // Check current state
  const currentState = TokenStateMachine.getContext(telegramId).state;

  // Handle vault name input
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_vault_name') {
    // Validate vault name
    const trimmedName = input.trim();
    if (trimmedName.length === 0) {
      await ctx.reply('❌ Vault name cannot be empty. Please try again:');
      return;
    }

    if (trimmedName.length > 50) {
      await ctx.reply('❌ Vault name is too long (max 50 characters). Please try again:');
      return;
    }

    // Store the name and move to description step
    TokenStateMachine.setVaultName(telegramId, trimmedName);

    await ctx.reply(`🏦 **Vault Name Set: "${trimmedName}"**\n\n` +
      `📝 **Step 2:** Reply with a description for your vault:`, {
        parse_mode: 'Markdown',
        reply_markup: Markup.forceReply().reply_markup
      });
      return;
    }

  // Handle vault description input
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_vault_description') {
    const vaultData = TokenStateMachine.getVaultCreationData(telegramId);
    if (!vaultData?.name || !vaultData.groupChatId) {
      await ctx.reply('❌ Session expired. Please start vault creation again.');
      TokenStateMachine.clearVaultCreationData(telegramId);
    return;
  }

    // Validate description
    const trimmedDescription = input.trim();
    if (trimmedDescription.length === 0) {
      await ctx.reply('❌ Vault description cannot be empty. Please try again:');
    return;
  }

    if (trimmedDescription.length > 200) {
      await ctx.reply('❌ Description is too long (max 200 characters). Please try again:');
      return;
    }

    // Set description and create vault
    TokenStateMachine.setVaultDescription(telegramId, trimmedDescription);

    await createVaultFromState(ctx, telegramId);
      return;
    }

  // Handle deposit amount input
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_deposit_amount') {
    const depositData = TokenStateMachine.getDepositData(telegramId);
    if (!depositData?.vaultId || !depositData.groupChatId) {
      await ctx.reply('❌ Session expired. Please start deposit again.');
      TokenStateMachine.clearDepositData(telegramId);
    return;
  }

    // Parse amount
    const amount = parseFloat(input);
    if (isNaN(amount) || amount <= 0) {
      await ctx.reply('❌ Invalid amount. Please enter a positive number (e.g., 1.5).');
      return;
    }

    try {
      // Call backend API to deposit using chatId
      const backendApi = new BackendAPI();
      const response = await backendApi.depositToVault({
        chatId: depositData.groupChatId.toString(),
        telegramId: telegramId.toString(),
        amount
      });

      if (response.success && response.signature) {
        const successMessage = `✅ **Deposit Successful!**\n\n` +
          `💰 **Amount:** ${amount} SOL\n` +
          `🏦 **New Shares:** ${response.newShares}\n` +
          `📊 **Total Vault Shares:** ${response.totalVaultShares}\n\n` +
          `🔗 **Transaction:** https://solscan.io/tx/${response.signature}`;

        await ctx.telegram.sendMessage(depositData.groupChatId, successMessage, {
        parse_mode: 'Markdown'
      });
    } else {
        await ctx.telegram.sendMessage(depositData.groupChatId, `❌ Deposit failed: ${response.error || 'Unknown error'}`);
      }

    } catch (error) {
      console.error('Deposit processing error:', error);
      await ctx.telegram.sendMessage(depositData.groupChatId, '❌ An error occurred while processing your deposit.');
    }

    TokenStateMachine.clearDepositData(telegramId);
      return;
    }

  // Handle withdrawal custom amount input
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_withdrawal_custom_amount') {
    const withdrawalData = TokenStateMachine.getWithdrawalData(telegramId);
    if (!withdrawalData?.chatId || !withdrawalData.totalShares || !withdrawalData.shareValue) {
      await ctx.reply('❌ Session expired. Please start withdrawal again.');
      TokenStateMachine.clearWithdrawalData(telegramId);
      return;
    }

    // Parse amount (remove commas and spaces for proper parsing)
    const cleanInput = input.replace(/[, ]/g, '');
    const amount = parseFloat(cleanInput);
    if (isNaN(amount) || amount <= 0) {
      await ctx.reply('❌ Invalid amount. Please enter a positive number of shares (e.g., 1000).');
      return;
    }

    const totalShares = parseFloat(withdrawalData.totalShares);
    if (amount > totalShares) {
      const formatNumber = (num: number) => num.toLocaleString('en-US');
      await ctx.reply(`❌ You cannot withdraw more shares than you own. You have ${formatNumber(totalShares)} shares.`);
      return;
    }

    // Process custom withdrawal
    try {
      const withdrawResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/withdraw`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chatId: withdrawalData.chatId,
          telegramId,
          sharesAmount: amount
        })
      });

      if (!withdrawResponse.ok) {
        const errorData = await withdrawResponse.json() as { error?: string };
        await ctx.reply(`❌ **Withdrawal Failed**\n\n${errorData.error || 'Unknown error occurred'}`, {
          parse_mode: 'Markdown'
      });
      return;
    }

      const withdrawData = await withdrawResponse.json() as { success: boolean; solReceived: string; newUserShares: string; signature: string };

      if (withdrawData.success) {
        const formatNumber = (num: number) => num.toLocaleString('en-US');
        await ctx.reply(`✅ **Custom Withdrawal Successful!**\n\n` +
          `💸 **Shares Withdrawn:** ${formatNumber(amount)}\n` +
          `💰 **SOL Received:** ${withdrawData.solReceived} SOL\n` +
          `📊 **Remaining Shares:** ${formatNumber(parseFloat(withdrawData.newUserShares))}\n\n` +
          `🔗 **Transaction:** https://solscan.io/tx/${withdrawData.signature}`, {
        parse_mode: 'Markdown'
      });
    } else {
        await ctx.reply('❌ **Withdrawal Failed**\n\nUnknown error occurred.', {
          parse_mode: 'Markdown'
        });
      }
    } catch (error) {
      console.error('Custom withdrawal error:', error);
      await ctx.reply('❌ **Withdrawal Failed**\n\nNetwork error occurred.', {
        parse_mode: 'Markdown'
      });
    }

    TokenStateMachine.clearWithdrawalData(telegramId);
    return;
  }

  // Handle swap custom amount input
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_custom_amount') {

    const amount = parseFloat(input);
    if (isNaN(amount) || amount <= 0) {
      await ctx.reply('❌ Invalid amount. Please enter a positive number (e.g., 1.5).');
      return;
    }

    // Get the token address from the stored state
    const context = TokenStateMachine.getContext(telegramId);
    const tokenAddress = context.pendingTokenAddress;
    if (!tokenAddress) {
      await ctx.reply('❌ Session expired. Please try again.');
      context.state = 'idle';
      context.pendingAction = undefined;
      context.pendingMessageId = undefined;
      context.pendingTokenAddress = undefined;
      return;
    }

    // Try to get token data from cache first, then API
    let tokenData = context.pendingMessageId ?
      TokenStateMachine.getTokenForMessage(telegramId, Number(context.pendingMessageId)) : null;

    // If token data not found in cache, try to fetch it from API
    if (!tokenData) {
      try {
        const apiResponse = await api.getTokenData(tokenAddress);
        if (apiResponse.status === 'success' && apiResponse.data) {
          tokenData = apiResponse.data;
        }
      } catch (error) {
        // Error fetching token data
      }
    }

    if (!tokenData) {
      await ctx.reply('❌ Token data not available. Please try again.');
      context.state = 'idle';
      context.pendingAction = undefined;
      context.pendingMessageId = undefined;
      context.pendingTokenAddress = undefined;
      return;
    }

    // Check if this is a group chat - use vault trading
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {

      // Use vault trading for group chats
      const result = await api.vaultSwap({
        chatId: ctx.chat.id.toString(),
        traderTgId: telegramId,
        inputMint: "So11111111111111111111111111111111111111112",
        outputMint: tokenAddress,
      amount: amount,
        slippageBps: 50,
    });

    if (result.success && result.signature) {
        await ctx.reply(`✅ **Vault Swap Successful!**\n\n💰 Amount: ${(amount / 1_000_000_000).toFixed(4)} SOL\n📈 Token: ${tokenData.token_symbol}\n🔗 Transaction: https://solscan.io/tx/${result.signature}\n\n${result.message || ''}`, {
        parse_mode: 'Markdown'
      });
    } else {
        await ctx.reply(`❌ **Vault Swap Failed:** ${result.error || 'Unknown error'}`);
      }

      context.state = 'idle';
      context.pendingAction = undefined;
      context.pendingMessageId = undefined;
      context.pendingTokenAddress = undefined;
    return;
  }

    // Check trader authorization in group chats (though we just disabled group chats above, keeping for future)
    const isAuthorized = await isAuthorizedTrader(ctx, api);
    if (!isAuthorized) {
      await ctx.reply('❌ Only approved traders can perform swaps in group chats');
      context.state = 'idle';
      context.pendingAction = undefined;
      context.pendingMessageId = undefined;
      context.pendingTokenAddress = undefined;
      context.pendingTokenAddress = undefined;
      return;
    }

    // Clear the awaiting state
    context.state = 'idle';
    context.pendingAction = undefined;
    context.pendingMessageId = undefined;

    // Execute swap in background (don't await to avoid blocking)
    (async () => {
      try {
      // Convert SOL to lamports (1 SOL = 1e9 lamports)
        const amountLamports = Math.floor(amount * 1_000_000_000);

      // Execute swap: SOL -> Token
    const result = await api.executeSwap({
          telegramId,
      inputMint: "So11111111111111111111111111111111111111112", // SOL
      outputMint: tokenData.token_address!,
          amount: amountLamports, // Already floored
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

    return;
  }

  // Handle DCA custom amount input
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_dca_amount_input') {
    const amount = parseFloat(input);
    if (isNaN(amount) || amount <= 0) {
      await ctx.reply('❌ Invalid amount. Please enter a positive number (e.g., 1.5).');
      return;
    }

    // Get DCA config
    const config = TokenStateMachine.getDCAConfig(telegramId);
    if (!config || !config.tokenData) {
      await ctx.reply('❌ DCA configuration not found. Please start over.');
      TokenStateMachine.clearDCAConfig(telegramId);
      return;
    }

    // Update config with custom amount
    config.amount = amount;

    // Check if this is a group chat - use vault DCA
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {

      // Create vault DCA order
      const result = await api.vaultCreateDCAOrder({
        chatId: ctx.chat.id.toString(),
        traderTgId: telegramId,
        inputMint: "So11111111111111111111111111111111111111112", // SOL
        outputMint: config.tokenData.token_address!, // Token
        amount: amount,
        transactionCount: config.transactionCount,
        interval: config.interval,
        slippage: config.slippage
      });

      if (result.success && result.order) {
        // Edit the original message to show success
        if (config.messageId) {
          try {
            await ctx.telegram.editMessageReplyMarkup(ctx.chat.id, undefined, config.messageId.toString(), {
              inline_keyboard: [
                [
                  Markup.button.callback('✅ Vault DCA Started!', `dca_started:${config.tokenData.token_address}`)
                ],
                [
                  Markup.button.callback('🔄 Refresh', `refresh:${config.tokenData.token_address}`)
                ]
              ]
            });
          } catch (editError) {
            // Could not edit original message
          }
        }

        await ctx.reply(`✅ **Vault DCA Order Created Successfully!**
💰 Total Amount: ${amount} SOL
🔢 Transactions: ${config.transactionCount}
⏰ Interval: ${config.interval}
📊 Slippage: ${config.slippage}%

📈 Token: ${config.tokenData.token_name} (${config.tokenData.token_symbol})
${result.message || ''}`, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.reply(`❌ **Vault DCA Order Failed:** ${result.error || 'Unknown error'}`);
      }

      // Clear DCA config
      TokenStateMachine.clearDCAConfig(telegramId);
    return;
  }

    // For private chats, check user balance
    const userResponse = await api.getUser(telegramId);
    if (!userResponse) {
      await ctx.reply('❌ User not found. Please restart the bot.');
      const context = TokenStateMachine.getContext(telegramId);
      context.limitOrderData = undefined;
      context.state = 'idle';
      return;
    }

    const balances = await api.getBalances(userResponse.user.publicKey);
    if (!balances) {
      await ctx.reply('❌ Failed to fetch balance. Please try again.');
      const context = TokenStateMachine.getContext(telegramId);
      context.limitOrderData = undefined;
      context.state = 'idle';
      return;
    }

    const solBalance = balances.solBalance;
    if (solBalance < amount) {
      await ctx.reply(`❌ **Insufficient SOL Balance**
💰 Required: ${amount} SOL
💰 Available: ${solBalance.toFixed(4)} SOL

Please fund your wallet with at least ${(amount - solBalance).toFixed(4)} more SOL to create this DCA order.`, {
        parse_mode: 'Markdown'
      });
      const context = TokenStateMachine.getContext(telegramId);
      context.limitOrderData = undefined;
      context.state = 'idle';
      return;
    }

    // Create DCA order via API
    const result = await api.createDCAOrder({
      telegramId,
      inputMint: "So11111111111111111111111111111111111111112", // SOL
      outputMint: config.tokenData.token_address!, // Token
      amount: amount,
      transactionCount: config.transactionCount,
      interval: config.interval,
      slippage: config.slippage
    });

    if (result.success && result.order) {
      await ctx.reply(`✅ **DCA Order Created Successfully!**
💰 Total Amount: ${amount} SOL
🔢 Transactions: ${config.transactionCount}
⏰ Interval: ${config.interval}
📊 Slippage: ${config.slippage}%

📈 Token: ${config.tokenData.token_name} (${config.tokenData.token_symbol})
${result.message || ''}`, {
        parse_mode: 'Markdown'
      });
    } else {
      await ctx.reply(`❌ **DCA Order Failed:** ${result.error || 'Unknown error'}`);
    }

    // Clear DCA config
    TokenStateMachine.clearDCAConfig(telegramId);
    return;
  }

  // Handle limit order target price input
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_limit_target_price') {
    const targetPrice = parseFloat(input);
    if (isNaN(targetPrice) || targetPrice <= 0) {
      await ctx.reply('❌ Invalid price. Please enter a positive number (e.g., 0.0005).');
      return;
    }

    const context = TokenStateMachine.getContext(telegramId);
    if (!context.limitOrderData) {
      await ctx.reply('❌ Session expired. Please start over.');
      context.limitOrderData = undefined;
      context.state = 'idle';
      return;
    }

    // Get current token price for validation
    const tokenDataResponse = await api.getTokenData(context.limitOrderData.tokenAddress!);
    if (tokenDataResponse.status !== 'success' || !tokenDataResponse.data) {
      await ctx.reply('❌ Could not fetch current token price. Please try again.');
      context.limitOrderData = undefined;
      context.state = 'idle';
    return;
  }

    const currentPrice = tokenDataResponse.data.price_usd || 0;

    // Store target price and current price, then move to amount input
    context.limitOrderData.targetPrice = targetPrice;
    context.limitOrderData.currentPrice = currentPrice;
    context.state = 'awaiting_limit_order_amount';

    const side = context.limitOrderData.side;
    const prompt = side === 'buy'
      ? 'Enter the amount of SOL you want to spend on this buy limit order:'
      : 'Enter the amount of tokens you want to sell in this limit order:';

    await ctx.reply(`📊 **${side === 'buy' ? 'Buy' : 'Sell'} Limit Order**
🎯 Target Price: $${targetPrice}

${prompt}`, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    return;
  }

  // Handle limit order amount input
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_limit_order_amount') {
    const amount = parseFloat(input);
    if (isNaN(amount) || amount <= 0) {
      await ctx.reply('❌ Invalid amount. Please enter a positive number.');
    return;
  }

    const context = TokenStateMachine.getContext(telegramId);
    if (!context.limitOrderData || !context.limitOrderData.targetPrice || !context.limitOrderData.tokenAddress) {
      await ctx.reply('❌ Session expired. Please start over.');
      const context = TokenStateMachine.getContext(telegramId);
      context.limitOrderData = undefined;
      context.state = 'idle';
      return;
    }

    const { side, targetPrice, tokenAddress } = context.limitOrderData;
    const currentPrice = context.limitOrderData.currentPrice || 0;

    // Basic validation: warn if target price is too far from current price
    if (currentPrice > 0) {
      const priceDiff = Math.abs(targetPrice - currentPrice) / currentPrice;
      if (priceDiff > 0.5) { // More than 50% difference
        const direction = targetPrice > currentPrice ? 'above' : 'below';
        await ctx.reply(`⚠️ **Warning:** Your target price ($${targetPrice}) is significantly ${direction} the current price ($${currentPrice.toFixed(6)}).

Are you sure you want to proceed? You can cancel and try again with a different price.`, {
          parse_mode: 'Markdown'
        });
        // Continue anyway - user can decide
      }
    }

    // Check if this is a group chat - use vault limit orders
    if (ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup') {

      // Create vault limit order
      const result = await api.vaultCreateLimitOrder({
        chatId: ctx.chat.id.toString(),
        traderTgId: telegramId,
        inputMint: side === 'buy' ? "So11111111111111111111111111111111111111112" : tokenAddress,
        outputMint: side === 'buy' ? tokenAddress : "So11111111111111111111111111111111111111112",
        targetPrice,
        amount,
        currentPrice: currentPrice,
        side
      });

      if (result.success && result.order) {
        await ctx.reply(`✅ **Vault Limit Order Created Successfully!**
${side === 'buy' ? '📈 BUY' : '📉 SELL'} ${amount} ${side === 'buy' ? 'SOL worth' : 'tokens'} at $${targetPrice}
📊 Current Price: $${currentPrice.toFixed(6)}
${result.message || ''}`, {
          parse_mode: 'Markdown'
        });
      } else {
        await ctx.reply(`❌ **Vault Limit Order Failed:** ${result.error || 'Unknown error'}`);
      }

      // Clear limit order data
      context.limitOrderData = undefined;
      context.state = 'idle';
    return;
  }

    // For private chats, get user balance for validation
    const userResponse = await api.getUser(telegramId);
    if (!userResponse) {
      await ctx.reply('❌ User not found. Please restart the bot.');
      const context = TokenStateMachine.getContext(telegramId);
      context.limitOrderData = undefined;
      context.state = 'idle';
      return;
    }

    // Create limit order via API
    const result = await api.createLimitOrder({
      telegramId,
      inputMint: side === 'buy' ? "So11111111111111111111111111111111111111112" : tokenAddress,
      outputMint: side === 'buy' ? tokenAddress : "So11111111111111111111111111111111111111112",
      targetPrice,
      amount,
      currentPrice: currentPrice,
      side
    });

    if (result.success && result.order) {
      await ctx.reply(`✅ **Limit Order Created Successfully!**
${side === 'buy' ? '📈 BUY' : '📉 SELL'} ${amount} ${side === 'buy' ? 'SOL worth' : 'tokens'} at $${targetPrice}
📊 Current Price: $${currentPrice.toFixed(6)}
${result.message || ''}`, {
        parse_mode: 'Markdown'
      });
      } else {
      await ctx.reply(`❌ **Limit Order Failed:** ${result.error || 'Unknown error'}`);
    }

    // Clear limit order data
    context.limitOrderData = undefined;
    context.state = 'idle';

    return;
  }

  // Handle DCA parameter inputs
  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_dca_interval') {
    // Validate interval format (e.g., "3m", "1h", "30m", "2d")
    const intervalRegex = /^(\d+)([mhd])$/i;
    const match = input.match(intervalRegex);

    if (!match || !match[1] || !match[2]) {
      await ctx.reply('❌ Invalid interval format. Please use format like "3m" (3 minutes), "1h" (1 hour), "2d" (2 days).');
    return;
  }

    const value = parseInt(match[1]);
    const unit = match[2].toLowerCase();

    // Basic validation
    if (value < 1) {
      await ctx.reply('❌ Interval must be at least 1 minute/hour/day.');
      return;
    }

    // Update DCA config
    const context = TokenStateMachine.getContext(telegramId);
    if (!context.dcaConfig || !context.dcaConfig.tokenData) {
      await ctx.reply('❌ DCA configuration not found. Please start over.');
      context.state = 'idle';
      return;
    }

    context.dcaConfig.interval = input;

    // Delete the prompt message
        if (context.pendingMessageId) {
      try {
          await ctx.telegram.deleteMessage(ctx.chat!.id, Number(context.pendingMessageId));
      } catch (error) {
        // Could not delete prompt message
        }
    }

    // Delete the user's reply message
    try {
        await ctx.telegram.deleteMessage(ctx.chat!.id, ctx.message!.message_id);
    } catch (error) {
      // Could not delete user reply message
    }

    // Update the original message with new menu
    try {
      if (context.dcaConfig.messageId) {
        await ctx.telegram.editMessageReplyMarkup(ctx.chat!.id, Number(context.dcaConfig.messageId), undefined, buildDCAMenu(context.dcaConfig.tokenData.token_address!, context.dcaConfig));
      } else {
        await ctx.reply('❌ Failed to update menu. Please refresh and try again.');
      }
    } catch (error) {
      await ctx.reply('❌ Failed to update menu. Please try again.');
    }

    // Clear pending message and reset state
    context.pendingMessageId = undefined;
    context.state = 'idle';
      return;
    }

  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_dca_transaction_count') {
    const count = parseInt(input);
    if (isNaN(count) || count < 1 || count > 1000) {
      await ctx.reply('❌ Invalid transaction count. Please enter a number between 1 and 1000.');
      return;
    }

    // Update DCA config
    const context = TokenStateMachine.getContext(telegramId);
    if (!context.dcaConfig || !context.dcaConfig.tokenData) {
      await ctx.reply('❌ DCA configuration not found. Please start over.');
      context.state = 'idle';
      return;
    }

    context.dcaConfig.transactionCount = count;

    // Delete the prompt message
    if (context.pendingMessageId) {
      try {
        await ctx.telegram.deleteMessage(ctx.chat!.id, Number(context.pendingMessageId));
      } catch (error) {
        // Could not delete prompt message
      }
    }

    // Delete the user's reply message
    try {
      await ctx.telegram.deleteMessage(ctx.chat!.id, ctx.message!.message_id);
    } catch (error) {
      // Could not delete user reply message
    }

    // Update the original message with new menu
    try {
      if (context.dcaConfig.messageId) {
        await ctx.telegram.editMessageReplyMarkup(ctx.chat!.id, Number(context.dcaConfig.messageId), undefined, buildDCAMenu(context.dcaConfig.tokenData.token_address!, context.dcaConfig));
      } else {
        await ctx.reply('❌ Failed to update menu. Please refresh and try again.');
      }
    } catch (error) {
      await ctx.reply('❌ Failed to update menu. Please try again.');
    }

    // Clear pending message and reset state
    context.pendingMessageId = undefined;
    context.state = 'idle';
      return;
    }

  if (TokenStateMachine.getContext(telegramId).state === 'awaiting_dca_slippage') {
    const slippage = parseFloat(input);
    if (isNaN(slippage) || slippage < 0.1 || slippage > 50) {
      await ctx.reply('❌ Invalid slippage. Please enter a percentage between 0.1 and 50.');
      return;
    }

    // Update DCA config
    const context = TokenStateMachine.getContext(telegramId);
    if (!context.dcaConfig || !context.dcaConfig.tokenData) {
      await ctx.reply('❌ DCA configuration not found. Please start over.');
      context.state = 'idle';
      return;
    }

    context.dcaConfig.slippage = slippage;

    // Delete the prompt message
    if (context.pendingMessageId) {
      try {
        await ctx.telegram.deleteMessage(ctx.chat!.id, Number(context.pendingMessageId));
      } catch (error) {
        // Could not delete prompt message
      }
    }

    // Delete the user's reply message
    try {
      await ctx.telegram.deleteMessage(ctx.chat!.id, ctx.message!.message_id);
    } catch (error) {
      // Could not delete user reply message
    }

    // Update the original message with new menu
    try {
      if (context.dcaConfig.messageId) {
        await ctx.telegram.editMessageReplyMarkup(ctx.chat!.id, Number(context.dcaConfig.messageId), undefined, buildDCAMenu(context.dcaConfig.tokenData.token_address!, context.dcaConfig));
      } else {
        await ctx.reply('❌ Failed to update menu. Please refresh and try again.');
      }
    } catch (error) {
      await ctx.reply('❌ Failed to update menu. Please try again.');
    }

    // Clear pending message and reset state
    context.pendingMessageId = undefined;
    context.state = 'idle';
        return;
      }

  // Check if user is in any awaiting state that expects token input
  if (TokenStateMachine.isAwaitingAmount(telegramId)) {
    // Clear any existing token data for this user
    const context = TokenStateMachine.getContext(telegramId);
    context.tokensByMessage.clear();

    try {
      const response = await api.getTokenData(input);

      if (response.status === 'success' && response.data) {
        // Send formatted token info
        const sentMessage = await ctx.reply(
          `🔍 **${response.data.token_name}** (${response.data.token_symbol})\n\n` +
          `💰 Price: $${response.data.price_usd?.toFixed(6) || 'N/A'}\n` +
          `📊 Market Cap: $${response.data.market_cap?.toLocaleString() || 'N/A'}\n` +
          `💧 Liquidity: $${response.data.liquidity_usd?.toLocaleString() || 'N/A'}\n` +
          `👥 Holders: ${response.data.holder_count?.toLocaleString() || 'N/A'}\n` +
          `📈 24h Change: ${response.data.price_change_24h ? `${response.data.price_change_24h.toFixed(2)}%` : 'N/A'}\n` +
          `🔒 Mint Auth Disabled: ${response.data.mint_authority_disabled ? '✅' : '❌'}\n` +
          `🛡️ Freeze Auth Disabled: ${response.data.freeze_authority_disabled ? '✅' : '❌'}\n` +
          `🏆 Risk Score: ${response.data.risk_score ? `${response.data.risk_score}/100` : 'N/A'}\n\n` +
          `${response.data.risks && response.data.risks.length > 0 ? `⚠️ **Risks:** ${response.data.risks.join(', ')}\n\n` : ''}` +
          `🛒 **Available Actions:**`,
          {
            parse_mode: 'Markdown',
            reply_markup: buildSwapMenu(response.data.token_address!),
            link_preview_options: { is_disabled: true }
          }
        );

        // Cache token data by message ID and set state to token_displayed
        TokenStateMachine.setTokenDisplayed(telegramId, response.data, sentMessage.message_id);
    } else {
        const nestedError = response.error || response.data?.error;
        ctx.reply(`❌ Error processing token: ${nestedError || 'Unknown error'}`);
      }
    } catch (error) {
      ctx.reply(`❌ Service temporarily unavailable. Please try again later.`);
    }
    return;
  }

  // Process as token request (when user is idle)
  try {
    const response = await api.getTokenData(input);

    if (response.status === 'success' && response.data) {
      // Send token card and capture message ID
      const formattedResponse = formatTokenResponse(response.data);
      const tokenAddr = response.data.token_address || input;
      const sentMessage = await ctx.reply(formattedResponse, {
        parse_mode: 'HTML',
        reply_markup: buildSwapMenu(tokenAddr!),
        link_preview_options: { is_disabled: true }
      });

      // Cache token data by message ID and set state to token_displayed
      TokenStateMachine.setTokenDisplayed(telegramId, response.data, sentMessage.message_id);
    } else {
      const nestedError = response.error || response.data?.error;
      ctx.reply(`❌ Error processing token: ${nestedError || 'Unknown error'}`);
    }
  } catch (error) {
    ctx.reply(`❌ Service temporarily unavailable. Please try again later.`);
  }
});

// Start state machine cleanup
TokenStateMachine.startCleanup();

bot.launch();

process.on('unhandledRejection', () => { /* ignore Bun redactToken error */ })
process.once('SIGINT', () => bot.stop('SIGINT'))
process.once('SIGTERM', () => bot.stop('SIGTERM'))
