// Command handlers for the Telegram bot
import { requireAuth } from '../middleware/auth.js';

/**
 * Set up all command handlers for the bot
 * @param bot - The Telegraf bot instance
 */
export function setupCommands(bot: any) {
  // Start command - initiates authentication
  bot.start(async (ctx: any) => {
    console.log('someone sent start');
    await ctx.scene.enter('auth');
  });

  // Balance command - shows user balances
  bot.command('balance', requireAuth, async (ctx: any) => {
    await ctx.scene.enter('balance');
  });

  // Vault command - vault management
  bot.command('vault', async (ctx: any) => {
    await ctx.scene.enter('vault');
  });

  // Withdraw command - withdrawal scene
  bot.command('withdraw', async (ctx: any) => {
    await ctx.scene.enter('withdrawal');
  });

  // Orders command - view orders
  bot.command('orders', requireAuth, async (ctx: any) => {
    await ctx.scene.enter('orders');
  });

  // Deposit command - deposit scene
  bot.command('deposit', async (ctx: any) => {
    await ctx.scene.enter('deposit');
  });

  // Traders command - shows vault traders (same as vault:traders button)
  bot.command('traders', async (ctx: any) => {
    const telegramId = ctx.from!.id.toString();

    // Check if this is a group chat (vaults only exist in groups)
    if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
      await ctx.reply('❌ Vault commands are only available in group chats where vaults exist.');
      return;
    }

    const chatId = ctx.chat.id.toString();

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

  // Shares command - shows vault shareholders (same as vault:shares button)
  bot.command('shares', async (ctx: any) => {
    const telegramId = ctx.from!.id.toString();

    // Check if this is a group chat (vaults only exist in groups)
    if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
      await ctx.reply('❌ Vault commands are only available in group chats where vaults exist.');
      return;
    }

    const chatId = ctx.chat.id.toString();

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

  // Portfolio command - shows vault portfolio (same as vault:portfolio button)
  bot.command('portfolio', async (ctx: any) => {
    const telegramId = ctx.from!.id.toString();

    // Check if this is a group chat (vaults only exist in groups)
    if (!ctx.chat || (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup')) {
      await ctx.reply('❌ Vault commands are only available in group chats where vaults exist.');
      return;
    }

    const chatId = ctx.chat.id.toString();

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

  // Token command - get token information (works in both private and group chats)
  bot.command('token', async (ctx: any) => {
    const args = ctx.message!.text.split(' ').slice(1).join(' ').trim();

    if (!args) {
      await ctx.reply('❌ **Usage:** `/token {token_address}` or `/token {url}`\n\nExample:\n`/token So11111111111111111111111111111111111111112`\n`/token https://dexscreener.com/solana/ABC123...`', {
        parse_mode: 'Markdown'
      });
      return;
    }

    try {
      const { BackendAPI } = await import('../utils/api.js');
      const { formatTokenResponse } = await import('../utils/tokenDisplay.js');
      const { buildSwapMenu } = await import('../utils/menus.js');

      const api = new BackendAPI();
      const response = await api.getTokenData(args);

      if (response.status === 'success' && response.data) {
        // Send formatted token info
        const formattedResponse = formatTokenResponse(response.data);
        const tokenAddr = response.data.token_address || args;

        const sentMessage = await ctx.reply(formattedResponse, {
          parse_mode: 'HTML',
          reply_markup: buildSwapMenu(tokenAddr),
          link_preview_options: { is_disabled: true }
        });

        // Store token data in session for later use
        ctx.session.trading = {
          tokenAddress: tokenAddr,
          tokenData: response.data,
          action: 'swap'
        };
      } else {
        await ctx.reply('❌ Token not found. Please check the address/symbol and try again.');
      }
    } catch (error) {
      console.error('Token lookup error:', error);
      await ctx.reply('❌ Error fetching token data. Please try again.');
    }
  });
}
