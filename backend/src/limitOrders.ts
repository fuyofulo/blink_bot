import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { createErrorFromException } from './errors.ts';
import { getTokenBalances } from './balances.ts';

export interface LimitOrder {
  id: string;
  userId: number;
  orderAccount: string; // Jupiter order account address
  inputMint: string;
  outputMint: string;
  makingAmount: string; // Amount user is selling
  takingAmount: string; // Amount user wants to receive
  amount: number; // User-specified amount
  targetPrice: number; // User-specified target price
  currentPrice: number; // Price when order was created
  side: 'buy' | 'sell'; // Buy or sell limit
  status: 'pending' | 'executed' | 'cancelled' | 'expired';
  createdAt: Date;
  expiresAt?: Date;
  requestId: string; // From Jupiter API
  tokenData?: any; // Store token data for display
}

// In-memory storage for limit orders (will be replaced with DB later)
const activeLimitOrders = new Map<string, LimitOrder>();

export async function createLimitOrder(params: {
  tgId: number;
  inputMint: string;
  outputMint: string;
  targetPrice: number;
  amount: number; // Amount user wants to trade
  currentPrice: number;
  side: 'buy' | 'sell';
  userPrivateKey: string;
  userPublicKey: string; // Add this to check balances
}): Promise<{ success: boolean; order?: LimitOrder; error?: string }> {
  try {
    console.log(`🎯 Creating limit order: ${params.side} ${params.amount} tokens at $${params.targetPrice}`);

    // Validate balances for sell orders
    if (params.side === 'sell') {
      console.log('🔍 Checking token balance for sell order...');
      const tokenBalances = await getTokenBalances(params.userPublicKey);
      const tokenBalance = tokenBalances.find(t => t.mint === params.outputMint); // For sell orders, outputMint is the token being sold

      if (!tokenBalance || tokenBalance.balance < params.amount) {
        return {
          success: false,
          error: `❌ Insufficient token balance. You have ${tokenBalance?.balance.toFixed(4) || 0} tokens available, but trying to sell ${params.amount}.`
        };
      }
      console.log(`✅ Token balance validated: ${tokenBalance.balance} >= ${params.amount}`);
    }

    // Calculate makingAmount and takingAmount based on side and prices
    let makingAmount: string;
    let takingAmount: string;
    let actualInputMint: string;
    let actualOutputMint: string;

    if (params.side === 'buy') {
      // User wants to BUY tokens: they're paying SOL to receive tokens
      // amount = how much they want to spend in SOL
      // targetPrice = price per token in USD
      // makingAmount = SOL amount in lamports (what user pays)
      // takingAmount = token amount they'll receive (in smallest units)

      // Calculate: tokens they'll get = SOL amount / target price
      const tokenAmount = params.amount / params.targetPrice;
      makingAmount = Math.floor(params.amount * 1_000_000_000).toString(); // SOL in lamports
      takingAmount = Math.floor(tokenAmount * 1_000_000).toString(); // Tokens (assuming 6 decimals)
      actualInputMint = params.inputMint; // SOL
      actualOutputMint = params.outputMint; // Token

      console.log(`Buy order calc: ${params.amount} SOL at $${params.targetPrice}/token = ${tokenAmount} tokens`);
    } else {
      // User wants to SELL tokens: they're selling tokens to receive SOL
      // amount = how many tokens they want to sell
      // targetPrice = price per token in USD
      // makingAmount = token amount in smallest units (what user sells)
      // takingAmount = SOL amount they'll receive (in lamports)

      // Calculate: SOL they'll get = token amount * target price
      const solAmount = params.amount * params.targetPrice;
      makingAmount = Math.floor(params.amount * 1_000_000).toString(); // Tokens (assuming 6 decimals)
      takingAmount = Math.floor(solAmount * 1_000_000_000).toString(); // SOL in lamports
      actualInputMint = params.outputMint; // Token
      actualOutputMint = params.inputMint; // SOL

      console.log(`Sell order calc: ${params.amount} tokens at $${params.targetPrice}/token = ${solAmount} SOL`);
    }

    // Decode private key
    const secretKey = Buffer.from(params.userPrivateKey, 'base64');
    const keypair = Keypair.fromSecretKey(secretKey);

    // Create Jupiter limit order
    const orderResponse = await createJupiterOrder({
      inputMint: actualInputMint,
      outputMint: actualOutputMint,
      makingAmount,
      takingAmount,
      maker: keypair.publicKey.toBase58(),
      payer: keypair.publicKey.toBase58(),
    });

    if (!orderResponse.success) {
      return { success: false, error: orderResponse.error };
    }

    // Sign and send the order creation transaction ourselves (don't use Jupiter's execute endpoint)
    const txResult = await signAndSendTransactionLocally(orderResponse.transaction!, params.userPrivateKey);

    if (!txResult.success) {
      return { success: false, error: txResult.error || 'Failed to send transaction to blockchain' };
    }

    // Create order record
    const order: LimitOrder = {
      id: orderResponse.order!,
      userId: params.tgId,
      orderAccount: orderResponse.order!,
      inputMint: actualInputMint,
      outputMint: actualOutputMint,
      makingAmount,
      takingAmount,
      amount: params.amount,
      targetPrice: params.targetPrice,
      currentPrice: params.currentPrice,
      side: params.side,
      status: 'pending',
      createdAt: new Date(),
      requestId: orderResponse.requestId!,
    };

    // Store in memory (will be DB later)
    activeLimitOrders.set(order.id, order);

    console.log(`✅ Limit order created: ${order.id}`);
    return { success: true, order };

  } catch (error) {
    console.error('Limit order creation error:', error);
    const appError = createErrorFromException(error);
    return { success: false, error: appError.userMessage };
  }
}

