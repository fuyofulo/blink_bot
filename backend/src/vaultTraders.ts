import { Request, Response } from 'express';
import { getPrismaClient } from './database.js';

export async function getVaultTraders(req: Request, res: Response) {
  try {
    const { chatId } = req.params;

    if (!chatId) {
      return res.status(400).json({ error: 'chatId is required' });
    }

    console.log(`👥 Fetching traders for vault in chat: ${chatId}`);

    // Get the vault by chatId
    const client = getPrismaClient();
    const vault = await client.vault.findUnique({
      where: { chatId }
    });

    if (!vault) {
      return res.status(404).json({ error: 'Vault not found for this chat' });
    }

    // Parse the trader telegram IDs
    let traderIds: string[] = [];
    try {
      traderIds = JSON.parse(vault.traderTelegramIds || '[]');
    } catch (error) {
      console.error('Error parsing trader IDs:', error);
      traderIds = [];
    }

    if (traderIds.length === 0) {
      return res.json({
        success: true,
        traders: []
      });
    }

    // Fetch user details for each trader
    const traders = [];
    for (const traderId of traderIds) {
      try {
        const user = await client.user.findUnique({
          where: { telegramId: traderId }
        });

        if (user) {
          traders.push({
            telegramId: traderId,
            username: user.telegramUsername || 'Unknown',
            name: user.telegramUsername || `User ${traderId.slice(-4)}` // Show last 4 digits if no username
          });
        } else {
          // User not found in database
          traders.push({
            telegramId: traderId,
            username: 'Unknown',
            name: `User ${traderId.slice(-4)}`
          });
        }
      } catch (error) {
        console.error(`Error fetching user ${traderId}:`, error);
        traders.push({
          telegramId: traderId,
          username: 'Error',
          name: `User ${traderId.slice(-4)}`
        });
      }
    }

    res.json({
      success: true,
      traders: traders
    });

  } catch (error) {
    console.error('Error fetching vault traders:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
