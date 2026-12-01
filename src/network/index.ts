/**
 * Network layer public exports
 *
 * TCP server and connection management
 */

// Configuration
export { type NetworkServerConfig, validateNetworkConfig, getDefaultNetworkConfig } from './network-config.js';

// Errors
export {
  NETWORK_ERROR_CODES,
  type NetworkErrorCode,
  NetworkError,
  ServerAlreadyStartedError,
  ServerNotStartedError,
  ServerStartupFailedError,
  ConnectionLimitExceededError,
  InvalidNetworkConfigError,
  SocketError,
  isNetworkError,
} from './network-errors.js';

// Connection
export { Connection, type ConnectionState } from './connection.js';

// Connection Manager
export { ConnectionManager } from './connection-manager.js';

// TCP Server
export { TcpServer, type RequestFrameEvent } from './tcp-server.js';
