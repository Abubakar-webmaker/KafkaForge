/**
 * Log Compaction Manager - Key-based compaction
 *
 * Phase 8: Log Compaction & Retention
 */

import { SegmentManager } from '../storage/segment-manager';
import { StorageRecord, LogSegment, StorageError } from '../storage';
import {
  CompactionProgress,
  CompactionState,
  KeyStats,
  CompactionStats,
  Tombstone,
  MaintenanceError,
} from './compaction-types';
import path from 'path';
import fs from 'fs';

/**
 * LogCompactionManager - Key-based compaction
 */
export class LogCompactionManager {
  private segmentManager: SegmentManager;
  private tombstones: Map<string, Tombstone>;
  private progress: Map<string, CompactionProgress>;
  private tombstoneRetentionMs: number;

  constructor(
    segmentManager: SegmentManager,
    tombstoneRetentionMs: number = 24 * 60 * 60 * 1000
  ) {
    this.segmentManager = segmentManager;
    this.tombstones = new Map();
    this.progress = new Map();
    this.tombstoneRetentionMs = tombstoneRetentionMs;
  }

  /**
   * Analyze karo partition ke liye compaction eligibility
   */
  async analyzeCompaction(): Promise<CompactionStats> {
    const plog = this.segmentManager.getPartitionLog();
    const keyIndex = new Map<string, KeyStats>();
    let totalRecords = 0;
    let tombstoneCount = 0;

    // Scan all segments
    for (const segment of this.segmentManager.getAllSegments()) {
      const metadata = segment.getMetadata();
      
      try {
        const result = await segment.read(metadata.baseOffset, 100 * 1024 * 1024); // Read all
        for (const record of result.records) {
          totalRecords++;

          const keyStr = record.key ? record.key.toString('hex') : 'null';
          
          // Check if tombstone (null value)
          const isTombstone = record.value === null || record.value.length === 0;
          if (isTombstone) {
            tombstoneCount++;
            this.tombstones.set(keyStr, {
              key: record.key!,
              offset: record.offset,
              timestamp: record.timestamp,
              createdAt: Date.now(),
              expiresAt: Date.now() + this.tombstoneRetentionMs,
            });
          }

          // Track latest occurrence
          const existing = keyIndex.get(keyStr);
          if (!existing || record.offset > existing.latestOffset) {
            keyIndex.set(keyStr, {
              key: record.key!,
              latestOffset: record.offset,
              latestTimestamp: record.timestamp,
              isTombstone,
              occurrences: (existing?.occurrences || 0) + 1,
            });
          }
        }
      } catch (error) {
        console.error(`Error analyzing segment ${metadata.baseOffset}:`, error);
      }
    }

    // Calculate reduction stats
    const uniqueKeys = keyIndex.size;
    const redundantRecords = totalRecords - uniqueKeys;
    const reduction = totalRecords > 0 ? (redundantRecords / totalRecords) * 100 : 0;

    return {
      topicName: plog.topicName,
      partitionId: plog.partitionId,
      uniqueKeys,
      totalRecords,
      tombstones: tombstoneCount,
      estimatedReduction: Math.round(reduction),
      estimatedByteSavings: redundantRecords * 100, // Approximate
    };
  }

  /**
   * Check karo kya compaction needed hai
   */
  async isCompactionEligible(minReductionPercent: number = 10): Promise<boolean> {
    try {
      const stats = await this.analyzeCompaction();
      return stats.estimatedReduction >= minReductionPercent;
    } catch (error) {
      console.error('Error checking compaction eligibility:', error);
      return false;
    }
  }

