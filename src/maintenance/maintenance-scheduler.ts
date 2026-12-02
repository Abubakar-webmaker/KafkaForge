/**
 * Maintenance Scheduler - Background compaction and retention
 *
 * Phase 8: Log Compaction & Retention
 */

import type { MaintenanceConfig } from './compaction-types.js';
import { DEFAULT_MAINTENANCE_CONFIG } from './compaction-types.js';
import { StorageEngine } from '../storage/storage-engine.js';
import { LogCompactionManager } from './log-compaction.js';
import { RetentionManager } from './retention-manager.js';

/**
 * Partition maintenance job
 */
interface MaintenanceJob {
  topicName: string;
  partitionId: number;
  compactionManager?: LogCompactionManager;
  retentionManager?: RetentionManager;
  lastCompactionTime: number;
  lastRetentionTime: number;
}

/**
 * MaintenanceScheduler - Manage compaction and retention
 */
export class MaintenanceScheduler {
  private _storageEngine: StorageEngine;
  private config: MaintenanceConfig;
  private jobs: Map<string, MaintenanceJob>;
  private compactionTimer: NodeJS.Timeout | null;
  private retentionTimer: NodeJS.Timeout | null;
  private compactionRunning: number;
  private initialized: boolean;

  constructor(storageEngine: StorageEngine, config: Partial<MaintenanceConfig> = {}) {
    this._storageEngine = storageEngine;
    this.config = { ...DEFAULT_MAINTENANCE_CONFIG, ...config };
    this.jobs = new Map();
    this.compactionTimer = null;
    this.retentionTimer = null;
    this.compactionRunning = 0;
    this.initialized = false;
  }

  /**
   * Initialize scheduler
   */
  async initialize(): Promise<void> {
    // Will start timers when first partition is added
    this.initialized = true;
    this.startTimers();
  }

  /**
   * Register karo partition for maintenance
   */
  registerPartition(
    topicName: string,
    partitionId: number,
    compactionManager: LogCompactionManager | null,
    retentionManager: RetentionManager | null
  ): void {
    const jobId = `${topicName}-${partitionId}`;

    this.jobs.set(jobId, {
      topicName,
      partitionId,
      compactionManager: compactionManager || undefined,
      retentionManager: retentionManager || undefined,
      lastCompactionTime: 0,
      lastRetentionTime: 0,
    });
  }

  /**
   * Unregister partition
   */
  unregisterPartition(topicName: string, partitionId: number): void {
    const jobId = `${topicName}-${partitionId}`;
    this.jobs.delete(jobId);
  }

  /**
   * Start timers
   */
  private startTimers(): void {
    if (this.config.compactionEnabled && !this.compactionTimer) {
      this.compactionTimer = setInterval(async () => {
        await this.checkCompaction();
      }, this.config.compactionCheckIntervalMs);
      this.compactionTimer.unref();
    }

    if (this.config.retentionEnabled && !this.retentionTimer) {
      this.retentionTimer = setInterval(async () => {
        await this.checkRetention();
      }, this.config.retentionCheckIntervalMs);
      this.retentionTimer.unref();
    }
  }

  /**
   * Check all partitions for compaction
   */
  private async checkCompaction(): Promise<void> {
    for (const [jobId, job] of this.jobs) {
      if (!job.compactionManager) continue;

      const now = Date.now();
      if (now - job.lastCompactionTime < this.config.compactionCheckIntervalMs) {
        continue;
      }

      // Respect max concurrency
      if (this.compactionRunning >= this.config.compactionMaxConcurrency) {
        continue;
      }

      try {
        const eligible = await job.compactionManager.isCompactionEligible(10);
        if (eligible) {
          this.compactionRunning++;
          job.lastCompactionTime = now;

          // Run async without awaiting
          job.compactionManager
            .compact()
            .then(() => {
              console.log(`Compaction completed for partition ${job.partitionId}`);
            })
            .catch((error) => {
              console.error(`Compaction failed for partition ${job.partitionId}:`, error);
            })
            .finally(() => {
              this.compactionRunning--;
            });
        }
      } catch (error) {
        console.error(`Error checking compaction for ${jobId}:`, error);
      }
    }
  }

  /**
   * Check all partitions for retention
   */
  private async checkRetention(): Promise<void> {
    for (const [jobId, job] of this.jobs) {
      if (!job.retentionManager) continue;

      const now = Date.now();
      if (now - job.lastRetentionTime < this.config.retentionCheckIntervalMs) {
        continue;
      }

      try {
        const needed = await job.retentionManager.isRetentionNeeded();
        if (needed) {
          job.lastRetentionTime = now;
          const deletedCount = await job.retentionManager.applyRetention();
          if (deletedCount > 0) {
            console.log(`Deleted ${deletedCount} segments for partition ${job.partitionId}`);
          }
        }
      } catch (error) {
        console.error(`Error checking retention for ${jobId}:`, error);
      }
    }
  }

  /**
   * Manually trigger compaction for partition
   */
  async compactPartition(topicName: string, partitionId: number): Promise<void> {
    const jobId = `${topicName}-${partitionId}`;
    const job = this.jobs.get(jobId);

    if (!job || !job.compactionManager) {
      throw new Error(`No compaction manager for partition ${jobId}`);
    }

    if (this.compactionRunning >= this.config.compactionMaxConcurrency) {
      throw new Error('Max compaction concurrency reached');
    }

    this.compactionRunning++;
    try {
      await job.compactionManager.compact();
    } finally {
      this.compactionRunning--;
    }
  }

  /**
   * Manually trigger retention for partition
   */
  async retentionPartition(topicName: string, partitionId: number): Promise<void> {
    const jobId = `${topicName}-${partitionId}`;
    const job = this.jobs.get(jobId);

    if (!job || !job.retentionManager) {
      throw new Error(`No retention manager for partition ${jobId}`);
    }

    await job.retentionManager.applyRetention();
  }

  /**
   * Shutdown scheduler
   */
  async shutdown(): Promise<void> {
    if (this.compactionTimer) {
      clearInterval(this.compactionTimer);
      this.compactionTimer = null;
    }

    if (this.retentionTimer) {
      clearInterval(this.retentionTimer);
      this.retentionTimer = null;
    }

    // Wait for running compactions
    let attempts = 0;
    while (this.compactionRunning > 0 && attempts < 60) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      attempts++;
    }

    this.initialized = false;
  }

  /**
   * Get job info
   */
  getJobStats(): {
    totalJobs: number;
    jobsWithCompaction: number;
    jobsWithRetention: number;
    runningCompactions: number;
  } {
    let jobsWithCompaction = 0;
    let jobsWithRetention = 0;

    for (const job of this.jobs.values()) {
      if (job.compactionManager) jobsWithCompaction++;
      if (job.retentionManager) jobsWithRetention++;
    }

    return {
      totalJobs: this.jobs.size,
      jobsWithCompaction,
      jobsWithRetention,
      runningCompactions: this.compactionRunning,
    };
  }

  /**
   * Check if initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }
}
