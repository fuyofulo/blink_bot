// Lazy-loaded Prisma client to avoid startup failures
let prisma: any = null;

function getPrismaClient() {
  if (!prisma) {
    try {
      const { PrismaClient } = require('../generated/prisma/client');
      prisma = new PrismaClient();
      console.log('🔄 Database client created');
    } catch (error) {
      console.error('❌ Database client creation failed:', error);
      // Return a mock client that will fail gracefully on operations
      prisma = {
        user: { create: () => Promise.reject('Database not available'), findUnique: () => Promise.reject('Database not available'), update: () => Promise.reject('Database not available') },
        vault: { create: () => Promise.reject('Database not available'), findUnique: () => Promise.reject('Database not available'), update: () => Promise.reject('Database not available') },
        depositor: { create: () => Promise.reject('Database not available'), findUnique: () => Promise.reject('Database not available'), update: () => Promise.reject('Database not available') }
      };
    }
  }
  return prisma;
}

export { getPrismaClient };

// Updated User type to match new schema
export type User = {
  telegramId: string;
  telegramUsername: string | null;
  walletAddress: string | null;
  walletEncryptedPrivateKey: string | null;
  createdAt: Date;
  lastActive: Date;
};

export type Vault = {
  id: string;
  name: string;
  description: string | null;
  walletPubkey: string;
  walletEncryptedPrivateKey: string;
  traderTelegramIds: string;
  totalShares: bigint;
  totalSolDeposited: bigint;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type Depositor = {
  vaultId: string;
  userTelegramId: string;
  sharesOwned: bigint;
  solDeposited: bigint;
  joinedAt: Date;
};

export type TraderPoll = {
  id: string;
  vaultId: string;
  targetUserTelegramId: string;
  pollType: 'add_trader' | 'remove_trader';
  status: 'active' | 'completed' | 'cancelled';
  createdAt: Date;
  endsAt: Date;
  createdBy: string;
};

export type TraderVote = {
  pollId: string;
  voterTelegramId: string;
  vote: 'yes' | 'no';
  votedAt: Date;
};

// Trader poll functions
export async function createTraderPoll(vaultId: string, targetUserTelegramId: string, pollType: 'add_trader' | 'remove_trader', createdBy: string): Promise<TraderPoll> {
  try {
    const client = getPrismaClient();

    // Check if traderPoll model exists (migration might not be run yet)
    if (!client.traderPoll) {
      throw new Error('Database migration not completed. Please run migrations first.');
    }

    // Check if there's already an active poll for this user
    const existingPoll = await client.traderPoll.findFirst({
      where: {
        vaultId,
        targetUserTelegramId,
        status: 'ACTIVE'
      }
    });

    if (existingPoll) {
      throw new Error('Active poll already exists for this user');
    }

    const pollId = `poll_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const endsAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes for testing

    const poll = await client.traderPoll.create({
    data: {
        id: pollId,
        vaultId,
        targetUserTelegramId,
        pollType: pollType === 'add_trader' ? 'ADD_TRADER' : 'REMOVE_TRADER',
        status: 'ACTIVE',
        createdAt: new Date(),
        endsAt,
        createdBy
      }
    });

    return poll as TraderPoll;
  } catch (error) {
    console.error('Error creating trader poll:', error);
    throw error;
  }
}

export async function castTraderVote(pollId: string, voterTelegramId: string, vote: 'yes' | 'no'): Promise<void> {
  try {
    const client = getPrismaClient();

    // Check if traderPoll model exists
    if (!client.traderPoll) {
      throw new Error('Database migration not completed. Please run migrations first.');
    }

    // Check if poll exists and is active
    const poll = await client.traderPoll.findUnique({
      where: { id: pollId }
    });

    if (!poll || poll.status !== 'ACTIVE') {
      throw new Error('Poll not found or not active');
    }

    // Check if user already voted
    const existingVote = await client.traderVote.findUnique({
      where: {
        pollId_voterTelegramId: {
          pollId,
          voterTelegramId
        }
      }
    });

    if (existingVote) {
      // Update existing vote
      await client.traderVote.update({
        where: {
          pollId_voterTelegramId: {
            pollId,
            voterTelegramId
          }
        },
        data: {
          vote: vote === 'yes' ? 'YES' : 'NO',
          votedAt: new Date()
        }
      });
    } else {
      // Create new vote
      await client.traderVote.create({
        data: {
          pollId,
          voterTelegramId,
          vote: vote === 'yes' ? 'YES' : 'NO',
          votedAt: new Date()
        }
      });
    }
  } catch (error) {
    console.error('Error casting trader vote:', error);
    throw error;
  }
}

export async function resolveTraderPoll(pollId: string): Promise<{ passed: boolean; yesVotes: number; noVotes: number; totalDepositors: number; pollType: string }> {
  try {
    const client = getPrismaClient();

    // Check if traderPoll model exists
    if (!client.traderPoll || !client.traderVote) {
      throw new Error('Database migration not completed. Please run migrations first.');
    }

    // Get poll details
    const poll = await client.traderPoll.findUnique({
      where: { id: pollId },
      include: {
        votes: true
      }
    });

    if (!poll || poll.status !== 'ACTIVE') {
      throw new Error('Poll not found or not active');
    }

    // Get total depositors for this vault
    const depositors = await client.depositor.findMany({
      where: {
        vaultId: poll.vaultId,
        sharesOwned: { gt: 0n }
      }
    });

    const totalDepositors = depositors.length;
    const yesVotes = (poll as any).votes.filter((v: any) => v.vote === 'YES').length;
    const noVotes = (poll as any).votes.filter((v: any) => v.vote === 'NO').length;

    // Majority vote (> 50% of depositors)
    const passed = yesVotes > (totalDepositors / 2);

    // Update poll status
    await client.traderPoll.update({
      where: { id: pollId },
      data: { status: 'COMPLETED' }
    });

    // If passed, update trader list
    if (passed) {
      const vault = await client.vault.findUnique({
        where: { id: poll.vaultId }
      });

      if (vault) {
        let traderIds: string[] = [];
        try {
          traderIds = JSON.parse(vault.traderTelegramIds || '[]');
        } catch (error) {
          traderIds = [];
        }

        if (poll.pollType === 'ADD_TRADER') {
          if (!traderIds.includes(poll.targetUserTelegramId)) {
            traderIds.push(poll.targetUserTelegramId);
          }
        } else if (poll.pollType === 'REMOVE_TRADER') {
          traderIds = traderIds.filter(id => id !== poll.targetUserTelegramId);
        }

        await client.vault.update({
          where: { id: poll.vaultId },
          data: {
            traderTelegramIds: JSON.stringify(traderIds)
          }
        });
      }
    }

    return { passed, yesVotes, noVotes, totalDepositors, pollType: poll.pollType };
  } catch (error) {
    console.error('Error resolving trader poll:', error);
    throw error;
  }
}

export async function getActiveTraderPoll(vaultId: string): Promise<TraderPoll | null> {
  try {
    const client = getPrismaClient();

    // Check if traderPoll model exists
    if (!client.traderPoll) {
      console.warn('Trader poll model not available yet');
      return null;
    }

    const poll = await client.traderPoll.findFirst({
      where: {
        vaultId,
        status: 'ACTIVE'
      },
      include: {
        votes: true
      }
    });

    return poll as TraderPoll | null;
  } catch (error) {
    console.error('Error getting active trader poll:', error);
    return null;
  }
}

// User functions
export async function createUser(telegramId: string, telegramUsername?: string): Promise<User> {
  try {
    const client = getPrismaClient();
    const result = await client.user.create({
      data: {
        telegramId,
        telegramUsername,
        walletAddress: null,
        walletEncryptedPrivateKey: null,
      }
    });
    return result as User;
  } catch (error) {
    console.error('Database error in createUser, returning mock:', error);
    return {
      telegramId,
      telegramUsername: telegramUsername || null,
      walletAddress: null,
      walletEncryptedPrivateKey: null,
      createdAt: new Date(),
      lastActive: new Date()
    };
  }
}

export async function getUserByTelegramId(telegramId: string): Promise<User | null> {
  try {
    const client = getPrismaClient();
    const result = await client.user.findUnique({
      where: { telegramId }
    });
    return result as User | null;
  } catch (error) {
    console.error('Database error in getUserByTelegramId:', error);
    return null;
  }
}

export async function updateUserWallet(telegramId: string, walletAddress: string, walletEncryptedPrivateKey: string): Promise<User> {
  try {
    const client = getPrismaClient();
    const result = await client.user.update({
      where: { telegramId },
      data: {
        walletAddress,
        walletEncryptedPrivateKey,
      }
    });
    return result as User;
  } catch (error) {
    console.error('Database error in updateUserWallet, returning mock:', error);
    return {
      telegramId,
      telegramUsername: null,
      walletAddress,
      walletEncryptedPrivateKey,
      createdAt: new Date(),
      lastActive: new Date()
    };
  }
}

// Vault functions
export async function getVaultById(vaultId: string): Promise<Vault | null> {
  try {
    const client = getPrismaClient();
    const result = await client.vault.findUnique({
      where: { id: vaultId }
    });
    return result as Vault | null;
  } catch (error) {
    console.error('Database error in getVaultById:', error);
    return null;
  }
}

export async function getVaultByChatId(chatId: string): Promise<Vault | null> {
  try {
    const client = getPrismaClient();
    const result = await client.vault.findUnique({
      where: { chatId }
    });
    return result as Vault | null;
  } catch (error) {
    console.error('Database error in getVaultByChatId:', error);
    return null;
  }
}

export async function updateVaultTraders(vaultId: string, traderTelegramIds: string[]): Promise<Vault> {
  try {
    const client = getPrismaClient();
    const result = await client.vault.update({
      where: { id: vaultId },
      data: {
        traderTelegramIds: JSON.stringify(traderTelegramIds),
      }
    });
    return result as Vault;
  } catch (error) {
    console.error('Database error in updateVaultTraders, returning mock:', error);
    return {
      id: vaultId,
      name: 'Mock Vault',
      description: null,
      walletPubkey: '11111111111111111111111111111112',
      walletEncryptedPrivateKey: 'mock',
      traderTelegramIds: JSON.stringify(traderTelegramIds),
      totalShares: 0n,
      totalSolDeposited: 0n,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }
}

// Depositor functions
export async function getDepositor(vaultId: string, userTelegramId: string): Promise<Depositor | null> {
  try {
    const client = getPrismaClient();
    const result = await client.depositor.findUnique({
      where: {
        vaultId_userTelegramId: {
          vaultId,
          userTelegramId
        }
      }
    });
    return result as Depositor | null;
  } catch (error) {
    console.error('Database error in getDepositor:', error);
    return null;
  }
}

export async function createOrUpdateDepositor(
  vaultId: string,
  userTelegramId: string,
  sharesToAdd: bigint,
  solToAdd: bigint
): Promise<Depositor> {
  try {
    const existingDepositor = await getDepositor(vaultId, userTelegramId);

    if (existingDepositor) {
      const client = getPrismaClient();
      const result = await client.depositor.update({
        where: {
          vaultId_userTelegramId: {
            vaultId,
            userTelegramId
          }
        },
        data: {
          sharesOwned: existingDepositor.sharesOwned + sharesToAdd,
          solDeposited: existingDepositor.solDeposited + solToAdd,
        }
      });
      return result as Depositor;
    } else {
      const client = getPrismaClient();
      const result = await client.depositor.create({
        data: {
          vaultId,
          userTelegramId,
          sharesOwned: sharesToAdd,
          solDeposited: solToAdd,
        }
      });
      return result as Depositor;
    }
  } catch (error) {
    console.error('Database error in createOrUpdateDepositor, returning mock:', error);
    return {
      vaultId,
      userTelegramId,
      sharesOwned: sharesToAdd,
      solDeposited: solToAdd,
      joinedAt: new Date()
    };
  }
}

