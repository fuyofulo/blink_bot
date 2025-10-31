import { Request, Response } from 'express';
import { getPrismaClient } from './database.js';

export async function createTraderPoll(req: Request, res: Response) {
  try {
    const { chatId, targetUserId, pollType, createdBy } = req.body;

    if (!chatId || !targetUserId || !pollType || !createdBy) {
      return res.status(400).json({ error: 'chatId, targetUserId, pollType, and createdBy are required' });
    }

    if (!['add_trader', 'remove_trader'].includes(pollType)) {
      return res.status(400).json({ error: 'Invalid poll type' });
    }

    const client = getPrismaClient();

    // Find vault by chatId
    const vault = await client.vault.findUnique({
      where: { chatId }
    });

    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    const { createTraderPoll } = await import('./database.js');
    const poll = await createTraderPoll(vault.id, targetUserId, pollType, createdBy);

    res.json({
      success: true,
      poll: {
        id: poll.id,
        endsAt: poll.endsAt
      }
    });

  } catch (error: any) {
    console.error('Error creating trader poll:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
}

export async function voteTraderPoll(req: Request, res: Response) {
  try {
    const { pollId, voterTelegramId, vote } = req.body;

    if (!pollId || !voterTelegramId || !vote) {
      return res.status(400).json({ error: 'pollId, voterTelegramId, and vote are required' });
    }

    if (!['yes', 'no'].includes(vote)) {
      return res.status(400).json({ error: 'Vote must be "yes" or "no"' });
    }

    const { castTraderVote } = await import('./database.js');
    await castTraderVote(pollId, voterTelegramId, vote);

    res.json({ success: true });

  } catch (error: any) {
    console.error('Error voting on trader poll:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
}

export async function resolveTraderPoll(req: Request, res: Response) {
  try {
    const { pollId } = req.body;

    if (!pollId) {
      return res.status(400).json({ error: 'pollId is required' });
    }

    const { resolveTraderPoll } = await import('./database.js');
    const result = await resolveTraderPoll(pollId);

    res.json({
      success: true,
      result
    });

  } catch (error: any) {
    console.error('Error resolving trader poll:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
}

export async function getActiveTraderPoll(req: Request, res: Response) {
  try {
    const { chatId } = req.params;

    if (!chatId) {
      return res.status(400).json({ error: 'chatId is required' });
    }

    const client = getPrismaClient();

    // Find vault by chatId
    const vault = await client.vault.findUnique({
      where: { chatId }
    });

    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    const { getActiveTraderPoll } = await import('./database.js');
    const poll = await getActiveTraderPoll(vault.id);

    if (poll) {
      // Get vote counts
      const yesVotes = (poll as any).votes.filter((v: any) => v.vote === 'YES').length;
      const noVotes = (poll as any).votes.filter((v: any) => v.vote === 'NO').length;

      res.json({
        success: true,
        poll: {
          id: poll.id,
          targetUserTelegramId: poll.targetUserTelegramId,
          pollType: poll.pollType,
          endsAt: poll.endsAt,
          yesVotes,
          noVotes
        }
      });
    } else {
      res.json({ success: true, poll: null });
    }

  } catch (error) {
    console.error('Error getting active trader poll:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getPotentialTraders(req: Request, res: Response) {
  try {
    const { chatId } = req.params;

    if (!chatId) {
      return res.status(400).json({ error: 'chatId is required' });
    }

    const client = getPrismaClient();

    // Get vault
    const vault = await client.vault.findUnique({
      where: { chatId },
      include: {
        depositors: {
          include: {
            user: true
          }
        }
      }
    });

    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    // Get current traders
    let currentTraders: string[] = [];
    try {
      currentTraders = JSON.parse(vault.traderTelegramIds || '[]');
    } catch (error) {
      currentTraders = [];
    }

    // Find depositors who are not traders
    const potentialTraders = vault.depositors
      .filter((depositor: any) => depositor.sharesOwned > 0n && !currentTraders.includes(depositor.userTelegramId))
      .map((depositor: any) => ({
        telegramId: depositor.userTelegramId,
        username: depositor.user.telegramUsername || `User ${depositor.userTelegramId.slice(-4)}`,
        sharesOwned: depositor.sharesOwned.toString()
      }));

    res.json({
      success: true,
      potentialTraders
    });

  } catch (error) {
    console.error('Error getting potential traders:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getCurrentTraders(req: Request, res: Response) {
  try {
    const { chatId } = req.params;

    if (!chatId) {
      return res.status(400).json({ error: 'chatId is required' });
    }

    const client = getPrismaClient();

    // Get vault
    const vault = await client.vault.findUnique({
      where: { chatId }
    });

    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    // Get current traders
    let traderIds: string[] = [];
    try {
      traderIds = JSON.parse(vault.traderTelegramIds || '[]');
    } catch (error) {
      traderIds = [];
    }

    // Get trader details
    const traders = [];
    for (const traderId of traderIds) {
      try {
        const user = await client.user.findUnique({
          where: { telegramId: traderId }
        });

        if (user) {
          traders.push({
            telegramId: traderId,
            username: user.telegramUsername || `User ${traderId.slice(-4)}`
          });
        }
      } catch (error) {
        console.error(`Error fetching trader ${traderId}:`, error);
      }
    }

    res.json({
      success: true,
      traders
    });

  } catch (error) {
    console.error('Error getting current traders:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
