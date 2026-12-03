/**
 * Resource Limiter - Manage resource limits and backpressure
 *
 * Phase 10: Performance, Security & Advanced Features
 */

import type { RequestLimits } from '../security/security-types.js';
import { DEFAULT_REQUEST_LIMITS } from '../security/security-types.js';

/**
 * Resource quota state
 */
export interface ResourceQuota {
  topicName?: string;
  clientId?: string;
  produceBytesPerSecond: number;
  consumeBytesPerSecond: number;
  requestsPerSecond: number;
}

/**
 * Resource usage
 */
export interface ResourceUsage {
  bytesProduced: number;
  bytesConsumed: number;
  requestsIn: number;
  connectionCount: number;
  memoryUsed: number;
  timestamp: number;
}

/**
 * Resource Limiter - Enforce limits and quotas
 */
export class ResourceLimiter {
  private limits: RequestLimits;
  private quotas: Map<string, ResourceQuota>;
  private usage: Map<string, ResourceUsage>;
  private windowSize: number;
  private lastReset: number;

  constructor(limits: Partial<RequestLimits> = {}) {
    this.limits = { ...DEFAULT_REQUEST_LIMITS, ...limits };
    this.quotas = new Map();
    this.usage = new Map();
    this.windowSize = 1000; // 1 second window
    this.lastReset = Date.now();
  }

  /**
   * Set quota for resource
   */
  setQuota(key: string, quota: ResourceQuota): void {
    this.quotas.set(key, quota);
  }

  /**
   * Check if request size allowed
   */
  checkRequestSize(size: number): boolean {
    return size <= this.limits.maxRequestSize;
  }

  /**
   * Check if message size allowed
   */
  checkMessageSize(size: number): boolean {
    return size <= this.limits.maxMessageSize;
  }

  /**
   * Check if batch size allowed
   */
  checkBatchSize(count: number): boolean {
    return count <= this.limits.maxBatchSize;
  }

  /**
   * Check if connection allowed
   */
  checkConnectionLimit(clientId: string): boolean {
    const key = `client_${clientId}`;
    const usage = this.usage.get(key) || this.initializeUsage(key);

    return usage.connectionCount < this.limits.maxConnectionsPerClient;
  }

  /**
   * Register connection
   */
  registerConnection(clientId: string): void {
    const key = `client_${clientId}`;
    const usage = this.usage.get(key) || this.initializeUsage(key);
    usage.connectionCount++;
  }

  /**
   * Close connection
   */
  closeConnection(clientId: string): void {
    const key = `client_${clientId}`;
    const usage = this.usage.get(key);
    if (usage && usage.connectionCount > 0) {
      usage.connectionCount--;
    }
  }

  /**
   * Check request quota
   */
  checkRequestQuota(clientId: string): boolean {
    const now = Date.now();
    if (now - this.lastReset > this.windowSize) {
      this.resetUsage();
      this.lastReset = now;
    }

    const key = `client_${clientId}`;
    const usage = this.usage.get(key) || this.initializeUsage(key);

    const requestsAllowed = (this.limits.maxRequestsInFlight / 1000) * this.windowSize;
    return usage.requestsIn < requestsAllowed;
  }

  /**
   * Record produce bytes
   */
  recordProduceBytes(clientId: string, bytes: number): boolean {
    const key = `client_${clientId}`;
    const usage = this.usage.get(key) || this.initializeUsage(key);

    if (usage.bytesProduced + bytes > this.limits.maxRequestSize) {
      return false; // Over quota
    }

    usage.bytesProduced += bytes;
    return true;
  }

  /**
   * Record consume bytes
   */
  recordConsumeBytes(clientId: string, bytes: number): boolean {
    const key = `client_${clientId}`;
    const usage = this.usage.get(key) || this.initializeUsage(key);

    if (usage.bytesConsumed + bytes > this.limits.maxRequestSize) {
      return false; // Over quota
    }

    usage.bytesConsumed += bytes;
    return true;
  }

  /**
   * Record request
   */
  recordRequest(clientId: string): void {
    const key = `client_${clientId}`;
    const usage = this.usage.get(key) || this.initializeUsage(key);
    usage.requestsIn++;
  }

  /**
   * Check backpressure
   */
  shouldApplyBackpressure(clientId: string): boolean {
    const key = `client_${clientId}`;
    const usage = this.usage.get(key);

    if (!usage) return false;

    // Apply backpressure if:
    // - Too many requests in flight
    // - Quota exceeded
    return usage.requestsIn > this.limits.maxRequestsInFlight / 10 || usage.bytesProduced > this.limits.maxRequestSize / 2;
  }

  /**
   * Get resource usage
   */
  getUsage(clientId: string): ResourceUsage | null {
    const key = `client_${clientId}`;
    return this.usage.get(key) || null;
  }

  /**
   * Initialize usage
   */
  private initializeUsage(key: string): ResourceUsage {
    const usage: ResourceUsage = {
      bytesProduced: 0,
      bytesConsumed: 0,
      requestsIn: 0,
      connectionCount: 0,
      memoryUsed: 0,
      timestamp: Date.now(),
    };
    this.usage.set(key, usage);
    return usage;
  }

  /**
   * Reset usage for time window
   */
  private resetUsage(): void {
    for (const usage of this.usage.values()) {
      usage.bytesProduced = 0;
      usage.bytesConsumed = 0;
      usage.requestsIn = 0;
    }
  }

  /**
   * Get all quotas
   */
  getQuotas(): ResourceQuota[] {
    return Array.from(this.quotas.values());
  }

  /**
   * Get limits
   */
  getLimits(): RequestLimits {
    return { ...this.limits };
  }

  /**
   * Update limits
   */
  updateLimits(limits: Partial<RequestLimits>): void {
    this.limits = { ...this.limits, ...limits };
  }
}