export async function cancelLimitOrder(params: {
  tgId: number;
  orderId: string;
  userPrivateKey: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const order = activeLimitOrders.get(params.orderId);
    if (!order || order.userId !== params.tgId) {
      return { success: false, error: '❌ Order not found or access denied' };
    }

    if (order.status !== 'pending') {
      return { success: false, error: '❌ Order cannot be cancelled' };
    }

    // Get cancel transaction from Jupiter
    const cancelResponse = await cancelJupiterOrder(order.orderAccount, params.userPrivateKey);

    if (!cancelResponse.success) {
      return { success: false, error: cancelResponse.error };
    }

    // Sign and send the cancel transaction ourselves
    const txResult = await signAndSendTransactionLocally(cancelResponse.transaction!, params.userPrivateKey);

    if (!txResult.success) {
      return { success: false, error: txResult.error || 'Failed to send cancel transaction to blockchain' };
    }

    // Update order status
    order.status = 'cancelled';
    activeLimitOrders.set(params.orderId, order);

    console.log(`✅ Limit order cancelled: ${params.orderId}`);
    return { success: true };

  } catch (error) {
    console.error('Limit order cancellation error:', error);
    const appError = createErrorFromException(error);
    return { success: false, error: appError.userMessage };
  }
}

export function getUserLimitOrders(tgId: number): LimitOrder[] {
  return Array.from(activeLimitOrders.values())
    .filter(order => order.userId === tgId);
}

export function getAllLimitOrders(): LimitOrder[] {
  return Array.from(activeLimitOrders.values());
}

// Jupiter API integration
async function createJupiterOrder(params: {
  inputMint: string;
  outputMint: string;
  makingAmount: string;
  takingAmount: string;
  maker: string;
  payer: string;
}): Promise<{ success: boolean; order?: string; transaction?: string; requestId?: string; error?: string }> {
  try {
    const response = await fetch('https://lite-api.jup.ag/trigger/v1/createOrder', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputMint: params.inputMint,
        outputMint: params.outputMint,
        maker: params.maker,
        payer: params.payer,
        params: {
          makingAmount: params.makingAmount,
          takingAmount: params.takingAmount,
        },
        computeUnitPrice: "auto",
        wrapAndUnwrapSol: true,
      }),
    });

    // Check if response is actually JSON
    const responseText = await response.text();
    console.log('Jupiter create response status:', response.status);
    console.log('Jupiter create response headers:', Object.fromEntries(response.headers.entries()));
    console.log('Jupiter create response text (first 500 chars):', responseText.substring(0, 500));

    let data;
    try {
      data = JSON.parse(responseText);
    } catch (parseError) {
      console.error('Failed to parse Jupiter create response as JSON:', parseError);
      return {
        success: false,
        error: `Jupiter API returned invalid response: ${response.status} ${response.statusText}`
      };
    }

    if (!response.ok) {
      console.error('Jupiter create order error:', data);
      return {
        success: false,
        error: data.error || `Failed to create Jupiter order: ${response.status} ${response.statusText}`
      };
    }

    return {
      success: true,
      order: data.order,
      transaction: data.transaction,
      requestId: data.requestId,
    };

  } catch (error) {
    console.error('Jupiter API error:', error);
    return {
      success: false,
      error: 'Failed to connect to Jupiter API'
    };
  }
}


