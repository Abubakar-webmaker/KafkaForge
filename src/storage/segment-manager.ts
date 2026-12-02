/**
 * SegmentManager - Multiple segments ko manage kare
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
import { StorageError } from './storage-types.js';
import { LogSegmentManager } from './log-segment.js';
import fs from 'fs';

/**
 * SegmentManager - Partition ke liye multiple segments manage kare
 */
export class SegmentManager {
  private partitionLog: PartitionLog;
  private config: StorageConfig;
  private segments: Map<number, LogSegmentManager>;
  private activeSegment: LogSegmentManager | null;
  private flushTimer: NodeJS.Timeout | null;

  constructor(partitionLog: PartitionLog, config: StorageConfig) {
    this.partitionLog = partitionLog;
    this.config = config;
    this.segments = new Map();
    this.activeSegment = null;
    this.flushTimer = null;
  }

  /**
   * Initialize karo segment manager
   */
  async initialize(): Promise<void> {
    const baseDir = this.partitionLog.baseDir;

    // Ensure directory exists
    await fs.promises.mkdir(baseDir, { recursive: true });

    // Load existing segments
    const files = await fs.promises.readdir(baseDir);
    const segmentFiles = files.filter((f) => f.endsWith('.log'));
    const baseOffsets = segmentFiles
      .map((f) => parseInt(f.replace('.log', ''), 10))
      .sort((a, b) => a - b);

    for (const baseOffset of baseOffsets) {
      try {
        const segment = await LogSegmentManager.load(baseDir, baseOffset, this.config);
        this.segments.set(baseOffset, segment);
        this.partitionLog.logStartOffset = Math.min(
          this.partitionLog.logStartOffset,
          baseOffset
        );
      } catch (error) {
        console.error(`Failed to load segment ${baseOffset}:`, error);
      }
    }

    // Create active segment if none exist
    if (this.segments.size === 0) {
      const startOffset = this.partitionLog.logEndOffset;
      const segment = await LogSegmentManager.create(
        startOffset,
        this.partitionLog.topicName,
        this.partitionLog.partitionId,
        baseDir,
        this.config
      );
      this.segments.set(startOffset, segment);
      this.activeSegment = segment;
    } else {
      // Last segment becomes active
      const lastOffset = Math.max(...Array.from(this.segments.keys()));
      this.activeSegment = this.segments.get(lastOffset)!;
    }

    this.partitionLog.segments = Array.from(this.segments.values()).map((s) =>
      s.getSegment()
    );
    this.partitionLog.activeSegment = this.activeSegment?.getSegment() || null;

    // Start flush timer
    this.startFlushTimer();
  }

  /**
   * Start karo periodic flush timer
   */
  private startFlushTimer(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }

