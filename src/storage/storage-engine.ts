/**
 * StorageEngine - Main storage abstraction
 *
 * Phase 7: Log Segments & Storage Engine
 */

import type {
  StorageRecord,
  PartitionLog,
  StorageConfig,
  WriteResult,
  ReadResult,
} from './storage-types.js';
import { StorageError, DEFAULT_STORAGE_CONFIG } from './storage-types.js';
import { SegmentManager } from './segment-manager.js';
import path from 'path';
import fs from 'fs';

/**
 * StorageEngine - Main broker storage
 */
export class StorageEngine {
  private config: StorageConfig;
  private partitions: Map<string, Map<number, SegmentManager>>;
  private initialized: boolean;

  constructor(config: Partial<StorageConfig> = {}) {
    this.config = { ...DEFAULT_STORAGE_CONFIG, ...config };
    this.partitions = new Map();
    this.initialized = false;
  }

  /**
   * Initialize karo storage engine
   */
  async initialize(): Promise<void> {
    // Ensure base directory exists
    await fs.promises.mkdir(this.config.baseDir, { recursive: true });

    // List existing topics
    if (fs.existsSync(this.config.baseDir)) {
      const topicDirs = await fs.promises.readdir(this.config.baseDir);
      for (const topicDir of topicDirs) {
        const topicPath = path.join(this.config.baseDir, topicDir);
        const stats = await fs.promises.stat(topicPath);
        if (!stats.isDirectory()) continue;

        // List partitions in topic
        const partitionDirs = await fs.promises.readdir(topicPath);
        for (const partDir of partitionDirs) {
          const partPath = path.join(topicPath, partDir);
          const pStats = await fs.promises.stat(partPath);
          if (!pStats.isDirectory()) continue;

          const partId = parseInt(partDir.replace('partition-', ''), 10);
          if (isNaN(partId)) continue;

          try {
            await this.getOrCreatePartition(topicDir, partId);
          } catch (error) {
            console.error(
              `Failed to initialize partition ${topicDir}-${partId}:`,
              error
            );
          }
        }
      }
    }

    if (this.config.recoveryEnabled) {
      await this.recover();
    }

    this.initialized = true;
  }

  /**
   * Recover karo from last state
   */
  private async recover(): Promise<void> {
    // For each partition, verify segment consistency
    for (const [topicName, partitions] of this.partitions) {
      for (const [partitionId, segmentManager] of partitions) {
        try {
          const partitionLog = segmentManager.getPartitionLog();
          // Segments already loaded in initialize()
          console.log(
            `Recovered partition ${topicName}-${partitionId}: ` +
              `segments=${segmentManager.getSegmentCount()}, ` +
              `logStartOffset=${partitionLog.logStartOffset}, ` +
              `logEndOffset=${partitionLog.logEndOffset}`
          );
        } catch (error) {
          console.error(
            `Error recovering partition ${topicName}-${partitionId}:`,
            error
          );
        }
      }
    }
  }

  /**
   * Append karo records to partition
   */
  async append(
    topicName: string,
    partitionId: number,
    records: StorageRecord[]
  ): Promise<WriteResult> {
    const segmentManager = await this.getOrCreatePartition(topicName, partitionId);
    return segmentManager.append(records);
  }

  /**
   * Read karo records from partition
   */
  async read(
    topicName: string,
    partitionId: number,
    offset: number,
    maxBytes: number = 1024 * 1024
  ): Promise<ReadResult> {
    const segmentManager = this.getPartition(topicName, partitionId);
    if (!segmentManager) {
      throw new StorageError(
        'Partition not found',
        'PARTITION_NOT_FOUND',
        { topicName, partitionId }
      );
    }

    return segmentManager.read(offset, maxBytes);
  }

  /**
   * Get karo partition log info
   */
  getPartitionInfo(topicName: string, partitionId: number): PartitionLog | null {
    const segmentManager = this.getPartition(topicName, partitionId);
    return segmentManager ? segmentManager.getPartitionLog() : null;
  }

