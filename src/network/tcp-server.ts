/**
 * TCP Server implementation
 *
 * Professional TCP server using Node.js net module
 * Manages client connections, frames, and protocol handling
 */

import { createServer, Server as NetServer, Socket } from 'node:net';
import { EventEmitter } from 'node:events';
import { Logger } from '../logging/logger.js';
import { Connection } from './connection.js';
import { ConnectionManager } from './connection-manager.js';
import type { NetworkServerConfig } from './network-config.js';
import { validateNetworkConfig } from './network-config.js';
import {
  ServerAlreadyStartedError,
  ServerStartupFailedError,
} from './network-errors.js';
import { tryDecodeFrame } from '../protocol/index.js';
import { PROTOCOL_CONSTANTS } from '../protocol/constants.js';

/**
 * TCP Server state
 */
type ServerState = 'CREATED' | 'STARTING' | 'RUNNING' | 'STOPPING' | 'STOPPED';

/**
 * Request frame event
 */
export interface RequestFrameEvent {
  connectionId: string;
  frameData: Buffer;
}

/**
 * TCP Server implementation
 */
export class TcpServer extends EventEmitter {
  private config: NetworkServerConfig;
  private server: NetServer | null = null;
  private state: ServerState = 'CREATED';
  private connectionManager: ConnectionManager;
  private logger: Logger;
  private connectionBuffers: Map<string, Buffer> = new Map();
  private startTime: Date | null = null;

  constructor(config: Partial<NetworkServerConfig> = {}, logger?: Logger) {
    super();

    this.config = validateNetworkConfig(config);
    this.logger = logger ?? new Logger('INFO', { component: 'TcpServer' });
    this.connectionManager = new ConnectionManager(this.config.maxConnections);
  }

  /**
   * Get current state
   */
  getState(): ServerState {
    return this.state;
  }

  /**
   * Check if server is running
   */
  isRunning(): boolean {
    return this.state === 'RUNNING';
  }

  /**
   * Get configuration
   */
  getConfig(): Readonly<NetworkServerConfig> {
    return this.config;
  }

  /**
   * Get connection manager
   */
  getConnectionManager(): ConnectionManager {
    return this.connectionManager;
  }

  /**
   * Get actual listening port (useful when configured port is 0)
   */
  getListeningPort(): number {
    if (!this.server || !this.server.listening) {
      return 0;
    }

    const address = this.server.address();
    if (address && typeof address !== 'string') {
      return address.port;
    }

    return 0;
  }

  /**
   * Get actual listening address
   */
  getListeningAddress(): string {
    if (!this.server || !this.server.listening) {
      return '';
    }

    const address = this.server.address();
    if (typeof address === 'string') {
      return address; // Unix socket
    }

    return address ? `${address.address}:${address.port}` : '';
  }

  /**
   * Get uptime in milliseconds
   */
  getUptimeMs(): number {
    if (!this.startTime) return 0;
    return Date.now() - this.startTime.getTime();
  }

