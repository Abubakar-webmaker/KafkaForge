/**
 * Connection manager
 *
 * Manages all active connections to the server
 */

import { Connection } from './connection.js';
import { ConnectionLimitExceededError } from './network-errors.js';

/**
 * Manages a collection of connections
 */
export class ConnectionManager {
  private readonly maxConnections: number;
  private connections: Map<string, Connection> = new Map();

  constructor(maxConnections: number) {
    if (maxConnections < 1) {
      throw new Error('maxConnections must be at least 1');
    }

    this.maxConnections = maxConnections;
  }

  /**
   * Register a new connection
   * @throws ConnectionLimitExceededError if max connections reached
   */
  registerConnection(connection: Connection): void {
    if (this.connections.size >= this.maxConnections) {
      throw new ConnectionLimitExceededError(this.connections.size, this.maxConnections);
    }

    const id = connection.getId();

    if (this.connections.has(id)) {
      throw new Error(`Connection ${id} is already registered`);
    }

    this.connections.set(id, connection);
  }

  /**
   * Unregister a connection
   * Returns true if connection was registered and removed
   */
  unregisterConnection(connectionId: string): boolean {
    return this.connections.delete(connectionId);
  }

  /**
   * Get a connection by ID
   */
  getConnection(connectionId: string): Connection | undefined {
    return this.connections.get(connectionId);
  }

  /**
   * Get all active connections
   */
  getAllConnections(): Connection[] {
    return Array.from(this.connections.values());
  }

  /**
   * Get current connection count
   */
  getConnectionCount(): number {
    return this.connections.size;
  }

  /**
   * Check if at capacity
   */
  isAtCapacity(): boolean {
    return this.connections.size >= this.maxConnections;
  }

  /**
   * Get capacity
   */
  getMaxConnections(): number {
    return this.maxConnections;
  }

  /**
   * Close all connections gracefully
   */
  closeAllConnections(): void {
    for (const connection of this.connections.values()) {
      try {
        connection.close();
      } catch {
        // Ignore errors during close
      }
    }
  }

  /**
   * Destroy all connections immediately
   */
  destroyAllConnections(reason?: Error): void {
    for (const connection of this.connections.values()) {
      try {
        connection.destroy(reason);
      } catch {
        // Ignore errors during destroy
      }
    }

    // Clear all references
    this.connections.clear();
  }

  /**
   * Get connections by state filter
   */
  getConnectionsByState(state: string): Connection[] {
    return Array.from(this.connections.values()).filter(c => c.getState() === state);
  }

  /**
   * Get connections idle for more than N milliseconds
   */
  getIdleConnections(idleTimeMs: number): Connection[] {
    return Array.from(this.connections.values()).filter(c => c.getIdleTimeMs() > idleTimeMs);
  }

  /**
   * Get summary of all connections
   */
  getSummary(): Record<string, unknown> {
    return {
      count: this.connections.size,
      maxConnections: this.maxConnections,
      atCapacity: this.isAtCapacity(),
      connections: Array.from(this.connections.values()).map(c => c.getSummary()),
    };
  }

  /**
   * Clear all connections (for testing/cleanup)
   */
  clear(): void {
    this.connections.clear();
  }
}
