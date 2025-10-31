import { Request, Response } from 'express';
import { createDCAOrder } from './dcaOrders.ts';
import { createLimitOrder, cancelLimitOrder, getUserLimitOrders } from './limitOrders.ts';
import { getUserByTelegramId } from './database.ts';

export async function createDCA(req: Request, res: Response) {
  try {
    const { tgId, inputMint, outputMint, amount, transactionCount, interval, slippage } = req.body;

    if (!tgId || !inputMint || !outputMint || amount === undefined || !transactionCount || !interval || slippage === undefined) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    // Get user
    const user = await getUserByTelegramId(tgId.toString());
    if (!user?.walletEncryptedPrivateKey) {
      return res.status(404).json({ error: 'User not found or wallet not set up' });
    }

    console.log(`📊 DCA: Creating DCA order for user ${tgId}: ${amount} SOL in ${transactionCount} transactions every ${interval}`);

    const result = await createDCAOrder({
      tgId,
      inputMint,
      outputMint,
      amount,
      transactionCount,
      interval,
      slippage,
      userPrivateKey: user.walletEncryptedPrivateKey!,
      userPublicKey: user.walletAddress!
    });

    if (result.success && result.order) {
      res.json({
        success: true,
        order: result.order,
        message: 'DCA order created successfully'
      });
    } else {
      res.status(400).json({
        success: false,
        error: result.error || 'Failed to create DCA order'
      });
    }
  } catch (error) {
    console.error('Error creating DCA order:', error);
    res.status(500).json({ error: 'Failed to create DCA order' });
  }
}

export async function createLimit(req: Request, res: Response) {
  try {
    const { tgId, inputMint, outputMint, targetPrice, amount, currentPrice, side } = req.body;

    if (!tgId || !inputMint || !outputMint || targetPrice === undefined || amount === undefined || !currentPrice || !side) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    // Get user
    const user = await getUserByTelegramId(tgId.toString());
    if (!user?.walletEncryptedPrivateKey) {
      return res.status(404).json({ error: 'User not found or wallet not set up' });
    }

    console.log(`🎯 Creating limit order for user ${tgId}: ${side} ${amount} at $${targetPrice}`);

    const result = await createLimitOrder({
      tgId,
      inputMint,
      outputMint,
      targetPrice,
      amount,
      currentPrice,
      side,
      userPrivateKey: user.walletEncryptedPrivateKey!,
      userPublicKey: user.walletAddress!
    });

    if (result.success && result.order) {
      res.json({
        success: true,
        order: result.order,
        message: `Limit order created successfully! ${side.toUpperCase()} ${amount} tokens at $${targetPrice}`
      });
    } else {
      res.status(400).json({
        success: false,
        error: result.error || 'Failed to create limit order'
      });
    }
  } catch (error) {
    console.error('Limit order API error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create limit order'
    });
  }
}

export async function cancelLimit(req: Request, res: Response) {
  try {
    const { orderId } = req.params;
    const { tgId } = req.body;

    if (!tgId || !orderId) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    // Get user
    const user = await getUserByTelegramId(tgId.toString());
    if (!user?.walletEncryptedPrivateKey) {
      return res.status(404).json({ error: 'User not found or wallet not set up' });
    }

    console.log(`❌ Cancelling limit order ${orderId} for user ${tgId}`);

    const result = await cancelLimitOrder({
      tgId,
      orderId,
      userPrivateKey: user.walletEncryptedPrivateKey
    });

    if (result.success) {
      res.json({
        success: true,
        message: 'Limit order cancelled successfully'
      });
    } else {
      res.status(400).json({
        success: false,
        error: result.error || 'Failed to cancel limit order'
      });
    }
  } catch (error) {
    console.error('Cancel limit order API error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to cancel limit order'
    });
  }
}

export async function getLimitOrders(req: Request, res: Response) {
  try {
    const tgId = parseInt(req.params.tgId || '0');

    if (!tgId) {
      return res.status(400).json({ error: 'Invalid tgId parameter' });
    }

    const orders = getUserLimitOrders(tgId);

    res.json({
      success: true,
      orders
    });
  } catch (error) {
    console.error('Get limit orders API error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch limit orders'
    });
  }
}

export async function getLimitOrdersFromJupiter(req: Request, res: Response) {
  try {
    const tgIdStr = req.params.tgId;
    if (!tgIdStr) {
      return res.status(400).json({ error: 'Invalid tgId parameter' });
    }
    // Get user
    const user = await getUserByTelegramId(tgIdStr);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    console.log(`📋 Getting limit orders for user ${tgIdStr}`);

    // Get active orders
    const activeResponse = await fetch(
      `https://lite-api.jup.ag/trigger/v1/getTriggerOrders?user=${user.walletAddress}&orderStatus=active`
    );

    // Get order history
    const historyResponse = await fetch(
      `https://lite-api.jup.ag/trigger/v1/getTriggerOrders?user=${user.walletAddress}&orderStatus=history`
    );

    if (!activeResponse.ok || !historyResponse.ok) {
      return res.status(500).json({ error: 'Failed to fetch orders from Jupiter API' });
    }

    const activeData = await activeResponse.json() as { orders?: any[] };
    const historyData = await historyResponse.json() as { orders?: any[] };

    res.json({
      success: true,
      activeOrders: activeData.orders || [],
      orderHistory: historyData.orders || []
    });
  } catch (error) {
    console.error('Get limit orders API error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch limit orders'
    });
  }
}

export async function getDCAOrdersFromJupiter(req: Request, res: Response) {
  try {
    const tgIdStr = req.params.tgId;
    if (!tgIdStr) {
      return res.status(400).json({ error: 'Invalid tgId parameter' });
    }
    // Get user
    const user = await getUserByTelegramId(tgIdStr);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    console.log(`📊 Getting DCA orders for user ${tgIdStr}`);

    // Get active orders
    const activeResponse = await fetch(
      `https://lite-api.jup.ag/recurring/v1/getRecurringOrders?user=${user.walletAddress}&orderStatus=active&recurringType=time&includeFailedTx=false`
    );

    // Get order history
    const historyResponse = await fetch(
      `https://lite-api.jup.ag/recurring/v1/getRecurringOrders?user=${user.walletAddress}&orderStatus=history&recurringType=time&includeFailedTx=false`
    );

    console.log(`📊 DCA API responses - Active: ${activeResponse.status}, History: ${historyResponse.status}`);

    if (!activeResponse.ok || !historyResponse.ok) {
      const activeText = await activeResponse.text();
      const historyText = await historyResponse.text();
      console.error(`📊 DCA API errors - Active: ${activeText.substring(0, 200)}, History: ${historyText.substring(0, 200)}`);
      return res.status(500).json({ error: 'Failed to fetch DCA orders from Jupiter API' });
    }

    const activeData = await activeResponse.json() as { orders?: any[] };
    const historyData = await historyResponse.json() as { orders?: any[] };

    console.log(`📊 DCA API data - Active orders: ${activeData.orders?.length || 0}, History orders: ${historyData.orders?.length || 0}`);

    res.json({
      success: true,
      activeOrders: activeData.orders || [],
      orderHistory: historyData.orders || []
    });
  } catch (error) {
    console.error('Get DCA orders API error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch DCA orders'
    });
  }
}
