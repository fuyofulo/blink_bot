// Authentication and authorization middleware
import { BackendAPI } from '../utils/api.js';

/**
 * Middleware to ensure command is used in private chat only
 */
export const privateChatOnly = async (ctx: any, next: () => Promise<void>) => {
  if (ctx.chat?.type !== 'private') {
    await ctx.reply('❌ This command can only be used in a private chat with me. Please message me directly.');
    return;
  }
  await next();
};

/**
 * Middleware to ensure user is authenticated (has wallet)
 */
export const requireAuth = async (ctx: any, next: () => Promise<void>) => {
  const telegramId = ctx.from!.id.toString();
  const api = new BackendAPI();

  const userResponse = await api.getUser(telegramId);
  if (!userResponse?.user?.publicKey) {
    await ctx.reply("❌ No wallet found. Please use /start to create one.");
    return;
  }

  await next();
};

/**
 * Check if user is authorized to trade in this chat
 */
export const isAuthorizedTrader = async (ctx: any, api: BackendAPI): Promise<boolean> => {
  const telegramId = ctx.from!.id.toString();
  const chatType = ctx.chat?.type;

  // In private chats, anyone can trade
  if (chatType === 'private') {
    return true;
  }

  // In group chats, only approved traders can trade
  if (chatType === 'group' || chatType === 'supergroup') {
    const chatId = ctx.chat!.id.toString();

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

/**
 * Middleware to ensure user is authorized to trade in group chats
 */
export const requireTraderAuth = async (ctx: any, next: () => Promise<void>) => {
  const api = new BackendAPI();
  const authorized = await isAuthorizedTrader(ctx, api);

  if (!authorized) {
    await ctx.reply('❌ Only approved traders can perform this action in group chats');
    return;
  }

  await next();
};
