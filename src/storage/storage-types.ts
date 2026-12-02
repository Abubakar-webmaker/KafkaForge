/**
 * Storage engine types aur interfaces
 *
 * Phase 7: Log Segments & Storage Engine
 */

/**
 * Segment state
 */
export type SegmentState = 'ACTIVE' | 'INACTIVE' | 'DELETED';

/**
 * Index type
 */
export type IndexType = 'offset' | 'timestamp';

/**
 * Record for storage
 */
export interface StorageRecord {
  offset: number;
  key: Buffer | null;
  value: Buffer | null;
  timestamp: number;
  headers: Array<{ key: string; value: Buffer | null }>;
}

/**
 * Offset index entry
 */
export interface OffsetIndexEntry {
  relativeOffset: number;
  filePosition: number;
}

/**
 * Timestamp index entry
 */
export interface TimestampIndexEntry {
  relativeOffset: number;
  timestamp: number;
  filePosition: number;
}

/**
 * Segment metadata
 */
export interface SegmentMetadata {
  segmentId: string; // base offset as filename
  baseOffset: number;
  state: SegmentState;
  createdAt: number;
  rolledAt?: number;
  deletedAt?: number;
  size: number; // Current size in bytes
  recordCount: number;
  maxTimestamp: number;
  minTimestamp: number;
  path: string;
}

/**
 * Log segment
 */
export interface LogSegment {
  metadata: SegmentMetadata;
  dataFile: string;
  offsetIndexFile: string;
  timestampIndexFile: string;
  isActive: boolean;
}

/**
 * Partition log
 */
export interface PartitionLog {
  topicId: string;
  topicName: string;
  partitionId: number;
  baseDir: string;
  segments: LogSegment[];
  activeSegment: LogSegment | null;
  logStartOffset: number;
  logEndOffset: number;
  createdAt: number;
}

/**
 * Storage engine configuration
 */
export interface StorageConfig {
  baseDir: string; // Base directory for all storage
  dataDir?: string; // Override data directory
  segmentSizeBytes: number; // Max segment size (default: 1GB)
  segmentRollTimeMs: number; // Roll segment after time (default: 24h)
  indexIntervalBytes: number; // Sparse index every N bytes
  flushIntervalMs: number; // Flush every N ms
  fsyncPolicy: 'never' | 'always' | 'batched'; // Persistence policy
  recoveryEnabled: boolean; // Enable startup recovery
}

/**
 * Default storage config
 */
export const DEFAULT_STORAGE_CONFIG: StorageConfig = {
  baseDir: './data',
  segmentSizeBytes: 1024 * 1024 * 1024, // 1GB
  segmentRollTimeMs: 24 * 60 * 60 * 1000, // 24 hours
  indexIntervalBytes: 4096, // 4KB
  flushIntervalMs: 5000, // 5 seconds
  fsyncPolicy: 'batched',
  recoveryEnabled: true,
};

/**
 * Write result
 */
export interface WriteResult {
  baseOffset: number;
  endOffset: number;
  recordCount: number;
  bytesWritten: number;
  timestamp: number;
}

/**
 * Read result
 */
export interface ReadResult {
  records: StorageRecord[];
  baseOffset: number;
  endOffset: number;
  recordCount: number;
  truncated: boolean; // If stopped by size limit
}

/**
 * Storage errors
 */
export class StorageError extends Error {
  constructor(
    message: string,
    public code: string,
    public context?: Record<string, any>
  ) {
    super(message);
    this.name = 'StorageError';
    Object.setPrototypeOf(this, StorageError.prototype);
  }
}

/**
 * Validation functions
 */
export function validateStorageRecord(record: StorageRecord): boolean {
  if (!record) return false;
  if (typeof record.offset !== 'number' || record.offset < 0) return false;
  if (typeof record.timestamp !== 'number' || record.timestamp < 0) return false;
  if (record.key !== null && !Buffer.isBuffer(record.key)) return false;
  if (record.value !== null && !Buffer.isBuffer(record.value)) return false;
  if (!Array.isArray(record.headers)) return false;

  return true;
}

export function validateSegmentMetadata(metadata: SegmentMetadata): boolean {
  if (!metadata) return false;
  if (!metadata.segmentId || metadata.segmentId.length === 0) return false;
  if (typeof metadata.baseOffset !== 'number' || metadata.baseOffset < 0) return false;
  if (!['ACTIVE', 'INACTIVE', 'DELETED'].includes(metadata.state)) return false;
  if (typeof metadata.size !== 'number' || metadata.size < 0) return false;
  if (typeof metadata.recordCount !== 'number' || metadata.recordCount < 0) return false;

  return true;
}
