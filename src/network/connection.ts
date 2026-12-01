/**
 * Network connection abstraction
 *
 * Represents a single client connection to the TCP server
 */

import type { Socket } from 'node:net';
import { randomBytes } from 'node:crypto';


/**
 * Connection state
 */
export type ConnectionState = 'OPEN' | 'CLOSING' | 'CLOSED' | 'ERROR';

/**
 * Single client connection
 */
export class Connection {
  private readonly id: string;
  private readonly socket: Socket;
  private state: ConnectionState = 'OPEN';
  private readonly createdAt: Date = new Date();
  private lastActivityAt: Date = new Date();
  private remoteAddress: string;
  private remotePort: number;
  private bytesReceived: number = 0;
  private bytesSent: number = 0;
  private requestCount: number = 0;

  constructor(socket: Socket) {
    this.socket = socket;
    this.id = generateConnectionId();
    this.remoteAddress = socket.remoteAddress ?? 'unknown';
    this.remotePort = socket.remotePort ?? 0;

    // Track activity
    socket.on('data', () => {
      this.updateActivity();
    });
  }

  /**
   * Get connection ID
   */
  getId(): string {
    return this.id;
  }

  /**
   * Get underlying socket
   */
  getSocket(): Socket {
    return this.socket;
  }

  /**
   * Get connection state
   */
  getState(): ConnectionState {
    return this.state;
  }

  /**
   * Check if connection is open
   */
  isOpen(): boolean {
    return this.state === 'OPEN' && !this.socket.destroyed;
  }

  /**
   * Get creation timestamp
   */
  getCreatedAt(): Date {
    return new Date(this.createdAt);
  }

  /**
   * Get last activity timestamp
   */
  getLastActivityAt(): Date {
    return new Date(this.lastActivityAt);
  }

  /**
   * Get remote peer address
   */
  getRemoteAddress(): string {
    return this.remoteAddress;
  }

  /**
   * Get remote peer port
   */
  getRemotePort(): number {
    return this.remotePort;
  }

  /**
   * Get connection duration in milliseconds
   */
  getDurationMs(): number {
    return Date.now() - this.createdAt.getTime();
  }

  /**
   * Get idle time in milliseconds
   */
  getIdleTimeMs(): number {
    return Date.now() - this.lastActivityAt.getTime();
  }

  /**
   * Get total bytes received
   */
  getBytesReceived(): number {
    return this.bytesReceived;
  }

  /**
   * Get total bytes sent
   */
  getBytesSent(): number {
    return this.bytesSent;
  }

  /**
   * Get request count
   */
  getRequestCount(): number {
    return this.requestCount;
  }

  /**
   * Update activity timestamp (called when data received/sent)
   */
  updateActivity(): void {
    this.lastActivityAt = new Date();
  }

  /**
   * Record bytes received
   */
  recordBytesReceived(count: number): void {
    this.bytesReceived += count;
    this.updateActivity();
  }

  /**
   * Record bytes sent
   */
  recordBytesSent(count: number): void {
    this.bytesSent += count;
    this.updateActivity();
  }

  /**
   * Record request processed
   */
  recordRequest(): void {
    this.requestCount++;
    this.updateActivity();
  }

  /**
   * Write data to socket
   * Returns false if write buffer is full (backpressure)
   */
  write(data: Buffer | Uint8Array): boolean {
    if (!this.isOpen()) {
      return false;
    }

    try {
      const canContinue = this.socket.write(data);
      this.recordBytesSent(data.length);
      return canContinue;
    } catch {
      this.state = 'ERROR';
      return false;
    }
  }

  /**
   * Close connection gracefully
   */
  close(): void {
    if (this.state === 'CLOSED') {
      return; // Already closed
    }

    this.state = 'CLOSING';

    if (!this.socket.destroyed) {
      this.socket.end();
    }

    this.state = 'CLOSED';
  }

  /**
   * Destroy connection immediately
   */
  destroy(error?: Error): void {
    if (this.state === 'CLOSED') {
      return; // Already closed
    }

    if (error) {
      this.state = 'ERROR';
    }

    if (!this.socket.destroyed) {
      this.socket.destroy(error);
    }

    this.state = 'CLOSED';
  }

  /**
   * Get connection summary
   */
  getSummary(): Record<string, unknown> {
    return {
      id: this.id,
      state: this.state,
      remoteAddress: this.remoteAddress,
      remotePort: this.remotePort,
      durationMs: this.getDurationMs(),
      idleTimeMs: this.getIdleTimeMs(),
      bytesReceived: this.bytesReceived,
      bytesSent: this.bytesSent,
      requestCount: this.requestCount,
    };
  }
}

/**
 * Generate unique connection ID
 */
function generateConnectionId(): string {
  // Create a hex string from random bytes
  const randomPart = randomBytes(8).toString('hex');
  const timestamp = Date.now().toString(16);
  return `conn-${timestamp}-${randomPart}`;
}
