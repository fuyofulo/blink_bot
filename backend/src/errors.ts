// Error types and user-friendly messages

export enum ErrorType {
  // Wallet/Balance Errors
  INSUFFICIENT_SOL_BALANCE = 'INSUFFICIENT_SOL_BALANCE',
  INSUFFICIENT_TOKEN_BALANCE = 'INSUFFICIENT_TOKEN_BALANCE',
  INVALID_WALLET = 'INVALID_WALLET',

  // Token/Swap Errors
  INVALID_TOKEN_ADDRESS = 'INVALID_TOKEN_ADDRESS',
  TOKEN_NOT_FOUND = 'TOKEN_NOT_FOUND',
  SWAP_QUOTE_FAILED = 'SWAP_QUOTE_FAILED',
  SWAP_TRANSACTION_FAILED = 'SWAP_TRANSACTION_FAILED',
  SWAP_EXECUTION_FAILED = 'SWAP_EXECUTION_FAILED',

  // Network/API Errors
  NETWORK_ERROR = 'NETWORK_ERROR',
  API_UNAVAILABLE = 'API_UNAVAILABLE',
  RPC_ERROR = 'RPC_ERROR',

  // Validation Errors
  INVALID_AMOUNT = 'INVALID_AMOUNT',
  INVALID_INPUT = 'INVALID_INPUT',

  // Generic Errors
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE'
}

export interface AppError {
  type: ErrorType;
  message: string;
  userMessage: string;
  originalError?: Error;
  details?: any;
}

// Error definitions with user-friendly messages
export const ErrorDefinitions: Record<ErrorType, { userMessage: string; message: string }> = {
  [ErrorType.INSUFFICIENT_SOL_BALANCE]: {
    message: 'Wallet has insufficient SOL balance for transaction',
    userMessage: '❌ Insufficient SOL balance. You need SOL to pay for transaction fees and swaps.'
  },
  [ErrorType.INSUFFICIENT_TOKEN_BALANCE]: {
    message: 'Wallet has insufficient token balance for swap',
    userMessage: '❌ Insufficient token balance. Check your token holdings.'
  },
  [ErrorType.INVALID_WALLET]: {
    message: 'Invalid or uninitialized wallet',
    userMessage: '❌ Invalid wallet. Please restart the bot to create a new wallet.'
  },
  [ErrorType.INVALID_TOKEN_ADDRESS]: {
    message: 'Invalid token address provided',
    userMessage: '❌ Invalid token address. Please check and try again.'
  },
  [ErrorType.TOKEN_NOT_FOUND]: {
    message: 'Token not found or does not exist',
    userMessage: '❌ Token not found. Please verify the token address.'
  },
  [ErrorType.SWAP_QUOTE_FAILED]: {
    message: 'Failed to get swap quote from Jupiter',
    userMessage: '❌ Unable to get swap quote. The token may not be tradable or service is temporarily unavailable.'
  },
  [ErrorType.SWAP_TRANSACTION_FAILED]: {
    message: 'Failed to build swap transaction',
    userMessage: '❌ Failed to prepare swap transaction. Please try again.'
  },
  [ErrorType.SWAP_EXECUTION_FAILED]: {
    message: 'Swap transaction execution failed',
    userMessage: '❌ Swap failed. Please check your balances and try again.'
  },
  [ErrorType.NETWORK_ERROR]: {
    message: 'Network connectivity error',
    userMessage: '❌ Network error. Please check your internet connection and try again.'
  },
  [ErrorType.API_UNAVAILABLE]: {
    message: 'External API service unavailable',
    userMessage: '❌ Service temporarily unavailable. Please try again in a few minutes.'
  },
  [ErrorType.RPC_ERROR]: {
    message: 'Solana RPC error',
    userMessage: '❌ Blockchain network error. Please try again later.'
  },
  [ErrorType.INVALID_AMOUNT]: {
    message: 'Invalid amount provided',
    userMessage: '❌ Invalid amount. Please enter a positive number.'
  },
  [ErrorType.INVALID_INPUT]: {
    message: 'Invalid input format',
    userMessage: '❌ Invalid input. Please check your input and try again.'
  },
  [ErrorType.UNKNOWN_ERROR]: {
    message: 'Unknown error occurred',
    userMessage: '❌ An unexpected error occurred. Please try again.'
  },
  [ErrorType.SERVICE_UNAVAILABLE]: {
    message: 'Service temporarily unavailable',
    userMessage: '❌ Service is temporarily unavailable. Please try again later.'
  }
};

// Error parsing and classification functions
export function parseRPCError(errorMessage: string): ErrorType {
  const lowerMessage = errorMessage.toLowerCase();

  if (lowerMessage.includes('attempt to debit an account but found no record of a prior credit')) {
    return ErrorType.INSUFFICIENT_SOL_BALANCE;
  }

  if (lowerMessage.includes('insufficient funds')) {
    return ErrorType.INSUFFICIENT_SOL_BALANCE;
  }

  if (lowerMessage.includes('account not found') || lowerMessage.includes('invalid account')) {
    return ErrorType.INVALID_WALLET;
  }

  if (lowerMessage.includes('simulation failed')) {
    return ErrorType.SWAP_EXECUTION_FAILED;
  }

  return ErrorType.RPC_ERROR;
}

export function parseNetworkError(error: Error): ErrorType {
  if (error.message.includes('ECONNREFUSED') ||
      error.message.includes('ENOTFOUND') ||
      error.message.includes('ConnectionRefused')) {
    return ErrorType.NETWORK_ERROR;
  }

  if (error.message.includes('timeout') || error.message.includes('TimeoutError')) {
    return ErrorType.API_UNAVAILABLE;
  }

  return ErrorType.UNKNOWN_ERROR;
}

export function createError(
  type: ErrorType,
  originalError?: Error,
  details?: any
): AppError {
  const definition = ErrorDefinitions[type];

  return {
    type,
    message: definition.message,
    userMessage: definition.userMessage,
    originalError,
    details
  };
}

export function createErrorFromException(error: any): AppError {
  // Handle different error types
  if (error instanceof Error) {
    // Check if it's an RPC error with specific message
    if (error.message.includes('RPC Error:')) {
      const rpcErrorType = parseRPCError(error.message);
      return createError(rpcErrorType, error);
    }

    // Check if it's a network error
    const networkErrorType = parseNetworkError(error);
    if (networkErrorType !== ErrorType.UNKNOWN_ERROR) {
      return createError(networkErrorType, error);
    }
  }

  // Handle string errors
  if (typeof error === 'string') {
    const rpcErrorType = parseRPCError(error);
    if (rpcErrorType !== ErrorType.RPC_ERROR) {
      return createError(rpcErrorType, new Error(error));
    }
  }

  // Default to unknown error
  return createError(
    ErrorType.UNKNOWN_ERROR,
    error instanceof Error ? error : new Error(String(error))
  );
}