  /**
   * Start the TCP server
   */
  async start(): Promise<void> {
    if (this.state !== 'CREATED') {
      throw new ServerAlreadyStartedError();
    }

    this.state = 'STARTING';

    try {
      await this.internalStart();
      this.state = 'RUNNING';
      this.startTime = new Date();

      this.logger.info('TCP server started', {
        host: this.config.host,
        port: this.getListeningPort(),
        maxConnections: this.config.maxConnections,
      });

      this.emit('started');
    } catch (error) {
      this.state = 'STOPPED';

      const message = error instanceof Error ? error.message : String(error);
      this.logger.error('TCP server startup failed', { error: message }, error instanceof Error ? error : undefined);

      throw new ServerStartupFailedError(message, {}, error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Stop the TCP server gracefully
   */
  async stop(): Promise<void> {
    if (this.state === 'STOPPED' || this.state === 'CREATED') {
      return; // Already stopped
    }

    this.state = 'STOPPING';

    try {
      // Close all connections
      this.connectionManager.closeAllConnections();

      // Close server
      if (this.server) {
        await new Promise<void>((resolve, reject) => {
          this.server!.close((err) => {
            if (err) reject(err);
            else resolve();
          });
        });
      }

      // Clear connection buffers
      this.connectionBuffers.clear();

      this.state = 'STOPPED';

      this.logger.info('TCP server stopped');
      this.emit('stopped');
    } catch (error) {
      this.state = 'STOPPED';

      const message = error instanceof Error ? error.message : String(error);
      this.logger.error('Error stopping TCP server', { error: message }, error instanceof Error ? error : undefined);

      throw error;
    }
  }

  /**
   * Internal server startup implementation
   */
  private async internalStart(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.server = createServer({
        allowHalfOpen: this.config.allowHalfOpen,
      });

      // Handle new connections
      this.server.on('connection', (socket: Socket) => {
        this.handleNewConnection(socket);
      });

      // Handle server errors
      this.server.on('error', (error: Error) => {
        this.logger.error('TCP server error', {}, error);
        this.emit('error', error);
        reject(error);
      });

      // Handle server close
      this.server.on('close', () => {
        this.logger.debug('TCP server closed');
      });

      // Start listening
      try {
        this.server.listen(
          {
            host: this.config.host,
            port: this.config.port,
          },
          () => {
            resolve();
          }
        );
      } catch (error) {
        reject(error);
      }

      // Timeout for startup
      const startupTimeout = setTimeout(() => {
        reject(new Error('Server startup timeout'));
      }, 5000);

      this.server.once('listening', () => {
        clearTimeout(startupTimeout);
      });
    });
  }

  /**
   * Handle a new client connection
   */
  private handleNewConnection(socket: Socket): void {
    // Check connection limit
    if (this.connectionManager.isAtCapacity()) {
      this.logger.warn('Connection limit reached, rejecting connection', {
        remoteAddress: socket.remoteAddress,
      });

      socket.destroy();
      return;
    }

    // Create connection
    const connection = new Connection(socket);
    const connectionId = connection.getId();

    try {
      this.connectionManager.registerConnection(connection);
      this.connectionBuffers.set(connectionId, Buffer.alloc(0));

      this.logger.debug('New connection', {
        connectionId,
        remoteAddress: connection.getRemoteAddress(),
        remotePort: connection.getRemotePort(),
      });

      this.emit('connection', connection);
    } catch (error) {
      this.logger.error('Failed to register connection', { connectionId }, error instanceof Error ? error : undefined);

      socket.destroy();
      return;
    }

    // Set socket timeout
    if (this.config.socketTimeoutMs > 0) {
      socket.setTimeout(this.config.socketTimeoutMs, () => {
        this.logger.warn('Socket timeout', { connectionId });
        connection.destroy(new Error('Socket timeout'));
      });
    }

    // Handle incoming data
    socket.on('data', (chunk: Buffer) => {
      try {
        this.handleSocketData(connection, chunk);
      } catch (error) {
        this.logger.error('Error handling socket data', { connectionId }, error instanceof Error ? error : undefined);

        connection.destroy(error instanceof Error ? error : new Error(String(error)));
      }
    });

    // Handle socket errors
    socket.on('error', (error: Error) => {
      this.logger.debug('Socket error', { connectionId, error: error.message });
      this.emit('socket-error', connection, error);
    });

    // Handle socket close
    socket.on('close', () => {
      this.logger.debug('Connection closed', { connectionId });

      this.connectionManager.unregisterConnection(connectionId);
      this.connectionBuffers.delete(connectionId);

      this.emit('connection-closed', connection);
    });

    // Handle socket end
    socket.on('end', () => {
      this.logger.debug('Connection ended', { connectionId });
    });
  }

  /**
   * Handle incoming socket data
   * Accumulates data and emits frame events when complete frames are available
   */
  private handleSocketData(connection: Connection, chunk: Buffer): void {
    const connectionId = connection.getId();

    // Get accumulated buffer for this connection
    let buffer = this.connectionBuffers.get(connectionId) || Buffer.alloc(0);

    // Append new data
    buffer = Buffer.concat([buffer, chunk], buffer.length + chunk.length);

    // Check total size doesn't exceed sanity limit
    if (buffer.length > PROTOCOL_CONSTANTS.MAX_FRAME_SIZE * 2) {
      throw new Error('Connection buffer size exceeded');
    }

    // Try to decode frames
    let offset = 0;

    while (offset < buffer.length) {
      try {
        const result = tryDecodeFrame(buffer, offset);

        if (!result.isComplete) {
          // Incomplete frame, wait for more data
          this.connectionBuffers.set(connectionId, buffer.subarray(offset));
          connection.recordBytesReceived(chunk.length);
          return;
        }

        // We have a complete frame
        this.emit('frame', {
          connectionId,
          frameData: result.frameData,
        } as RequestFrameEvent);

        connection.recordRequest();
        connection.recordBytesReceived(result.totalBytesNeeded);

        offset += result.totalBytesNeeded;
      } catch (error) {
        // Protocol error
        this.logger.warn('Protocol error decoding frame', {
          connectionId,
          error: error instanceof Error ? error.message : String(error),
        });

        connection.destroy(error instanceof Error ? error : new Error(String(error)));
        return;
      }
    }

    // Clear buffer if all frames were processed
    if (offset >= buffer.length) {
      this.connectionBuffers.delete(connectionId);
    }
  }

  /**
   * Send response to connection
   */
  sendResponse(connectionId: string, responseData: Buffer): boolean {
    const connection = this.connectionManager.getConnection(connectionId);

    if (!connection || !connection.isOpen()) {
      return false;
    }

    try {
      return connection.write(responseData);
    } catch (error) {
      this.logger.error('Error sending response', { connectionId }, error instanceof Error ? error : undefined);

      return false;
    }
  }

  /**
   * Close a specific connection
   */
  closeConnection(connectionId: string): void {
    const connection = this.connectionManager.getConnection(connectionId);

    if (connection) {
      connection.close();
    }
  }

  /**
   * Get server summary for monitoring
   */
  getSummary(): Record<string, unknown> {
    return {
      state: this.state,
      isRunning: this.isRunning(),
      listeningAddress: this.getListeningAddress(),
      uptimeMs: this.getUptimeMs(),
      config: this.config,
      connections: this.connectionManager.getSummary(),
    };
  }
}
