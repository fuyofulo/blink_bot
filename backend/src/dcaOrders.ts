import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { createErrorFromException } from './errors.ts';

export interface DCAOrder {
  id: string;
  userId: number;
  orderAccount: string;
  inputMint: string;
  outputMint: string;
  totalAmount: number; // Total SOL amount
  transactionCount: number;
  interval: string; // Interval string like "10m", "1h", "1d"
  slippage: number; // Slippage percentage
  status: 'active' | 'completed' | 'cancelled';
  createdAt: Date;
}

// In-memory storage for DCA orders (will be replaced with DB later)
const activeDCAOrders = new Map<string, DCAOrder>();

export async function createDCAOrder(params: {
  tgId: number;
  inputMint: string;
  outputMint: string;
  amount: number; // Total SOL amount
  transactionCount: number;
  interval: string;
  slippage: number;
  userPrivateKey: string;
  userPublicKey: string;
}): Promise<{ success: boolean; order?: DCAOrder; error?: string }> {
  try {
    console.log(`📊 Creating DCA order: ${params.amount} SOL in ${params.transactionCount} transactions every ${params.interval}`);

    // Decode private key
    const secretKey = Buffer.from(params.userPrivateKey, 'base64');
    const keypair = Keypair.fromSecretKey(secretKey);

    // Convert interval to seconds
    const intervalSeconds = parseIntervalToSeconds(params.interval);

    // Calculate amount per transaction (in lamports)
    const amountPerTransaction = Math.floor((params.amount * 1_000_000_000) / params.transactionCount); // SOL in lamports

    console.log(`💵 Amount per transaction: ${amountPerTransaction} lamports (${(amountPerTransaction / 1_000_000_000).toFixed(6)} SOL)`);

    // Create DCA order via Jupiter Recurring API
    const orderResponse = await createJupiterDCAOrder({
      user: params.userPublicKey,
      inputMint: params.inputMint,
      outputMint: params.outputMint,
      inAmount: amountPerTransaction * params.transactionCount, // Total amount in lamports
      numberOfOrders: params.transactionCount,
      interval: intervalSeconds,
      slippage: params.slippage
    });

    if (!orderResponse.success) {
      return { success: false, error: orderResponse.error };
    }

    // Sign and send the DCA order creation transaction
    const txResult = await signAndSendTransactionLocally(orderResponse.transaction!, params.userPrivateKey);

    if (!txResult.success) {
      return { success: false, error: txResult.error || 'Failed to send transaction to blockchain' };
    }

    // Create DCA order record
    const order: DCAOrder = {
      id: orderResponse.order!,
      userId: params.tgId,
      orderAccount: orderResponse.order!,
      inputMint: params.inputMint,
      outputMint: params.outputMint,
      totalAmount: params.amount,
      transactionCount: params.transactionCount,
      interval: params.interval,
      slippage: params.slippage,
      status: 'active',
      createdAt: new Date()
    };

    // Store order
    activeDCAOrders.set(order.id, order);

    console.log(`✅ DCA order created: ${order.id}`);

    return { success: true, order };
  } catch (error) {
    console.error('Error creating DCA order:', error);
    const appError = createErrorFromException(error);
    return { success: false, error: appError.userMessage };
  }
}

// Helper function to parse interval string to seconds
function parseIntervalToSeconds(interval: string): number {
  if (!interval) return 600; // Default 10 minutes
  const match = interval.match(/^(\d+)([mhd])$/);
  if (!match) return 600; // Default 10 minutes

  const value = parseInt(match[1] || '10');
  const unit = match[2] || 'm';

  switch (unit) {
    case 'm': return value * 60; // minutes
    case 'h': return value * 3600; // hours
    case 'd': return value * 86400; // days
    default: return 600; // default 10 minutes
  }
}

// Create DCA order via Jupiter Recurring API
async function createJupiterDCAOrder(params: {
  user: string;
  inputMint: string;
  outputMint: string;
  inAmount: number; // Total amount in lamports
  numberOfOrders: number;
  interval: number; // in seconds
  slippage: number;
}): Promise<{ success: boolean; order?: string; transaction?: string; requestId?: string; error?: string }> {
  try {
    const response = await fetch('https://lite-api.jup.ag/recurring/v1/createOrder', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user: params.user,
        inputMint: params.inputMint,
        outputMint: params.outputMint,
        params: {
          time: {
            inAmount: params.inAmount,
            numberOfOrders: params.numberOfOrders,
            interval: params.interval,
            minPrice: null,
            maxPrice: null,
            startAt: null,
          },
        },
      }),
    });

    // Check if response is actually JSON
    const responseText = await response.text();
    console.log('Jupiter DCA create response status:', response.status);
    console.log('Jupiter DCA create response text (first 500 chars):', responseText.substring(0, 500));

    let data;
    try {
      data = JSON.parse(responseText);
    } catch (parseError) {
      console.error('Failed to parse Jupiter DCA response as JSON:', parseError);
      return {
        success: false,
        error: `Jupiter API returned invalid response: ${response.status} ${response.statusText}`
      };
    }

    if (!response.ok) {
      console.error('Jupiter DCA create error:', data);
      return {
        success: false,
        error: data.error || `Failed to create DCA order: ${response.status} ${response.statusText}`
      };
    }

    return {
      success: true,
      order: data.order,
      transaction: data.transaction,
      requestId: data.requestId,
    };
  } catch (error) {
    console.error('Jupiter DCA API error:', error);
    return {
      success: false,
      error: 'Failed to connect to Jupiter API'
    };
  }
}

// Sign and send transaction locally (same as limitOrders.ts)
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

    console.log('📤 Sending DCA transaction to Alchemy RPC...');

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
    console.log(`📤 DCA transaction sent: ${signature}`);

    // Wait a moment and check transaction status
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
        console.warn(`⚠️ DCA transaction confirmation check failed: ${txResult.error.message}`);
        console.log(`✅ DCA transaction sent successfully (${signature}) - confirmation unavailable`);
      } else {
        const txInfo = txResult.result;

        if (!txInfo) {
          console.warn("⚠️ DCA transaction not found in confirmation check - may still be processing");
          console.log(`✅ DCA transaction sent successfully (${signature}) - check Solscan for status`);
        } else if (txInfo.meta?.err) {
          throw new Error(`DCA transaction failed: ${JSON.stringify(txInfo.meta.err)}`);
        } else {
          console.log(`✅ DCA transaction confirmed successfully`);
        }
      }
    } catch (confirmError) {
      console.warn('DCA transaction confirmation check failed:', confirmError);
      console.log(`✅ DCA transaction sent successfully (${signature}) - confirmation check failed but TX may be successful`);
    }

    return { success: true, signature };

  } catch (error) {
    console.error('Failed to send DCA transaction:', error);
    const appError = createErrorFromException(error);
    console.error('DCA transaction error details:', appError);
    return { success: false, error: appError.userMessage };
  }
}