async function cancelJupiterOrder(
  orderAccount: string,
  userPrivateKey: string
): Promise<{ success: boolean; transaction?: string; requestId?: string; error?: string }> {
  try {
    // Decode private key to get maker address
    const secretKey = Buffer.from(userPrivateKey, 'base64');
    const keypair = Keypair.fromSecretKey(secretKey);

    const response = await fetch('https://lite-api.jup.ag/trigger/v1/cancelOrder', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        maker: keypair.publicKey.toBase58(),
        computeUnitPrice: "auto",
        order: orderAccount,
      }),
    });

    // Check if response is actually JSON
    const responseText = await response.text();
    console.log('Jupiter cancel response status:', response.status);
    console.log('Jupiter cancel response text (first 500 chars):', responseText.substring(0, 500));

    let data;
    try {
      data = JSON.parse(responseText);
    } catch (parseError) {
      console.error('Failed to parse Jupiter cancel response as JSON:', parseError);
      return {
        success: false,
        error: `Jupiter API returned invalid response: ${response.status} ${response.statusText}`
      };
    }

    if (!response.ok) {
      console.error('Jupiter cancel error:', data);
      return {
        success: false,
        error: data.error || `Failed to cancel Jupiter order: ${response.status} ${response.statusText}`
      };
    }

    return {
      success: true,
      transaction: data.transaction,
      requestId: data.requestId,
    };

  } catch (error) {
    console.error('Jupiter cancel API error:', error);
    return {
      success: false,
      error: 'Failed to connect to Jupiter API'
    };
  }
}

// Sign and send transaction locally (using same approach as swap.ts)
async function signAndSendTransactionLocally(
  transactionBase64: string,
  userPrivateKey: string
): Promise<{ success: boolean; signature?: string; error?: string }> {
  try {
    // Decode private key and create keypair
    const secretKey = Buffer.from(userPrivateKey, 'base64');
    const keypair = Keypair.fromSecretKey(secretKey);

    // Deserialize transaction
    const transaction = VersionedTransaction.deserialize(
      Buffer.from(transactionBase64, 'base64')
    );

    // Sign transaction
    transaction.sign([keypair]);

    // Serialize to base64 for Alchemy
    const serializedTransaction = transaction.serialize();
    const signedTransactionBase64 = Buffer.from(serializedTransaction).toString('base64');

    console.log('📤 Sending limit order transaction to Alchemy RPC...');

    // Use Alchemy's sendTransaction RPC method directly
    const alchemyUrl = process.env.ALCHEMY_SOLANA_URL;
    if (!alchemyUrl) {
      throw new Error('ALCHEMY_SOLANA_URL is not set');
    }
    const response = await fetch(alchemyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'sendTransaction',
        params: [signedTransactionBase64, { encoding: 'base64', skipPreflight: false }]
      })
    });

    const result = await response.json() as any;

    if (result.error) {
      throw new Error(`RPC Error: ${result.error.message}`);
    }

    const signature = result.result;
    console.log(`📤 Transaction sent: ${signature}`);

    // Wait a moment and check transaction status using getTransaction
    await new Promise(resolve => setTimeout(resolve, 3000));

    try {
      const txResponse = await fetch(alchemyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'getTransaction',
          params: [signature, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }]
        })
      });

      const txResult = await txResponse.json() as any;

      if (txResult.error) {
        console.warn(`⚠️ Transaction confirmation check failed: ${txResult.error.message}`);
        console.log(`✅ Transaction sent successfully (${signature}) - confirmation unavailable`);
        // Don't throw error here - transaction was sent successfully
      } else {
        const txInfo = txResult.result;

        if (!txInfo) {
          console.warn("⚠️ Transaction not found in confirmation check - may still be processing");
          console.log(`✅ Transaction sent successfully (${signature}) - check Solscan for status`);
        } else if (txInfo.meta?.err) {
          throw new Error(`Transaction failed: ${JSON.stringify(txInfo.meta.err)}`);
        } else {
          console.log(`✅ Transaction confirmed successfully`);
        }
      }
    } catch (confirmError) {
      console.warn('Transaction confirmation check failed:', confirmError);
      console.log(`✅ Transaction sent successfully (${signature}) - confirmation check failed but TX may be successful`);
      // Don't throw error here - transaction was sent successfully
    }

    return { success: true, signature };

  } catch (error) {
    console.error('Failed to send limit order transaction:', error);
    const appError = createErrorFromException(error);
    console.error('Transaction error details:', appError);
    return { success: false, error: appError.userMessage };
  }
}
