/**
 * Network Replication - Broker-to-broker communication
 *
 * Phase 9: Advanced Replication & Recovery
 */

import type {
  ReplicaIdentity,
  ReplicationRequest,
  ReplicationResponse,
} from './replication-protocol.js';
import {
  ReplicationError,
  validateReplicationRequest,
  validateReplicationResponse,
  REPLICATION_ERROR_CODES,
} from './replication-protocol.js';
import type { StorageRecord } from '../storage/index.js';
import net from 'net';

/**
 * Network Replication Client - Connect to other brokers
 */
export class NetworkReplicationClient {
  private replica: ReplicaIdentity;
  private socket: net.Socket | null;
  private timeoutMs: number;
  private retryCount: number;
  private maxRetries: number;
  private requestTimeout: NodeJS.Timeout | null;

  constructor(replica: ReplicaIdentity, timeoutMs: number = 5000, maxRetries: number = 3) {
    this.replica = replica;
    this.socket = null;
    this.timeoutMs = timeoutMs;
    this.retryCount = 0;
    this.maxRetries = maxRetries;
    this.requestTimeout = null;
  }

  /**
   * Connect karo replica broker ko
   */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = net.createConnection(this.replica.port, this.replica.host);

      const timeout = setTimeout(() => {
        this.socket?.destroy();
        reject(new ReplicationError('Connection timeout', REPLICATION_ERROR_CODES.TIMEOUT));
      }, this.timeoutMs);

      this.socket.on('connect', () => {
        clearTimeout(timeout);
        this.retryCount = 0;
        resolve();
      });

      this.socket.on('error', (error) => {
        clearTimeout(timeout);
        reject(new ReplicationError('Connection failed', REPLICATION_ERROR_CODES.NETWORK_ERROR, { error }));
      });
    });
  }

  /**
   * Send replication request
   */
  async sendReplicationRequest(request: ReplicationRequest): Promise<ReplicationResponse> {
    if (!validateReplicationRequest(request)) {
      throw new ReplicationError('Invalid replication request', REPLICATION_ERROR_CODES.UNKNOWN_ERROR);
    }

    if (!this.socket) {
      await this.connect();
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.socket?.destroy();
        this.socket = null;
        reject(new ReplicationError('Request timeout', REPLICATION_ERROR_CODES.TIMEOUT));
      }, this.timeoutMs);

      try {
        const payload = JSON.stringify(request);
        const buffer = Buffer.from(payload, 'utf8');

        // Send with length prefix (4 bytes)
        const lengthBuffer = Buffer.allocUnsafe(4);
        lengthBuffer.writeUInt32BE(buffer.length, 0);

        this.socket!.write(lengthBuffer);
        this.socket!.write(buffer);

        // Listen for response
        const onData = (data: Buffer) => {
          clearTimeout(timeout);
          this.socket!.removeListener('data', onData);

          try {
            const response = JSON.parse(data.toString('utf8'));
            if (validateReplicationResponse(response)) {
              resolve(response);
            } else {
              reject(new ReplicationError('Invalid response', REPLICATION_ERROR_CODES.UNKNOWN_ERROR));
            }
          } catch (error) {
            reject(error);
          }
        };

        this.socket!.on('data', onData);
      } catch (error) {
        clearTimeout(timeout);
        reject(error);
      }
    });
  }

  /**
   * Fetch records from replica broker
   */
  async fetchRecords(
    topicName: string,
    partitionId: number,
    fromOffset: number,
    maxBytes: number,
    leaderEpoch: number,
    replicaId: number,
    correlationId: number
  ): Promise<{ records: StorageRecord[]; endOffset: number; highWatermark: number }> {
    const request: ReplicationRequest = {
      type: 'FETCH',
      correlationId,
      replicaId,
      leaderEpoch,
      topicName,
      partitionId,
      fromOffset,
      maxBytes,
      timestamp: Date.now(),
    };

    try {
      const response = await this.sendReplicationRequest(request);

      if (response.status !== 'SUCCESS') {
        throw new ReplicationError(
          `Fetch failed: ${response.status}`,
          REPLICATION_ERROR_CODES.NOT_LEADER,
          { response }
        );
      }

      return {
        records: [], // Would be populated from response body
        endOffset: response.endOffset,
        highWatermark: response.highWatermark,
      };
    } catch (error) {
      this.retryCount++;
      if (this.retryCount >= this.maxRetries) {
        throw error;
      }
      // Retry with exponential backoff
      await new Promise((resolve) => setTimeout(resolve, Math.pow(2, this.retryCount) * 100));
      return this.fetchRecords(topicName, partitionId, fromOffset, maxBytes, leaderEpoch, replicaId, correlationId);
    }
  }

  /**
   * Append records to replica
   */
  async appendRecords(
    topicName: string,
    partitionId: number,
    records: StorageRecord[],
    leaderEpoch: number,
    replicaId: number,
    correlationId: number
  ): Promise<{ endOffset: number; highWatermark: number }> {
    const request: ReplicationRequest = {
      type: 'APPEND',
      correlationId,
      replicaId,
      leaderEpoch,
      topicName,
      partitionId,
      fromOffset: 0,
      maxBytes: 1024 * 1024,
      timestamp: Date.now(),
    };

    try {
      const response = await this.sendReplicationRequest(request);

      if (response.status !== 'SUCCESS') {
        throw new ReplicationError(
          `Append failed: ${response.status}`,
          REPLICATION_ERROR_CODES.NOT_LEADER,
          { response }
        );
      }

      return {
        endOffset: response.endOffset,
        highWatermark: response.highWatermark,
      };
    } catch (error) {
      this.retryCount++;
      if (this.retryCount >= this.maxRetries) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, Math.pow(2, this.retryCount) * 100));
      return this.appendRecords(topicName, partitionId, records, leaderEpoch, replicaId, correlationId);
    }
  }

  /**
   * Sync offset
   */
  async syncOffset(
    topicName: string,
    partitionId: number,
    offset: number,
    leaderEpoch: number,
    replicaId: number,
    correlationId: number
  ): Promise<number> {
    const request: ReplicationRequest = {
      type: 'SYNC_OFFSET',
      correlationId,
      replicaId,
      leaderEpoch,
      topicName,
      partitionId,
      fromOffset: offset,
      maxBytes: 0,
      timestamp: Date.now(),
    };

    const response = await this.sendReplicationRequest(request);

    if (response.status !== 'SUCCESS') {
      throw new ReplicationError('Offset sync failed', REPLICATION_ERROR_CODES.NOT_LEADER);
    }

    return response.endOffset;
  }

  /**
   * Close connection
   */
  close(): void {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    if (this.requestTimeout) {
      clearTimeout(this.requestTimeout);
    }
  }

  /**
   * Check connection
   */
  isConnected(): boolean {
    return this.socket !== null && this.socket.readyState === 'open';
  }

  /**
   * Get retry count
   */
  getRetryCount(): number {
    return this.retryCount;
  }
}