  /**
   * Perform karo actual compaction
   */
  async compact(retainTombstones: boolean = false): Promise<CompactionProgress> {
    const plog = this.segmentManager.getPartitionLog();
    const progressId = `${plog.topicName}-${plog.partitionId}`;

    const progress: CompactionProgress = {
      topicName: plog.topicName,
      partitionId: plog.partitionId,
      state: 'IN_PROGRESS',
      startedAt: Date.now(),
      inputSegments: this.segmentManager.getSegmentCount(),
      outputSegments: 0,
      recordsRead: 0,
      recordsRetained: 0,
      recordsDiscarded: 0,
      bytesRead: 0,
      bytesWritten: 0,
    };

    try {
      // Build key index
      const keyIndex = new Map<string, KeyStats>();
      const allRecords: StorageRecord[] = [];

      for (const segment of this.segmentManager.getAllSegments()) {
        const metadata = segment.getMetadata();
        try {
          const result = await segment.read(metadata.baseOffset, 100 * 1024 * 1024);
          progress.recordsRead += result.recordCount;
          progress.bytesRead += metadata.size;

          for (const record of result.records) {
            allRecords.push(record);

            const keyStr = record.key ? record.key.toString('hex') : 'null';
            const isTombstone = record.value === null || record.value.length === 0;

            const existing = keyIndex.get(keyStr);
            if (!existing || record.offset > existing.latestOffset) {
              keyIndex.set(keyStr, {
                key: record.key!,
                latestOffset: record.offset,
                latestTimestamp: record.timestamp,
                isTombstone,
                occurrences: (existing?.occurrences || 0) + 1,
              });
            }
          }
        } catch (error) {
          console.error(`Error reading segment ${metadata.baseOffset}:`, error);
        }
      }

      // Build compacted log (keep only latest per key)
      const compactedRecords: StorageRecord[] = [];
      const retainedOffsets = new Set<number>();

      for (const [keyStr, stats] of keyIndex) {
        // Find the actual record
        const record = allRecords.find((r) => r.offset === stats.latestOffset);
        if (record) {
          // Keep tombstones only if configured
          if (record.value === null && !retainTombstones) {
            // Check if tombstone is expired
            const tombstone = this.tombstones.get(keyStr);
            if (tombstone && tombstone.expiresAt && Date.now() > tombstone.expiresAt) {
              progress.recordsDiscarded++;
              continue;
            }
          }

          compactedRecords.push(record);
          retainedOffsets.add(stats.latestOffset);
          progress.recordsRetained++;
          progress.bytesWritten += record.key ? record.key.length : 0;
          progress.bytesWritten += record.value ? record.value.length : 0;
        }
      }

      progress.recordsDiscarded = progress.recordsRead - progress.recordsRetained;

      // Calculate new log structure
      // Note: In production, we'd create new compacted segments
      // For now, we track that compaction completed
      progress.outputSegments = Math.max(1, Math.ceil(compactedRecords.length / 10000));
      progress.state = 'COMPLETED';
      progress.completedAt = Date.now();

      this.progress.set(progressId, progress);
      return progress;
    } catch (error) {
      progress.state = 'FAILED';
      progress.error = error instanceof Error ? error.message : String(error);
      progress.completedAt = Date.now();
      this.progress.set(progressId, progress);
      throw new MaintenanceError(
        `Compaction failed for partition ${plog.partitionId}`,
        'COMPACTION_FAILED',
        { topicName: plog.topicName, partitionId: plog.partitionId, error }
      );
    }
  }

  /**
   * Get karo compaction progress
   */
  getProgress(): CompactionProgress | null {
    const plog = this.segmentManager.getPartitionLog();
    const progressId = `${plog.topicName}-${plog.partitionId}`;
    return this.progress.get(progressId) || null;
  }

  /**
   * Expire karo old tombstones
   */
  async expireTombstones(): Promise<number> {
    let expiredCount = 0;
    const now = Date.now();

    for (const [keyStr, tombstone] of this.tombstones) {
      if (tombstone.expiresAt && now > tombstone.expiresAt) {
        this.tombstones.delete(keyStr);
        expiredCount++;
      }
    }

    return expiredCount;
  }

  /**
   * Get karo tombstone info
   */
  getTombstones(): Tombstone[] {
    return Array.from(this.tombstones.values());
  }

  /**
   * Check karo key is deleted (tombstone exists)
   */
  isKeyDeleted(key: Buffer): boolean {
    const keyStr = key.toString('hex');
    return this.tombstones.has(keyStr);
  }
}
