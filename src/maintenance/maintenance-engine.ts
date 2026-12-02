/**
 * Maintenance Engine - Integrate compaction and retention with storage
 *
 * Phase 8: Log Compaction & Retention
 */

import type { MaintenanceConfig, RetentionPolicy } from './compaction-types.js';
import { DEFAULT_MAINTENANCE_CONFIG } from './compaction-types.js';
import { StorageEngine } from '../storage/storage-engine.js';
import { SegmentManager } from '../storage/segment-manager.js';
import { LogCompactionManager } from './log-compaction.js';
import { RetentionManager } from './retention-manager.js';
import { MaintenanceScheduler } from './maintenance-scheduler.js';

/**
 * MaintenanceEngine - Manage partition maintenance
 */
export class MaintenanceEngine {
  private _storageEngine: StorageEngine;
  private config: MaintenanceConfig;
  private scheduler: MaintenanceScheduler;
  private compactionManagers: Map<string, LogCompactionManager>;
  private retentionManagers: Map<string, RetentionManager>;
  private partitionRetentionPolicies: Map<string, RetentionPolicy[]>;
  private initialized: boolean;

  constructor(storageEngine: StorageEngine, config: Partial<MaintenanceConfig> = {}) {
    this._storageEngine = storageEngine;
    this.config = { ...DEFAULT_MAINTENANCE_CONFIG, ...config };
    this.scheduler = new MaintenanceScheduler(storageEngine, this.config);
    this.compactionManagers = new Map();
    this.retentionManagers = new Map();
    this.partitionRetentionPolicies = new Map();
    this.initialized = false;
  }

  /**
   * Initialize maintenance engine
   */
  async initialize(): Promise<void> {
    await this.scheduler.initialize();
    this.initialized = true;
  }

  /**
   * Register partition for maintenance
   */
  async registerPartition(
    topicName: string,
    partitionId: number,
    segmentManager: SegmentManager
  ): Promise<void> {
    const partitionKey = `${topicName}-${partitionId}`;

    // Create compaction manager
    let compactionManager: LogCompactionManager | null = null;
    if (this.config.compactionEnabled) {
      compactionManager = new LogCompactionManager(
        segmentManager,
        this.config.tombstoneRetentionMs || 24 * 60 * 60 * 1000
      );
      this.compactionManagers.set(partitionKey, compactionManager);
    }

    // Create retention manager
    let retentionManager: RetentionManager | null = null;
    if (this.config.retentionEnabled) {
      const policies: RetentionPolicy[] = [];

      // Add default policies
      if (this.config.defaultRetentionMs) {
        policies.push({
          type: 'TIME',
          value: this.config.defaultRetentionMs,
        });
      }

      if (this.config.defaultRetentionBytes) {
        policies.push({
          type: 'SIZE',
          value: this.config.defaultRetentionBytes,
        });
      }

      // Add topic-specific policies if any
      const topicPolicies = this.partitionRetentionPolicies.get(topicName);
      if (topicPolicies) {
        policies.push(...topicPolicies);
      }

      if (policies.length > 0) {
        retentionManager = new RetentionManager(segmentManager, policies);
        this.retentionManagers.set(partitionKey, retentionManager);
      }
    }

    // Register with scheduler
    this.scheduler.registerPartition(topicName, partitionId, compactionManager, retentionManager);
  }

  /**
   * Set retention policy for topic
   */
  setTopicRetentionPolicy(topicName: string, policies: RetentionPolicy[]): void {
    this.partitionRetentionPolicies.set(topicName, policies);
  }

  /**
   * Get retention policy for topic
   */
  getTopicRetentionPolicy(topicName: string): RetentionPolicy[] | null {
    return this.partitionRetentionPolicies.get(topicName) || null;
  }

  /**
   * Get compaction manager for partition
   */
  getCompactionManager(topicName: string, partitionId: number): LogCompactionManager | null {
    const key = `${topicName}-${partitionId}`;
    return this.compactionManagers.get(key) || null;
  }

  /**
   * Get retention manager for partition
   */
  getRetentionManager(topicName: string, partitionId: number): RetentionManager | null {
    const key = `${topicName}-${partitionId}`;
    return this.retentionManagers.get(key) || null;
  }

  /**
   * Manually compact partition
   */
  async compactPartition(topicName: string, partitionId: number): Promise<void> {
    const compactionManager = this.getCompactionManager(topicName, partitionId);
    if (!compactionManager) {
      throw new Error(`No compaction manager for ${topicName}-${partitionId}`);
    }

    await compactionManager.compact();
  }

  /**
   * Manually apply retention for partition
   */
  async applyRetention(topicName: string, partitionId: number): Promise<void> {
    const retentionManager = this.getRetentionManager(topicName, partitionId);
    if (!retentionManager) {
      throw new Error(`No retention manager for ${topicName}-${partitionId}`);
    }

    await retentionManager.applyRetention();
  }

  /**
   * Shutdown maintenance engine
   */
  async shutdown(): Promise<void> {
    await this.scheduler.shutdown();
    this.compactionManagers.clear();
    this.retentionManagers.clear();
    this.initialized = false;
  }

  /**
   * Get maintenance stats
   */
  getStats(): {
    initialized: boolean;
    compactionEnabled: boolean;
    retentionEnabled: boolean;
    totalPartitions: number;
    partitionsWithCompaction: number;
    partitionsWithRetention: number;
    runningCompactions: number;
  } {
    const jobStats = this.scheduler.getJobStats();

    return {
      initialized: this.initialized,
      compactionEnabled: this.config.compactionEnabled,
      retentionEnabled: this.config.retentionEnabled,
      totalPartitions: jobStats.totalJobs,
      partitionsWithCompaction: jobStats.jobsWithCompaction,
      partitionsWithRetention: jobStats.jobsWithRetention,
      runningCompactions: jobStats.runningCompactions,
    };
  }

  /**
   * Check if initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Get config
   */
  getConfig(): MaintenanceConfig {
    return this.config;
  }
}
