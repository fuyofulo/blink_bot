export async function getSolBalance(publicKey: string): Promise<number> {
  const alchemyUrl = process.env.SOLANA_RPC_URL;
  if (!alchemyUrl) {
    throw new Error('SOLANA_RPC_URL is not set');
  }

  try {
    const response = await fetch(alchemyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getBalance',
        params: [publicKey]
      })
    });

    if (!response.ok) {
      throw new Error(`RPC request failed: ${response.status}`);
    }

    const data = await response.json() as { result?: { value: number } };
    const lamports = data.result?.value || 0;
    return lamports / 1_000_000_000; // Convert lamports to SOL
  } catch (error) {
    console.error('Error fetching SOL balance:', error);
    // For balance functions, we return 0 on error to avoid breaking the flow
    // The error will be handled at a higher level if needed
    return 0;
  }
}

// Get balance for a specific token mint
export async function getTokenBalance(publicKey: string, tokenMint: string): Promise<{balance: number, symbol?: string, name?: string, decimals?: number} | null> {
  const alchemyUrl = process.env.SOLANA_RPC_URL;
  if (!alchemyUrl) {
    throw new Error('SOLANA_RPC_URL is not set');
  }
  try {
    // First, get the token accounts for this user and token mint
    const accountsResponse = await fetch(alchemyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenAccountsByOwner',
        params: [
          publicKey,
          {
            mint: tokenMint
          },
          {
            encoding: 'jsonParsed'
          }
        ]
      })
    });
    console.log('accountsResponse', accountsResponse);

    if (!accountsResponse.ok) {
      return null;
    }

    const accountsData = await accountsResponse.json() as { result?: { value: any[] } };
    const accounts = accountsData.result?.value || [];

    if (accounts.length === 0) {
      return { balance: 0, symbol: undefined, name: undefined, decimals: undefined };
    }

    // Sum up balances from all accounts for this token
    let totalBalance = 0;
    let symbol: string | undefined;
    let decimals: number | undefined;

    for (const account of accounts) {
      try {
        const parsedData = account.account.data.parsed;
        const info = parsedData.info;

        totalBalance += parseFloat(info.tokenAmount.uiAmountString || '0');
        symbol = info.tokenAmount.symbol;
        decimals = info.tokenAmount.decimals;
      } catch (parseError) {
        console.error('Error parsing token account:', parseError);
        continue;
      }
    }

    // Try to get token name from Jupiter API
    let name: string | undefined;
    try {
      const jupiterResponse = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${tokenMint}`);
      if (jupiterResponse.ok) {
        const jupiterData = await jupiterResponse.json() as any[];
        if (jupiterData.length > 0) {
          name = jupiterData[0].name;
          symbol = jupiterData[0].symbol; // Override with Jupiter data if available
        }
      }
    } catch (jupiterError) {
      console.error('Error fetching token name:', jupiterError);
    }

    return {
      balance: totalBalance,
      symbol,
      name,
      decimals
    };

  } catch (error) {
    console.error('Error fetching specific token balance:', error);
    return null;
  }
}

export async function getTokenBalances(publicKey: string): Promise<Array<{mint: string, balance: number, symbol?: string, name?: string, decimals?: number}>> {

  const alchemyUrl = process.env.SOLANA_RPC_URL;
  if (!alchemyUrl) {
    throw new Error('SOLANA_RPC_URL is not set');
  }

  try {
    const response = await fetch(alchemyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenAccountsByOwner',
        params: [
          publicKey,
          {
            programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
          },
          {
            encoding: 'jsonParsed'
          }
        ]
      })
    });

    if (!response.ok) {
      throw new Error(`RPC request failed: ${response.status}`);
    }

    const data = await response.json() as { result?: { value: any[] } };
    const accounts = data.result?.value || [];
    const tokens: Array<{mint: string, balance: number, symbol?: string, name?: string, decimals?: number}> = [];

    // Get mint info for decimals
    const mintAddresses = accounts.map((account: any) => account.account.data.parsed.info.mint);
    const mintInfos = new Map<string, number>();

    // Batch fetch mint info
    for (const mintAddress of mintAddresses) {
      try {
        const mintResponse = await fetch(alchemyUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getAccountInfo',
            params: [mintAddress, { encoding: 'jsonParsed' }]
          })
        });

        if (mintResponse.ok) {
          const mintData = await mintResponse.json() as { result?: { value?: { data?: { parsed?: { info?: { decimals?: number } } } } } };
          const decimals = mintData.result?.value?.data?.parsed?.info?.decimals;
          if (decimals !== undefined) {
            mintInfos.set(mintAddress, decimals);
          }
        }
      } catch (error) {
        console.error(`Error fetching mint info for ${mintAddress}:`, error);
      }
    }

    for (const account of accounts) {
      try {
        const parsedData = account.account.data.parsed;
        const info = parsedData.info;

        // Only include accounts with positive balance
        if (parseFloat(info.tokenAmount.uiAmountString) > 0) {
          const token = {
            mint: info.mint,
            balance: parseFloat(info.tokenAmount.uiAmountString),
            symbol: info.tokenAmount.symbol || undefined,
            name: undefined, // We'll try to get this from Jupiter API
            decimals: mintInfos.get(info.mint) || 9 // Default to 9 decimals
          };

          // Try to get token name and decimals from Jupiter API
          try {
            const jupiterResponse = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${info.mint}`);
            if (jupiterResponse.ok) {
              const jupiterData = await jupiterResponse.json() as any[];
              if (jupiterData.length > 0) {
                token.name = jupiterData[0].name;
                token.symbol = jupiterData[0].symbol; // Override with Jupiter data if available
                // Always prefer Jupiter decimals over RPC if Jupiter has them
                if (jupiterData[0].decimals !== undefined) {
                  const jupiterDecimals = jupiterData[0].decimals;
                  if (token.decimals !== jupiterDecimals) {
                    token.decimals = jupiterDecimals;
                  }
                }
              }
            }
          } catch (jupiterError) {
            console.error('Error fetching token name:', jupiterError);
          }

          tokens.push(token);
        }
      } catch (parseError) {
        // Skip accounts we can't parse
        continue;
      }
    }

    return tokens;
  } catch (error) {
    console.error('Error fetching token balances:', error);
    // Return empty array on error to avoid breaking the flow
    return [];
  }
}

