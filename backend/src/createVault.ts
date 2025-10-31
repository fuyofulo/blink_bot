import { Keypair } from '@solana/web3.js';
import { randomUUID } from 'crypto';

import { getPrismaClient } from './database.js';

export interface CreateVaultRequest {
  name: string;
  description?: string;
  chatId: string; // Telegram chat ID where vault is created
  groupChatUsers: string[]; // Array of telegram IDs in the group chat
}

export interface CreateVaultResponse {
  vaultId: string;
  walletPubkey: string;
  success: boolean;
}

export async function createVault(request: CreateVaultRequest): Promise<CreateVaultResponse> {
  try {
    const { name, description, chatId, groupChatUsers } = request;

    // Generate new keypair for the vault (same as user wallets)
    console.log(`🔑 Creating wallet for vault: ${name}`);
    const vaultKeypair = Keypair.generate();
    const publicKey = vaultKeypair.publicKey.toBase58();
    const privateKey = Buffer.from(vaultKeypair.secretKey).toString('base64');
    const vaultId = randomUUID();

    // Create vault in database
    const client = getPrismaClient();
    const vault = await client.vault.create({
      data: {
        id: vaultId,
        name,
        description,
        chatId,
        walletPubkey: publicKey,
        walletEncryptedPrivateKey: privateKey, // Same as user wallets - base64 encoded
        traderTelegramIds: JSON.stringify([]), // Empty array initially
        totalShares: 0n,
        totalSolDeposited: 0n,
        isActive: true,
      },
    });

    // Create user records for group chat users if they don't exist
    // This ensures we have records for all potential depositors
    for (const telegramId of groupChatUsers) {
      await client.user.upsert({
        where: { telegramId },
        update: {}, // No updates if user exists
        create: {
          telegramId,
          telegramUsername: null,
          walletAddress: null,
          walletEncryptedPrivateKey: null,
        },
      });
    }

    console.log(`✅ New vault created with wallet: ${publicKey}`);

    return {
      vaultId: vault.id,
      walletPubkey: vault.walletPubkey,
      success: true,
    };

  } catch (error) {
    console.error('Error creating vault:', error);
    throw new Error('Failed to create vault');
  }
}

// Helper function to get vault wallet keypair (for trading)
export async function getVaultKeypair(vaultId: string): Promise<Keypair> {
  const client = getPrismaClient();
  const vault = await client.vault.findUnique({
    where: { id: vaultId },
  });

  if (!vault) {
    throw new Error('Vault not found');
  }

  // Decode private key (same as user wallets - base64)
  const secretKey = Buffer.from(vault.walletEncryptedPrivateKey, 'base64');

  return Keypair.fromSecretKey(secretKey);
}

// Helper function to check if user is authorized trader
export async function isAuthorizedTrader(vaultId: string, telegramId: string): Promise<boolean> {
  const client = getPrismaClient();
  const vault = await client.vault.findUnique({
    where: { id: vaultId },
  });

  if (!vault) {
    return false;
  }

  const authorizedTraders: string[] = JSON.parse(vault.traderTelegramIds);
  return authorizedTraders.includes(telegramId.toString());
}
