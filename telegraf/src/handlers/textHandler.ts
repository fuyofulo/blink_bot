// Text message handler for token input and DCA configuration
import type { BotContext } from '../types/index.js';

/**
 * Set up the text message handler for the bot
 * Handles token input and DCA configuration responses
 * @param bot - The Telegraf bot instance
 */
export function setupTextHandler(bot: any) {
  bot.on('text', async (ctx: BotContext, next: any) => {
    const text = (ctx.message as any).text;

    // Skip commands
    if (text.startsWith('/')) {
      return next();
    }

    // Check if user is in custom withdrawal mode
    const session = ctx.session;
    if (session.withdrawal?.customMode) {
      const amount = parseFloat(text.trim());

      if (isNaN(amount) || amount <= 0) {
        await ctx.reply('❌ Invalid amount. Please enter a positive number (e.g., 1.5).');
        return;
      }

      try {
        const withdrawalData = session.withdrawal;
        const chatId = withdrawalData.chatId;
        const telegramId = ctx.from!.id.toString();

        // Calculate SOL amount based on shares
        const totalShares = parseFloat(withdrawalData.totalShares);
        const sharePrice = parseFloat(withdrawalData.sharePrice || withdrawalData.shareValue);

        // For custom withdrawal, user specifies SOL amount
        // We need to calculate how many shares this represents
        const sharesToWithdraw = Math.floor(amount / sharePrice);

        if (sharesToWithdraw <= 0) {
          await ctx.reply('❌ **Invalid withdrawal amount**\n\nCalculated shares amount is too small.', {
            parse_mode: 'Markdown'
          });
          return;
        }

        if (sharesToWithdraw > totalShares) {
          const maxSol = totalShares * sharePrice;
          await ctx.reply(`❌ **Insufficient Shares**\n\nYou requested ${amount} SOL but only have ${maxSol.toFixed(8)} SOL worth of shares.`, {
            parse_mode: 'Markdown'
          });
          return;
        }

        // Process custom withdrawal - send sharesAmount as required by backend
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
          throw new Error(errorData.error || 'Custom withdrawal failed');
        }

        const withdrawData = await response.json() as { success: boolean; solReceived: string; newUserShares: string; signature: string; error?: string };

        if (withdrawData.success) {
          const formatNumber = (num: string) => parseFloat(num).toLocaleString('en-US');
          const successMessage = `✅ **Custom Withdrawal Successful!**\n\n` +
            `💸 **Shares Withdrawn:** ${formatNumber(sharesToWithdraw.toString())}\n` +
            `💰 **SOL Received:** ${withdrawData.solReceived} SOL\n` +
            `📊 **Remaining Shares:** ${formatNumber(withdrawData.newUserShares)}\n\n` +
            `🔗 **Transaction:** https://solscan.io/tx/${withdrawData.signature}`;

          await ctx.telegram.sendMessage(chatId, successMessage, {
            parse_mode: 'Markdown'
          });
        } else {
          await ctx.telegram.sendMessage(chatId, `❌ Custom withdrawal failed: ${withdrawData.error || 'Unknown error'}`);
        }

      } catch (error: any) {
        console.error('Custom withdrawal error:', error);
        await ctx.telegram.sendMessage(session.withdrawal.chatId, `❌ **Error**\n\n${error.message || 'Failed to process custom withdrawal'}.`, {
          parse_mode: 'Markdown'
        });
      }

      ctx.session.withdrawal = undefined;
      return;
    }

    // Check if user is in DCA configuration mode
    if (session.trading?.awaitingDCAConfig) {
      const configType = session.trading.awaitingDCAConfig;
      const input = text.trim();

      try {
        let isValid = false;
        let newValue: string | number = input;

        // Validate input based on config type
        switch (configType) {
          case 'interval':
            const intervalRegex = /^(\d+)([mhd])$/i;
            const match = input.match(intervalRegex);
            if (match && match[1] && match[2]) {
              const value = parseInt(match[1]);
              if (value >= 1) {
                isValid = true;
                newValue = input;
              }
            }
            if (!isValid) {
              await ctx.reply('❌ Invalid interval format. Please use format like "3m" (3 minutes), "1h" (1 hour), "2d" (2 days).');
              return;
            }
            break;

          case 'txns':
            const count = parseInt(input);
            if (!isNaN(count) && count >= 1 && count <= 1000) {
              isValid = true;
              newValue = count;
            }
            if (!isValid) {
              await ctx.reply('❌ Invalid transaction count. Please enter a number between 1 and 1000.');
              return;
            }
            break;

          case 'slippage':
            const slippage = parseFloat(input);
            if (!isNaN(slippage) && slippage >= 0.1 && slippage <= 50) {
              isValid = true;
              newValue = slippage;
            }
            if (!isValid) {
              await ctx.reply('❌ Invalid slippage. Please enter a percentage between 0.1 and 50.');
              return;
            }
            break;

          case 'amount':
            // Handle custom DCA amount input
            const amount = parseFloat(input);
            if (!isNaN(amount) && amount >= 0.1 && amount <= 1000) {
              // Check user balance
              const { BackendAPI } = await import('../utils/api.js');
              const api = new BackendAPI();
              const telegramId = ctx.from!.id.toString();

              const userResponse = await api.getUser(telegramId);
              if (!userResponse) {
                await ctx.reply('❌ User not found. Please restart the bot.');
                // Clear DCA state on error
                session.trading.awaitingDCAConfig = undefined;
                session.trading.promptMessageId = undefined;
                return;
              }

              const balances = await api.getBalances(userResponse.user.publicKey);
              if (!balances) {
                await ctx.reply('❌ Failed to fetch balance. Please try again.');
                // Clear DCA state on error
                session.trading.awaitingDCAConfig = undefined;
                session.trading.promptMessageId = undefined;
                return;
              }

              const solBalance = balances.solBalance;

              if (solBalance < amount) {
                await ctx.reply(`❌ **Insufficient SOL Balance**
💰 Required: ${amount} SOL
💰 Available: ${solBalance.toFixed(8)} SOL

Please fund your wallet with at least ${(amount - solBalance).toFixed(8)} more SOL to create this DCA order.`);

                // Clear DCA state so user can exit this mode
                session.trading.awaitingDCAConfig = undefined;
                session.trading.promptMessageId = undefined;
                return;
              }

              // Create DCA order
              const result = await api.createDCAOrder({
                telegramId,
                inputMint: "So11111111111111111111111111111111111111112", // SOL
                outputMint: session.trading.tokenData!.token_address!,
                amount: amount,
                transactionCount: session.trading.transactionCount || 10,
                interval: session.trading.interval || '10m',
                slippage: session.trading.slippage || 10
              });

              if (result.success && result.order) {
                // Delete messages and update menu
                try {
                  if (session.trading.promptMessageId && session.trading.promptMessageId !== session.trading.messageId) {
                    await ctx.telegram.deleteMessage(ctx.chat!.id, session.trading.promptMessageId);
                  }
                  if (ctx.message!.message_id !== session.trading.messageId) {
                    await ctx.telegram.deleteMessage(ctx.chat!.id, ctx.message!.message_id);
                  }
                } catch (error) {
                  console.error('Error deleting DCA messages:', error);
                }

                // Update the original DCA menu message
                if (session.trading.messageId) {
                  try {
                    const { buildDCAMenu } = await import('../utils/menus.js');
                    const updatedMenu = buildDCAMenu(session.trading.tokenAddress!, {
                      interval: session.trading.interval || '10m',
                      transactionCount: session.trading.transactionCount || 10,
                      slippage: session.trading.slippage || 10,
                      amount: session.trading.amount || 5.0,
                      tokenData: session.trading.tokenData
                    });
                    await ctx.telegram.editMessageReplyMarkup(ctx.chat!.id, Number(session.trading.messageId), undefined, updatedMenu);
                  } catch (error) {
                    console.error('Error updating DCA menu:', error);
                  }
                }

                await ctx.reply(`✅ **DCA Order Created Successfully!**
💰 Total Amount: ${amount} SOL
🔢 Transactions: ${session.trading.transactionCount}
⏰ Interval: ${session.trading.interval}
📊 Slippage: ${session.trading.slippage}%

📈 Token: ${session.trading.tokenData!.token_name} (${session.trading.tokenData!.token_symbol})
${result.message || ''}`, {
                  parse_mode: 'Markdown'
                });
              } else {
                await ctx.reply(`❌ **DCA Order Failed:** ${result.error || 'Unknown error'}`);
                // Clear DCA state on failure
                session.trading.awaitingDCAConfig = undefined;
                session.trading.promptMessageId = undefined;
              }
            } else {
              await ctx.reply('❌ Invalid amount. Please enter a number between 0.1 and 1000.');
              // Clear DCA state on invalid input
              session.trading.awaitingDCAConfig = undefined;
              session.trading.promptMessageId = undefined;
              return;
            }
            break;
        }

        // Update session with new value (for interval, txns, slippage)
        if (configType === 'interval') {
          session.trading.interval = newValue as string;
        } else if (configType === 'txns') {
          session.trading.transactionCount = newValue as number;
        } else if (configType === 'slippage') {
          session.trading.slippage = newValue as number;
        }

        // Delete the prompt message and user reply
        try {
          console.log('DCA config - BEFORE deleting messages:', {
            promptMessageId: session.trading.promptMessageId,
            userMessageId: ctx.message!.message_id,
            originalMessageId: session.trading.messageId,
            areTheyEqual: ctx.message!.message_id === session.trading.messageId
          });

          // Only delete if it's not the original DCA message
          if (session.trading.promptMessageId && session.trading.promptMessageId !== session.trading.messageId) {
            console.log('Deleting prompt message:', session.trading.promptMessageId);
            await ctx.telegram.deleteMessage(ctx.chat!.id, session.trading.promptMessageId);
          }
          if (ctx.message!.message_id !== session.trading.messageId) {
            console.log('Deleting user reply message:', ctx.message!.message_id);
            await ctx.telegram.deleteMessage(ctx.chat!.id, ctx.message!.message_id);
          } else {
            console.error('WARNING: User message ID equals original message ID! Not deleting.');
          }
        } catch (error) {
          console.error('Error deleting DCA messages:', error);
        }

        // Update the original DCA menu message
        if (session.trading.messageId) {
          try {
            const { buildDCAMenu } = await import('../utils/menus.js');
            const updatedMenu = buildDCAMenu(session.trading.tokenAddress!, {
              interval: session.trading.interval || '10m',
              transactionCount: session.trading.transactionCount || 10,
              slippage: session.trading.slippage || 10,
              amount: session.trading.amount || 5.0,
              tokenData: session.trading.tokenData
            });
            console.log('Updating DCA menu for message:', session.trading.messageId, 'with config:', {
              interval: session.trading.interval,
              transactionCount: session.trading.transactionCount,
              slippage: session.trading.slippage
            });
            console.log('Updated menu object:', updatedMenu);
            if (updatedMenu && updatedMenu.inline_keyboard) {
              await ctx.telegram.editMessageReplyMarkup(ctx.chat!.id, Number(session.trading.messageId), undefined, updatedMenu);
              console.log('DCA menu updated successfully');
            } else {
              console.error('ERROR: updatedMenu is invalid!', updatedMenu);
            }
          } catch (error) {
            console.error('Error updating DCA menu:', error);
          }
        }

        // Clear the awaiting state
        session.trading.awaitingDCAConfig = undefined;
        session.trading.promptMessageId = undefined;

      } catch (error) {
        console.error('DCA config error:', error);
        await ctx.reply('❌ Error processing DCA configuration. Please try again.');
      }

      return; // Don't continue to token lookup
    }

    // Handle token input (when not in a specific scene)
    // Only process automatic token lookup in private chats
    // In group chats, users must use /token command
    if (ctx.chat!.type === 'private') {
      const input = text.trim();

      try {
        const { BackendAPI } = await import('../utils/api.js');
        const { formatTokenResponse } = await import('../utils/tokenDisplay.js');
        const { buildSwapMenu } = await import('../utils/menus.js');

        const api = new BackendAPI();
        const response = await api.getTokenData(input);

        if (response.status === 'success' && response.data) {
          // Send formatted token info
          const formattedResponse = formatTokenResponse(response.data);
          const tokenAddr = response.data.token_address || input;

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
    }
    // In group chats, ignore regular messages for token processing
    // Users must use /token command instead
  });
}