  /**
   * Get karo or create partition
   */
  private async getOrCreatePartition(
    topicName: string,
    partitionId: number
  ): Promise<SegmentManager> {
    if (!this.partitions.has(topicName)) {
      this.partitions.set(topicName, new Map());
    }

    const topicPartitions = this.partitions.get(topicName)!;
    if (topicPartitions.has(partitionId)) {
      return topicPartitions.get(partitionId)!;
    }

    // Create new partition
    const partDir = path.join(
      this.config.baseDir,
      topicName,
      `partition-${partitionId}`
    );

    const partitionLog: PartitionLog = {
      topicId: topicName, // Simplified for Phase 7
      topicName,
      partitionId,
      baseDir: partDir,
      segments: [],
      activeSegment: null,
      logStartOffset: 0,
      logEndOffset: 0,
      createdAt: Date.now(),
    };

    const segmentManager = new SegmentManager(partitionLog, this.config);
    await segmentManager.initialize();

    topicPartitions.set(partitionId, segmentManager);
    return segmentManager;
  }

  /**
   * Get karo partition (without creating)
   */
  private getPartition(
    topicName: string,
    partitionId: number
  ): SegmentManager | null {
    const topicPartitions = this.partitions.get(topicName);
    return topicPartitions ? topicPartitions.get(partitionId) || null : null;
  }

  /**
   * Truncate karo partition log
   */
  async truncatePartition(
    topicName: string,
    partitionId: number,
    offset: number
  ): Promise<void> {
    const segmentManager = this.getPartition(topicName, partitionId);
    if (!segmentManager) {
      throw new StorageError(
        'Partition not found',
        'PARTITION_NOT_FOUND',
        { topicName, partitionId }
      );
    }

    await segmentManager.truncateTo(offset);
  }

  /**
   * Delete karo old segments
   */
  async deleteOldSegments(
    topicName: string,
    partitionId: number,
    olderThanMs: number
  ): Promise<number> {
    const segmentManager = this.getPartition(topicName, partitionId);
    if (!segmentManager) {
      throw new StorageError(
        'Partition not found',
        'PARTITION_NOT_FOUND',
        { topicName, partitionId }
      );
    }

    return segmentManager.deleteOlderThan(olderThanMs);
  }

  /**
   * Flush karo all data
   */
  async flush(): Promise<void> {
    for (const [topicName, partitions] of this.partitions) {
      for (const [partitionId, segmentManager] of partitions) {
        try {
          await segmentManager.flushAll();
        } catch (error) {
          console.error(
            `Error flushing partition ${topicName}-${partitionId}:`,
            error
          );
        }
      }
    }
  }

  /**
   * Shutdown karo storage engine
   */
  async shutdown(): Promise<void> {
    for (const [topicName, partitions] of this.partitions) {
      for (const [partitionId, segmentManager] of partitions) {
        try {
          await segmentManager.close();
        } catch (error) {
          console.error(
            `Error closing partition ${topicName}-${partitionId}:`,
            error
          );
        }
      }
    }
    this.initialized = false;
  }

  /**
   * Get storage stats
   */
  getStats(): {
    topicCount: number;
    partitionCount: number;
    segmentCount: number;
    totalBytes: number;
  } {
    let partitionCount = 0;
    let segmentCount = 0;
    let totalBytes = 0;

    for (const [_topicName, partitions] of this.partitions) {
      for (const [_partitionId, segmentManager] of partitions) {
        partitionCount++;
        const plog = segmentManager.getPartitionLog();
        segmentCount += plog.segments.length;

        for (const segment of plog.segments) {
          totalBytes += segment.metadata.size;
        }
      }
    }

    return {
      topicCount: this.partitions.size,
      partitionCount,
      segmentCount,
      totalBytes,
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
  getConfig(): StorageConfig {
    return this.config;
  }
}
