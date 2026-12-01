/**
 * Network-level errors
 *
 * These errors represent TCP/connection-level failures
 */

import { BaseError } from '../errors/base-error.js';

/**
 * Error codes for network-level errors
 */
export const NETWORK_ERROR_CODES = {
  // Server errors
  SERVER_ALREADY_STARTED: 'NET_ERR_001',
  SERVER_NOT_STARTED: 'NET_ERR_002',
  SERVER_STARTUP_FAILED: 'NET_ERR_003',
  SERVER_SHUTDOWN_FAILED: 'NET_ERR_004',
  SERVER_LISTEN_ERROR: 'NET_ERR_005',

  // Connection errors
  CONNECTION_REFUSED: 'NET_ERR_006',
  CONNECTION_RESET: 'NET_ERR_007',
  CONNECTION_TIMEOUT: 'NET_ERR_008',
  CONNECTION_LIMIT_EXCEEDED: 'NET_ERR_009',
  INVALID_CONNECTION_STATE: 'NET_ERR_010',

  // Socket errors
  SOCKET_ERROR: 'NET_ERR_011',
  SOCKET_DESTROYED: 'NET_ERR_012',
  SOCKET_WRITE_ERROR: 'NET_ERR_013',
  SOCKET_READ_ERROR: 'NET_ERR_014',

  // Port/Host errors
  INVALID_PORT: 'NET_ERR_015',
  INVALID_HOST: 'NET_ERR_016',
  PORT_ALREADY_IN_USE: 'NET_ERR_017',

  // Configuration errors
  INVALID_NETWORK_CONFIG: 'NET_ERR_018',
} as const;

export type NetworkErrorCode = typeof NETWORK_ERROR_CODES[keyof typeof NETWORK_ERROR_CODES];

/**
 * Base network error
 */
export class NetworkError extends BaseError {
  constructor(
    message: string,
    code: NetworkErrorCode,
    context: Record<string, unknown> = {},
    cause?: Error
  ) {
    super(message, code, 'operational', context, cause);
    Object.setPrototypeOf(this, NetworkError.prototype);
  }
}

/**
 * Server already started error
 */
export class ServerAlreadyStartedError extends NetworkError {
  constructor(cause?: Error) {
    super(
      'Server is already started',
      NETWORK_ERROR_CODES.SERVER_ALREADY_STARTED,
      {},
      cause
    );
    Object.setPrototypeOf(this, ServerAlreadyStartedError.prototype);
  }
}

/**
 * Server not started error
 */
export class ServerNotStartedError extends NetworkError {
  constructor(cause?: Error) {
    super(
      'Server has not been started',
      NETWORK_ERROR_CODES.SERVER_NOT_STARTED,
      {},
      cause
    );
    Object.setPrototypeOf(this, ServerNotStartedError.prototype);
  }
}

/**
 * Server startup failed error
 */
export class ServerStartupFailedError extends NetworkError {
  constructor(message: string, context: Record<string, unknown> = {}, cause?: Error) {
    super(message, NETWORK_ERROR_CODES.SERVER_STARTUP_FAILED, context, cause);
    Object.setPrototypeOf(this, ServerStartupFailedError.prototype);
  }
}

/**
 * Connection limit exceeded error
 */
export class ConnectionLimitExceededError extends NetworkError {
  constructor(currentCount: number, maxAllowed: number, cause?: Error) {
    super(
      `Connection limit exceeded: ${currentCount} >= ${maxAllowed}`,
      NETWORK_ERROR_CODES.CONNECTION_LIMIT_EXCEEDED,
      { currentCount, maxAllowed },
      cause
    );
    Object.setPrototypeOf(this, ConnectionLimitExceededError.prototype);
  }
}

/**
 * Invalid network configuration error
 */
export class InvalidNetworkConfigError extends NetworkError {
  constructor(message: string, context: Record<string, unknown> = {}, cause?: Error) {
    super(message, NETWORK_ERROR_CODES.INVALID_NETWORK_CONFIG, context, cause);
    Object.setPrototypeOf(this, InvalidNetworkConfigError.prototype);
  }
}

/**
 * Socket error
 */
export class SocketError extends NetworkError {
  constructor(operation: string, context: Record<string, unknown> = {}, cause?: Error) {
    super(
      `Socket error during ${operation}`,
      NETWORK_ERROR_CODES.SOCKET_ERROR,
      { operation, ...context },
      cause
    );
    Object.setPrototypeOf(this, SocketError.prototype);
  }
}

/**
 * Type guard to check if error is network error
 */
export function isNetworkError(error: unknown): error is NetworkError {
  return error instanceof NetworkError;
}
