import { Request, Response } from 'express';
import { createVault } from './createVault.ts';
import { getPrismaClient } from './database.js';

export async function createVaultEndpoint(req: Request, res: Response) {
  try {
    console.log('🏦 BACKEND RECEIVED VAULT CREATION REQUEST:');
    console.log('Request body:', JSON.stringify(req.body, null, 2));

    const { name, description, chatId, groupChatUsers } = req.body;

    if (!name || !chatId || !groupChatUsers || !Array.isArray(groupChatUsers)) {
      console.log('❌ BACKEND VALIDATION FAILED: Missing required fields');
      return res.status(400).json({ error: 'name, chatId, and groupChatUsers array are required' });
    }

    console.log(`🏦 Creating vault: ${name} for ${groupChatUsers.length} users`);
    console.log('Group chat users:', groupChatUsers);

    const result = await createVault({
      name,
      description,
      chatId,
      groupChatUsers
    });

    if (result.success) {
      // Fetch the full vault object from database
      const client = getPrismaClient();
      const vault = await client.vault.findUnique({
        where: { id: result.vaultId }
      });

      if (!vault) {
        return res.status(500).json({ error: 'Vault created but not found in database' });
      }

      // Convert BigInt fields to strings for JSON serialization
      const vaultResponse = {
        ...vault,
        totalShares: vault.totalShares.toString(),
        totalSolDeposited: vault.totalSolDeposited.toString()
      };

      res.json({
        success: true,
        vault: vaultResponse,
        message: 'Vault created successfully'
      });
    } else {
      res.status(500).json({ error: 'Failed to create vault' });
    }
  } catch (error) {
    console.error('Vault creation error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to create vault'
    });
  }
}
