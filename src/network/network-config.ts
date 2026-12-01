/**
 * Network configuration
 *
 * Configuration for TCP server and connections
 */

import { InvalidNetworkConfigError } from './network-errors.js';
import { CONNECTION_CONSTANTS } from '../protocol/constants.js';

/**
 * Network server configuration
 */
export interface NetworkServerConfig {
  // TCP host to bind to
  host: string;

  // TCP port to bind to (0 = auto-select OS port)
  port: number;

  // Maximum concurrent connections
  maxConnections: number;

  // Socket timeout in milliseconds
  socketTimeoutMs: number;

  // Allow half-open connections (SO_LINGER)
  allowHalfOpen: boolean;
}

/**
 * Validate and normalize network config
 */
export function validateNetworkConfig(config: Partial<NetworkServerConfig>): NetworkServerConfig {
  const host = config.host ?? '0.0.0.0';
  const port = config.port ?? 9092;
  const maxConnections = config.maxConnections ?? CONNECTION_CONSTANTS.DEFAULT_MAX_CONNECTIONS;
  const socketTimeoutMs = config.socketTimeoutMs ?? CONNECTION_CONSTANTS.DEFAULT_SOCKET_TIMEOUT_MS;
  const allowHalfOpen = config.allowHalfOpen ?? false;

  // Validate host
  if (typeof host !== 'string' || host.length === 0) {
    throw new InvalidNetworkConfigError('Host must be a non-empty string', { host });
  }

  // Validate port
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new InvalidNetworkConfigError(`Port must be an integer between 0 and 65535, got ${port}`, { port });
  }

  // Validate maxConnections
  if (!Number.isInteger(maxConnections) || maxConnections < 1) {
    throw new InvalidNetworkConfigError(`Max connections must be a positive integer, got ${maxConnections}`, {
      maxConnections,
    });
  }

  if (maxConnections > 1000000) {
    throw new InvalidNetworkConfigError(`Max connections cannot exceed 1,000,000, got ${maxConnections}`, {
      maxConnections,
    });
  }

  // Validate socketTimeoutMs
  if (!Number.isInteger(socketTimeoutMs) || socketTimeoutMs < 0) {
    throw new InvalidNetworkConfigError(`Socket timeout must be a non-negative integer (ms), got ${socketTimeoutMs}`, {
      socketTimeoutMs,
    });
  }

  if (socketTimeoutMs > 24 * 60 * 60 * 1000) {
    // 24 hours
    throw new InvalidNetworkConfigError(`Socket timeout cannot exceed 24 hours, got ${socketTimeoutMs}ms`, {
      socketTimeoutMs,
    });
  }

  return {
    host,
    port,
    maxConnections,
    socketTimeoutMs,
    allowHalfOpen,
  };
}

/**
 * Get default network config
 */
export function getDefaultNetworkConfig(): NetworkServerConfig {
  return validateNetworkConfig({});
}