    if (this.config.fsyncPolicy === 'batched' && this.config.flushIntervalMs > 0) {
      this.flushTimer = setInterval(async () => {
        await this.flushAll();
      }, this.config.flushIntervalMs);
      this.flushTimer.unref();
    }
  }

  /**
   * Append karo records
   */
  async append(records: StorageRecord[]): Promise<WriteResult> {
    if (!this.activeSegment) {
      throw new StorageError(
        'No active segment',
        'NO_ACTIVE_SEGMENT',
        { partitionId: this.partitionLog.partitionId }
      );
    }

    if (records.length === 0) {
      return {
        baseOffset: this.partitionLog.logEndOffset,
        endOffset: this.partitionLog.logEndOffset,
        recordCount: 0,
        bytesWritten: 0,
        timestamp: Date.now(),
      };
    }

    // Check if we need to roll
    if (this.activeSegment.shouldRoll()) {
      await this.roll();
    }

    const result = await this.activeSegment.append(records);
    this.partitionLog.logEndOffset += result.count;

    return {
      baseOffset: result.offset,
      endOffset: this.partitionLog.logEndOffset,
      recordCount: result.count,
      bytesWritten: result.count * 100, // Approximate
      timestamp: Date.now(),
    };
  }

  /**
   * Read karo records
   */
  async read(
    fromOffset: number,
    maxBytes: number = 1024 * 1024
  ): Promise<ReadResult> {
    if (fromOffset < this.partitionLog.logStartOffset) {
      throw new StorageError(
        'Offset before log start',
        'OFFSET_OUT_OF_RANGE',
        {
          fromOffset,
          logStartOffset: this.partitionLog.logStartOffset,
        }
      );
    }

    if (fromOffset >= this.partitionLog.logEndOffset) {
      return {
        records: [],
        baseOffset: fromOffset,
        endOffset: fromOffset,
        recordCount: 0,
        truncated: false,
      };
    }

    const records: StorageRecord[] = [];
    let bytesRead = 0;
    let currentOffset = fromOffset;

    // Find segments containing this offset
    for (const [baseOffset, segment] of Array.from(this.segments.entries()).sort(
      (a, b) => a[0] - b[0]
    )) {
      if (baseOffset > currentOffset) {
        break;
      }

      const metadata = segment.getMetadata();
      if (currentOffset >= metadata.baseOffset && currentOffset < metadata.baseOffset + metadata.recordCount) {
        try {
          const result = await segment.read(currentOffset, maxBytes - bytesRead);
          records.push(...result.records);
          bytesRead += result.records.length * 100; // Approximate
          currentOffset = result.nextOffset;

          if (bytesRead >= maxBytes || result.records.length === 0) {
            break;
          }
        } catch (error) {
          console.error(`Error reading from segment ${baseOffset}:`, error);
          break;
        }
      }
    }

    return {
      records,
      baseOffset: fromOffset,
      endOffset: currentOffset,
      recordCount: records.length,
      truncated: bytesRead >= maxBytes,
    };
  }

  /**
   * Roll karo segment (close active, create new)
   */
  private async roll(): Promise<void> {
    if (!this.activeSegment) {
      throw new StorageError('No active segment to roll', 'NO_ACTIVE_SEGMENT');
    }

    // Close current segment
    await this.activeSegment.close();

    // Create new segment
    const nextOffset = this.partitionLog.logEndOffset;
    const newSegment = await LogSegmentManager.create(
      nextOffset,
      this.partitionLog.topicName,
      this.partitionLog.partitionId,
      this.partitionLog.baseDir,
      this.config
    );

    this.segments.set(nextOffset, newSegment);
    this.activeSegment = newSegment;
    this.partitionLog.activeSegment = newSegment.getSegment();
  }

  /**
   * Flush karo all segments
   */
  async flushAll(): Promise<void> {
    for (const segment of this.segments.values()) {
      try {
        await segment.flushIndexes();
      } catch (error) {
        console.error('Error flushing segment:', error);
      }
    }
  }

  /**
   * Truncate karo log to offset
   */
  async truncateTo(offset: number): Promise<void> {
    if (offset < this.partitionLog.logStartOffset) {
      throw new StorageError(
        'Cannot truncate before log start',
        'INVALID_OFFSET',
        { offset, logStartOffset: this.partitionLog.logStartOffset }
      );
    }

    // Find segments to delete
    const toDelete: number[] = [];
    for (const [baseOffset, segment] of this.segments) {
      const metadata = segment.getMetadata();
      if (baseOffset + metadata.recordCount <= offset) {
        // Segment is before truncation point
        continue;
      } else if (baseOffset >= offset) {
        // Segment is after truncation point, delete it
        toDelete.push(baseOffset);
      }
    }

    // Delete segments
    for (const baseOffset of toDelete) {
      const segment = this.segments.get(baseOffset);
      if (segment) {
        await segment.delete();
        this.segments.delete(baseOffset);
      }
    }

    this.partitionLog.logEndOffset = offset;

    // Ensure we have an active segment
    if (this.segments.size === 0) {
      const segment = await LogSegmentManager.create(
        offset,
        this.partitionLog.topicName,
        this.partitionLog.partitionId,
        this.partitionLog.baseDir,
        this.config
      );
      this.segments.set(offset, segment);
      this.activeSegment = segment;
    } else if (!this.activeSegment || !this.segments.has(this.activeSegment.getMetadata().baseOffset)) {
      // Set new active segment
      const lastOffset = Math.max(...Array.from(this.segments.keys()));
      this.activeSegment = this.segments.get(lastOffset)!;
    }

    this.partitionLog.segments = Array.from(this.segments.values()).map((s) =>
      s.getSegment()
    );
    this.partitionLog.activeSegment = this.activeSegment?.getSegment() || null;
  }

  /**
   * Delete karo segments older than timestamp
   */
  async deleteOlderThan(olderThanMs: number): Promise<number> {
    const cutoffTime = Date.now() - olderThanMs;
    let deletedCount = 0;

    const toDelete: number[] = [];
    for (const [baseOffset, segment] of this.segments) {
      const metadata = segment.getMetadata();
      if (
        metadata.state !== 'ACTIVE' &&
        metadata.rolledAt &&
        metadata.rolledAt < cutoffTime
      ) {
        toDelete.push(baseOffset);
      }
    }

    for (const baseOffset of toDelete) {
      const segment = this.segments.get(baseOffset);
      if (segment) {
        await segment.delete();
        this.segments.delete(baseOffset);
        deletedCount++;

        // Update log start offset
        if (baseOffset === this.partitionLog.logStartOffset) {
          const remaining = Array.from(this.segments.keys()).sort((a, b) => a - b);
          if (remaining.length > 0) {
            this.partitionLog.logStartOffset = remaining[0] ?? this.partitionLog.logStartOffset;
          }
        }
      }
    }

    this.partitionLog.segments = Array.from(this.segments.values()).map((s) =>
      s.getSegment()
    );

    return deletedCount;
  }

  /**
   * Close karo segment manager
   */
  async close(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }

    // Close all segments
    for (const segment of this.segments.values()) {
      try {
        await segment.close();
      } catch (error) {
        console.error('Error closing segment:', error);
      }
    }
  }

  /**
   * Get partition log
   */
  getPartitionLog(): PartitionLog {
    return this.partitionLog;
  }

  /**
   * Get segments count
   */
  getSegmentCount(): number {
    return this.segments.size;
  }

  /**
   * Get segment by base offset
   */
  getSegment(baseOffset: number): LogSegmentManager | undefined {
    return this.segments.get(baseOffset);
  }

  /**
   * Get all segments
   */
  getAllSegments(): LogSegmentManager[] {
    return Array.from(this.segments.values()).sort(
      (a, b) => a.getMetadata().baseOffset - b.getMetadata().baseOffset
    );
  }
}