/**
 * Network Replication Server - Accept broker connections
 */
export class NetworkReplicationServer {
  private port: number;
  private server: net.Server | null;
  private requestHandlers: Map<string, (request: ReplicationRequest) => Promise<ReplicationResponse>>;

  constructor(port: number) {
    this.port = port;
    this.server = null;
    this.requestHandlers = new Map();
  }

  /**
   * Register karo request handler
   */
  registerHandler(
    requestType: string,
    handler: (request: ReplicationRequest) => Promise<ReplicationResponse>
  ): void {
    this.requestHandlers.set(requestType, handler);
  }

  /**
   * Start server
   */
  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = net.createServer(async (socket) => {
        socket.on('data', async (data: Buffer) => {
          try {
            const request = JSON.parse(data.toString('utf8'));

            if (!validateReplicationRequest(request)) {
              socket.write(
                JSON.stringify({
                  correlationId: request.correlationId || -1,
                  status: 'FAILURE',
                  leaderEpoch: 0,
                  highWatermark: 0,
                  endOffset: 0,
                  timestamp: Date.now(),
                  error: 'Invalid request',
                })
              );
              return;
            }

            const handler = this.requestHandlers.get(request.type);
            if (!handler) {
              socket.write(
                JSON.stringify({
                  correlationId: request.correlationId,
                  status: 'FAILURE',
                  leaderEpoch: 0,
                  highWatermark: 0,
                  endOffset: 0,
                  timestamp: Date.now(),
                  error: 'No handler for request type',
                })
              );
              return;
            }

            const response = await handler(request);
            socket.write(JSON.stringify(response));
          } catch (error) {
            console.error('Error processing replication request:', error);
            socket.write(
              JSON.stringify({
                correlationId: -1,
                status: 'FAILURE',
                leaderEpoch: 0,
                highWatermark: 0,
                endOffset: 0,
                timestamp: Date.now(),
                error: error instanceof Error ? error.message : String(error),
              })
            );
          }
        });

        socket.on('error', (error) => {
          console.error('Socket error:', error);
        });
      });

      this.server.listen(this.port, () => {
        resolve();
      });

      this.server.on('error', reject);
    });
  }

  /**
   * Stop server
   */
  async stop(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.server) {
        this.server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * Check if server running
   */
  isRunning(): boolean {
    return this.server !== null && this.server.listening;
  }
}
