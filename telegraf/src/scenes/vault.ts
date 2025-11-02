// @ts-nocheck - Disable TypeScript checking due to complex Telegraf Scenes and session middleware conflicts
// The scenes work correctly at runtime but TypeScript cannot reconcile the scene/session type systems

// Vault management scenes
import { Scenes } from 'telegraf';
import { Markup } from 'telegraf';
import type { AuthSession, VaultCreationSession, DepositSession, WithdrawalSession, TradingSession, VotingSession } from '../types/index.js';
import { BackendAPI } from '../utils/api.js';
import { createVaultFromSession } from '../utils/menus.js';

// Scene context with session
// @ts-ignore - Using any type due to Telegraf Scenes and custom session middleware conflicts
// The scenes work correctly at runtime but TypeScript cannot reconcile the session types
type SceneCtx = any;

// Vault creation wizard
export const vaultCreationWizard = new Scenes.WizardScene(
  'vault-creation-wizard',
  // Step 1: Enter vault name
  async (ctx) => {
    // Check if this is a group chat
    if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
      await ctx.reply('❌ Vault creation is only available in group chats.');
      return (ctx as SceneCtx).scene.leave();
    }

    // Check if bot is admin
    try {
      const botMemberInfo = await ctx.getChatMember(ctx.botInfo.id);
      if (botMemberInfo.status !== 'administrator') {
        await ctx.reply('❌ I need to be an administrator to create vaults in this group.');
        return (ctx as SceneCtx).scene.leave();
      }
    } catch (error) {
      console.error('Error checking admin status:', error);
      await ctx.reply('❌ Unable to verify admin permissions.');
      return (ctx as SceneCtx).scene.leave();
    }

    const telegramId = ctx.from!.id.toString();
    const groupChatId = ctx.chat.id;

    // Initialize session
    ctx.session.vaultCreation = {
      groupChatId: groupChatId.toString()
    };

    await ctx.reply(`🏦 **Let's create a vault for this group!**\n\n` +
      `📝 **Step 1:** Reply with a name for your vault:`, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    return (ctx as any).wizard.next();
  },

  // Step 2: Enter vault description
  async (ctx) => {
    if (!ctx.message || !('text' in ctx.message)) {
      return;
    }

    const input = ctx.message.text.trim();
    if (input.length === 0) {
      await ctx.reply('❌ Vault name cannot be empty. Please try again:');
      return;
    }

    if (input.length > 50) {
      await ctx.reply('❌ Vault name is too long (max 50 characters). Please try again:');
      return;
    }

    // Store the name
    ctx.session.vaultCreation!.name = input;

    await ctx.reply(`🏦 **Vault Name Set: "${input}"**\n\n` +
      `📝 **Step 2:** Reply with a description for your vault:`, {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    return (ctx as any).wizard.next();
  },

  // Step 3: Create vault
  async (ctx) => {
    if (!ctx.message || !('text' in ctx.message)) {
      return;
    }

    const input = ctx.message.text.trim();
    if (input.length === 0) {
      await ctx.reply('❌ Vault description cannot be empty. Please try again:');
      return;
    }

    if (input.length > 200) {
      await ctx.reply('❌ Description is too long (max 200 characters). Please try again:');
      return;
    }

    // Store the description and create vault
    ctx.session.vaultCreation!.description = input;

    await createVaultFromSession(ctx, ctx.from!.id.toString());
    return (ctx as SceneCtx).scene.leave();
  }
);

// Vault management scene
export const vaultScene = new Scenes.BaseScene('vault');

// @ts-ignore - Scene context session/scene access works at runtime
vaultScene.enter(async (ctx) => {
  const telegramId = ctx.from!.id.toString();

  // Check if this is a group chat (vaults only exist in groups)
  if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
    await ctx.reply('❌ Vault commands are only available in group chats where vaults exist.');
    return (ctx as SceneCtx).scene.leave();
  }

  const chatId = ctx.chat.id.toString();

  try {
    // Fetch vault information to get the wallet address
    const vaultResponse = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/vault/portfolio/${chatId}`);

    let vaultAddress = 'Loading...';
    let vaultName = ctx.chat.title || 'Unknown Vault';

    if (vaultResponse.ok) {
      const vaultData = await vaultResponse.json() as {
        success: boolean;
        portfolio?: {
          vaultStats?: {
            walletAddress?: string;
          };
        };
      };
      if (vaultData.success && vaultData.portfolio?.vaultStats?.walletAddress) {
        vaultAddress = vaultData.portfolio.vaultStats.walletAddress;
      }
    }

    await ctx.reply(`🏦 **${vaultName} Vault Management**

💰 **Vault Address:** \`${vaultAddress}\`

Choose what you want to view:`, {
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

  } catch (error) {
    console.error('Error fetching vault info:', error);
    // Fallback to basic message without vault address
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
  }

  return (ctx as SceneCtx).scene.leave();
});

// Deposit scene
export const depositScene = new Scenes.BaseScene('deposit');

// @ts-ignore - Scene context session/scene access works at runtime
depositScene.enter(async (ctx) => {
  try {
    if (!ctx.chat || ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup') {
      await ctx.reply('❌ Deposits are only available in group chats.');
      return (ctx as SceneCtx).scene.leave();
    }

    const telegramId = ctx.from!.id.toString();
    const groupChatId = ctx.chat.id;

    // Check if user has a wallet set up
    const api = new BackendAPI();
    const userResponse = await api.getUser(telegramId);

    if (!userResponse?.user?.publicKey) {
      await ctx.reply('❌ You need to set up a wallet first. Use `/start` in a private chat with the bot to create your wallet.');
      return (ctx as SceneCtx).scene.leave();
    }

    await ctx.reply('🏦 **Deposit to Vault**\n\n' +
      'Please reply with the amount of SOL you want to deposit (e.g., 1.5):', {
      parse_mode: 'Markdown',
      reply_markup: Markup.forceReply().reply_markup
    });

    // Set session data
    ctx.session.deposit = {
      vaultId: 'placeholder-vault-id', // TODO: Implement vault selection logic
      groupChatId: groupChatId.toString()
    };

  } catch (error) {
    console.error('Deposit scene error:', error);
    await ctx.reply('❌ An error occurred while starting the deposit process.');
    return (ctx as SceneCtx).scene.leave();
  }
});

// Handle deposit amount input
// @ts-ignore - Scene context session/scene access works at runtime
depositScene.on('text', async (ctx) => {
  const depositData = ctx.session.deposit;
  if (!depositData?.vaultId || !depositData.groupChatId) {
    await ctx.reply('❌ Session expired. Please start deposit again.');
    ctx.session.deposit = undefined;
    return ctx.scene.leave();
  }

  const amount = parseFloat(ctx.message.text);
  if (isNaN(amount) || amount <= 0) {
    await ctx.reply('❌ Invalid amount. Please enter a positive number (e.g., 1.5).');
    return;
  }

  try {
    // Call backend API to deposit
    const api = new BackendAPI();
    const response = await api.depositToVault({
      chatId: depositData.groupChatId,
      telegramId: ctx.from!.id.toString(),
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

  ctx.session.deposit = undefined;
  return ctx.scene.leave();
});

// Withdrawal scene
export const withdrawalScene = new Scenes.BaseScene('withdrawal');

// @ts-ignore - Scene context session/scene access works at runtime
withdrawalScene.enter(async (ctx) => {
  const telegramId = ctx.from!.id.toString();

  // Check if this is a group chat (vaults only exist in groups)
  if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
    await ctx.reply('❌ Withdrawal commands are only available in group chats where vaults exist.');
    return (ctx as SceneCtx).scene.leave();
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
        return (ctx as SceneCtx).scene.leave();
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
        `• Share Value: ${shares.value} SOL\n` +
        `• Ownership: ${shares.percentage}%\n` +
        `• Your SOL Deposited: ${(parseInt(shares.userSolDeposited) / 1_000_000_000).toFixed(8)} SOL\n\n` +
        `Choose withdrawal amount:`;

      const { buildWithdrawalMenu } = await import('../utils/menus.js');
      await ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: buildWithdrawalMenu(chatId)
      });

        // Store withdrawal session data
        ctx.session.withdrawal = {
        chatId,
        totalShares: shares.owned,
        shareValue: shares.value,
        sharePrice: shares.sharePrice || (parseFloat(shares.value) / parseFloat(shares.owned)).toString()
      };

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

  return (ctx as SceneCtx).scene.leave();
});
