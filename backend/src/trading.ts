import { Request, Response } from 'express';
import { executeSwap } from './swap.ts';
import { createDCAOrder } from './dcaOrders.ts';
import { createLimitOrder } from './limitOrders.ts';
import { getUserByTelegramId, getVaultByChatId } from './database.ts';

export async function swap(req: Request, res: Response) {
  try {
    const { tgId, inputMint, outputMint, amount, slippageBps } = req.body;

    if (!tgId || !inputMint || !outputMint || amount === undefined || slippageBps === undefined) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    // Get user
    const user = await getUserByTelegramId(tgId.toString());
    if (!user?.walletEncryptedPrivateKey) {
      return res.status(404).json({ error: 'User not found or wallet not set up' });
    }

    console.log(`🔄 Executing swap for user ${tgId}: ${amount} ${inputMint} -> ${outputMint}`);

    const result = await executeSwap({
      inputMint,
      outputMint,
      amount: Math.floor(amount),
      slippageBps,
      userPrivateKey: user.walletEncryptedPrivateKey
    });

    if (result.success && result.signature) {
      res.json({
        success: true,
        signature: result.signature,
        message: 'Swap completed successfully'
      });
    } else {
      res.status(400).json({
        success: false,
        error: result.error || 'Swap failed'
      });
    }
  } catch (error) {
    console.error('Swap API error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Swap failed'
    });
  }
}

export async function vaultSwap(req: Request, res: Response) {
  try {
    const { chatId, traderTgId, inputMint, outputMint, amount, slippageBps } = req.body;

    if (!chatId || !traderTgId || !inputMint || !outputMint || amount === undefined || slippageBps === undefined) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    // Verify trader is authorized
    const vault = await getVaultByChatId(chatId.toString());
    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    if (!vault.traderTelegramIds || !vault.traderTelegramIds.includes(traderTgId.toString())) {
      return res.status(403).json({ error: 'Trader not authorized for this vault' });
    }

    if (!vault.walletEncryptedPrivateKey) {
      return res.status(500).json({ error: 'Vault wallet not set up' });
    }

    console.log(`🔄 Executing vault swap for trader ${traderTgId} in vault ${chatId}: ${amount} ${inputMint} -> ${outputMint}`);

    const result = await executeSwap({
      inputMint,
      outputMint,
      amount: Math.floor(amount),
      slippageBps,
      userPrivateKey: vault.walletEncryptedPrivateKey
    });

    if (result.success && result.signature) {
      res.json({
        success: true,
        signature: result.signature,
        message: 'Vault swap completed successfully'
      });
    } else {
      res.status(400).json({
        success: false,
        error: result.error || 'Vault swap failed'
      });
    }
  } catch (error) {
    console.error('Vault swap API error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Vault swap failed'
    });
  }
}

export async function vaultCreateDCA(req: Request, res: Response) {
  try {
    const { chatId, traderTgId, inputMint, outputMint, amount, transactionCount, interval, slippage } = req.body;

    if (!chatId || !traderTgId || !inputMint || !outputMint || amount === undefined || !transactionCount || !interval || slippage === undefined) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    // Verify trader is authorized
    const vault = await getVaultByChatId(chatId.toString());
    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    if (!vault.traderTelegramIds || !vault.traderTelegramIds.includes(traderTgId.toString())) {
      return res.status(403).json({ error: 'Trader not authorized for this vault' });
    }

    if (!vault.walletEncryptedPrivateKey) {
      return res.status(500).json({ error: 'Vault wallet not set up' });
    }

    console.log(`📊 Creating vault DCA order for trader ${traderTgId} in vault ${chatId}: ${amount} SOL in ${transactionCount} transactions every ${interval}`);

    const result = await createDCAOrder({
      tgId: parseInt(traderTgId), // For tracking who created it
      inputMint,
      outputMint,
      amount,
      transactionCount,
      interval,
      slippage,
      userPrivateKey: vault.walletEncryptedPrivateKey,
      userPublicKey: vault.walletPubkey
    });

    if (result.success && result.order) {
      res.json({
        success: true,
        order: result.order,
        message: 'Vault DCA order created successfully'
      });
    } else {
      res.status(400).json({
        success: false,
        error: result.error || 'Vault DCA order creation failed'
      });
    }
  } catch (error) {
    console.error('Vault DCA creation API error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Vault DCA creation failed'
    });
  }
}

export async function vaultCreateLimitOrder(req: Request, res: Response) {
  try {
    const { chatId, traderTgId, inputMint, outputMint, targetPrice, amount, currentPrice, side } = req.body;

    if (!chatId || !traderTgId || !inputMint || !outputMint || targetPrice === undefined || amount === undefined || !currentPrice || !side) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    // Verify trader is authorized
    const vault = await getVaultByChatId(chatId.toString());
    if (!vault) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    if (!vault.traderTelegramIds || !vault.traderTelegramIds.includes(traderTgId.toString())) {
      return res.status(403).json({ error: 'Trader not authorized for this vault' });
    }

    if (!vault.walletEncryptedPrivateKey) {
      return res.status(500).json({ error: 'Vault wallet not set up' });
    }

    console.log(`🎯 Creating vault limit order for trader ${traderTgId} in vault ${chatId}: ${side} ${amount} at $${targetPrice}`);

    const result = await createLimitOrder({
      tgId: parseInt(traderTgId), // For tracking who created it
      inputMint,
      outputMint,
      targetPrice,
      amount,
      currentPrice,
      side: side as 'buy' | 'sell',
      userPrivateKey: vault.walletEncryptedPrivateKey,
      userPublicKey: vault.walletPubkey
    });

    if (result.success && result.order) {
      res.json({
        success: true,
        order: result.order,
        message: 'Vault limit order created successfully'
      });
    } else {
      res.status(400).json({
        success: false,
        error: result.error || 'Vault limit order creation failed'
      });
    }
  } catch (error) {
    console.error('Vault limit order creation API error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Vault limit order creation failed'
    });
  }
}