// Express route handlers
import { Request, Response } from 'express';

export async function getBalances(req: Request, res: Response) {
  try {
    const { publicKey } = req.params;

    if (!publicKey) {
      return res.status(400).json({ error: 'publicKey is required' });
    }

    console.log(`💰 Fetching balances for: ${publicKey}`);

    const [solBalance, tokenBalances] = await Promise.all([
      getSolBalance(publicKey),
      getTokenBalances(publicKey)
    ]);

    res.json({
      solBalance,
      tokenBalances
    });
  } catch (error) {
    console.error('Error fetching balances:', error);
    res.status(500).json({ error: 'Failed to fetch balances' });
  }
}

export async function getTokenBalanceEndpoint(req: Request, res: Response) {
  try {
    const { publicKey, tokenMint } = req.body;

    if (!publicKey || !tokenMint) {
      return res.status(400).json({ error: 'Missing required parameters: publicKey and tokenMint' });
    }

    console.log(`💰 Fetching balance for token ${tokenMint} in wallet ${publicKey}`);

    const balanceData = await getTokenBalance(publicKey, tokenMint);

    if (balanceData === null) {
      return res.status(500).json({ error: 'Failed to fetch token balance' });
    }

    res.json(balanceData);
  } catch (error) {
    console.error('Error fetching token balance:', error);
    res.status(500).json({ error: 'Failed to fetch token balance' });
  }
}
