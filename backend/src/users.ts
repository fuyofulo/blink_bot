import { Request, Response } from 'express';
import { Keypair } from '@solana/web3.js';
import { createUser, getUserByTelegramId, updateUserWallet } from './database.ts';

export async function createOrGetUser(req: Request, res: Response) {
  try {
    const { telegramId, username } = req.body;

    if (!telegramId) {
      return res.status(400).json({ error: 'telegramId is required' });
    }

    // telegramId is already a string
    const telegramIdStr = telegramId;

    // Check if user exists
    const existingUser = await getUserByTelegramId(telegramIdStr);
    if (existingUser) {
      return res.json({
        user: {
          id: existingUser.telegramId,
          tgId: existingUser.telegramId,
          publicKey: existingUser.walletAddress || ''
        }
      });
    }

    // Create new user
    console.log(`🔑 Creating wallet for telegramId: ${telegramIdStr}`);
    const keypair = Keypair.generate();
    const publicKey = keypair.publicKey.toBase58();
    const privateKey = Buffer.from(keypair.secretKey).toString('base64');

    const user = await createUser(telegramIdStr, username);
    await updateUserWallet(telegramIdStr, publicKey, privateKey);

    console.log(`✅ New user registered with wallet: ${publicKey}`);

    res.json({
      user: {
        id: user.telegramId,
        tgId: user.telegramId,
        publicKey: publicKey
      }
    });
  } catch (error) {
    console.error('Error creating user:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getUser(req: Request, res: Response) {
  try {
    const tgIdStr = req.params.tgId;
    if (!tgIdStr) {
      return res.status(400).json({ error: 'Invalid tgId parameter' });
    }

    const user = await getUserByTelegramId(tgIdStr);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      user: {
        id: user.telegramId,
        tgId: user.telegramId,
        telegramUsername: user.telegramUsername,
        publicKey: user.walletAddress || ''
      }
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
