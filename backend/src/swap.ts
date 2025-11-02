import { Connection, Keypair, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { createErrorFromException } from './errors.ts';

export async function executeSwap(params: {
  inputMint: string;
  outputMint: string;
  amount: number; // in lamports/smallest unit
  slippageBps: number;
  userPrivateKey: string; // base64 encoded
}): Promise<{ success: boolean; signature?: string; error?: string }> {
  const connection = new Connection(
    process.env.ALCHEMY_SOLANA_URL!,
    {
      commitment: "confirmed",
      disableRetryOnRateLimit: false,
      fetch: fetch
    }
  );
  if (!connection) {
    throw new Error('ALCHEMY_SOLANA_URL is not set');
  }

  const jupiterUrl = "https://lite-api.jup.ag/swap/v1";

  try {
    console.log(`🔄 Getting quote for ${params.amount} lamports of ${params.inputMint} -> ${params.outputMint}`);

    // 1. Get quote
    const quoteResponse = await getQuote(jupiterUrl, params.inputMint, params.outputMint, params.amount, params.slippageBps);
    if (!quoteResponse) {
      return { success: false, error: "Failed to get quote" };
    }

    console.log(`💰 Quote received: ${quoteResponse.outAmount} output tokens`);

    // 2. Build swap transaction
    const swapResponse = await buildSwapTransaction(jupiterUrl, quoteResponse, params.userPrivateKey);
    if (!swapResponse) {
      return { success: false, error: "Failed to build swap transaction" };
    }

    console.log(`📦 Swap transaction built`);

    // 3. Sign and send transaction
    const signature = await signAndSendTransaction(jupiterUrl, swapResponse.swapTransaction, params.userPrivateKey);

    console.log(`✅ Transaction sent: ${signature}`);
    return { success: true, signature };
  } catch (error) {
    console.error("Swap execution error:", error);
    const appError = createErrorFromException(error);
    return {
      success: false,
      error: appError.userMessage
    };
  }
}

async function getQuote(
  jupiterUrl: string,
  inputMint: string,
  outputMint: string,
  amount: number,
  slippageBps: number
): Promise<any> {
  const url = `${jupiterUrl}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}&restrictIntermediateTokens=true`;

  const response = await fetch(url);
  if (!response.ok) {
    console.error("Quote API error:", response.status, response.statusText);
    return null;
  }

  return await response.json();
}

async function buildSwapTransaction(
  jupiterUrl: string,
  quoteResponse: any,
  userPrivateKey: string
): Promise<any> {
  // Decode private key
  const secretKey = Buffer.from(userPrivateKey, 'base64');
  const keypair = Keypair.fromSecretKey(secretKey);

  const response = await fetch(`${jupiterUrl}/swap`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      quoteResponse,
      userPublicKey: keypair.publicKey.toBase58(),
      dynamicComputeUnitLimit: true,
      dynamicSlippage: true,
      prioritizationFeeLamports: {
        priorityLevelWithMaxLamports: {
          maxLamports: 1000000,
          priorityLevel: "veryHigh"
        }
      }
    })
  });

  if (!response.ok) {
    console.error("Swap API error:", response.status, response.statusText);
    return null;
  }

  return await response.json();
}

async function signAndSendTransaction(
  jupiterUrl: string,
  swapTransactionBase64: string,
  userPrivateKey: string
): Promise<string> {
  // Decode private key and create keypair
  const secretKey = Buffer.from(userPrivateKey, 'base64');
  const keypair = Keypair.fromSecretKey(secretKey);

  // Deserialize transaction
  const transaction = VersionedTransaction.deserialize(
    Buffer.from(swapTransactionBase64, 'base64')
  );

  // Sign transaction
  transaction.sign([keypair]);

  // Serialize to base64 for Alchemy
  const serializedTransaction = transaction.serialize();
  const transactionBase64 = Buffer.from(serializedTransaction).toString('base64');

  console.log(`📤 Sending transaction to Alchemy RPC...`);

  // Use Alchemy's sendTransaction RPC method directly
  const alchemyUrl = process.env.ALCHEMY_SOLANA_URL;
  if (!alchemyUrl) {
    throw new Error('SOLANA_RPC_URL is not set');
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
      params: [transactionBase64, { encoding: 'base64', skipPreflight: false }]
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

  return signature;
}