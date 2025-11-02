// Menu utilities for generating inline keyboards
import { Markup } from 'telegraf';
import type { TokenDataResponse } from '../types/index.js';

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

export function buildDCAMenu(token: string, config: {
  interval: string;
  transactionCount: number;
  slippage: number;
  amount: number;
  tokenData?: any
}) {
  const { interval, transactionCount, slippage, amount } = config;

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

// Vault management menus
export function buildVaultMenu(chatId: string, telegramId: string) {
  return Markup.inlineKeyboard([
    [{ text: '👥 See Traders', callback_data: `vault:traders:${chatId}` }],
    [{ text: '➕ Vote to Add Trader', callback_data: `vault:add_trader:${chatId}` }],
    [{ text: '➖ Vote to Remove Trader', callback_data: `vault:remove_trader:${chatId}` }],
    [{ text: '📊 See Shares', callback_data: `vault:shares:${chatId}:${telegramId}` }],
    [{ text: '💼 See Portfolio', callback_data: `vault:portfolio:${chatId}` }]
  ]).reply_markup;
}

export function buildWithdrawalMenu(chatId: string) {
  return Markup.inlineKeyboard([
    [
      { text: '25%', callback_data: `withdraw:percentage:25:${chatId}` },
      { text: '50%', callback_data: `withdraw:percentage:50:${chatId}` }
    ],
    [
      { text: '100%', callback_data: `withdraw:percentage:100:${chatId}` },
      { text: 'Custom Amount', callback_data: `withdraw:custom:${chatId}` }
    ],
    [{ text: '❌ Cancel my withdraw request', callback_data: 'withdraw:cancel' }]
  ]).reply_markup;
}

export function buildOrderManagementMenu() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🎯 View Limit Orders', 'view_limit_orders')],
    [Markup.button.callback('📊 View DCA Orders', 'view_dca_orders')]
  ]).reply_markup;
}

export function buildWelcomeMenu(isAdmin: boolean) {
  if (isAdmin) {
    return Markup.inlineKeyboard([
      [Markup.button.callback('🏦 Create Vault', 'create_vault')]
    ]).reply_markup;
  } else {
    return Markup.inlineKeyboard([
      [Markup.button.callback('✅ I Made You Admin', 'check_admin')]
    ]).reply_markup;
  }
}

export function buildAdminConfirmedMenu() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('✅ Admin Confirmed', 'admin_already_confirmed')
    ],
    [Markup.button.callback('🏦 Create Vault', 'create_vault')]
  ]).reply_markup;
}

export function buildConfirmSellLimitMenu() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('✅ Create Order', 'confirm_sell_limit')],
    [Markup.button.callback('❌ Cancel', 'cancel_limit')]
  ]).reply_markup;
}

// Helper function to create vault from state machine data
export async function createVaultFromSession(ctx: any, telegramId: string) {
  const vaultData = ctx.session.vaultCreation;
  if (!vaultData?.name || !vaultData.groupChatId) {
    await ctx.telegram.sendMessage(vaultData?.groupChatId || telegramId, '❌ Session expired. Please start vault creation again.');
    ctx.session.vaultCreation = undefined;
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
      ctx.session.vaultCreation = undefined;
      return;
    }

    // Verify bot is still admin
    try {
      const botMemberInfo = await ctx.telegram.getChatMember(vaultData.groupChatId, ctx.botInfo.id);
      if (botMemberInfo.status !== 'administrator') {
        await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ I am no longer an administrator in the group. Please make me admin and try again.');
        ctx.session.vaultCreation = undefined;
        return;
      }
    } catch (error) {
      console.error('Error checking admin status:', error);
      await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ Unable to verify admin permissions.');
      ctx.session.vaultCreation = undefined;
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
      ctx.session.vaultCreation = undefined;
      return;
    }

    // Filter out bots and get telegram IDs
    const memberIds = groupMembers
      .filter(member => !member.is_bot)
      .map(member => member.id.toString());

    if (memberIds.length === 0) {
      await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ No valid members found in the group.');
      ctx.session.vaultCreation = undefined;
      return;
    }

    // Call backend API to create vault
    const { BackendAPI } = await import('../utils/api.js');
    const backendApi = new BackendAPI();
    const response = await backendApi.createVault({
      name: vaultData.name,
      description: vaultData.description,
      chatId: vaultData.groupChatId.toString(),
      groupChatUsers: memberIds
    });

    // Clear session data
    ctx.session.vaultCreation = undefined;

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
    console.error('Create vault from session error:', error);
    ctx.session.vaultCreation = undefined;
    await ctx.telegram.sendMessage(vaultData.groupChatId, '❌ An error occurred while creating the vault.');
  }
}
