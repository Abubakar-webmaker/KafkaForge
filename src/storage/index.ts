/**
 * Storage module exports
 *
 * Phase 7: Log Segments & Storage Engine
 */

export {
  StorageRecord,
  SegmentMetadata,
  LogSegment,
  PartitionLog,
  StorageConfig,
  StorageError,
  WriteResult,
  ReadResult,
  OffsetIndexEntry,
  TimestampIndexEntry,
  SegmentState,
  IndexType,
  validateStorageRecord,
  validateSegmentMetadata,
  DEFAULT_STORAGE_CONFIG,
} from './storage-types';

export { LogSegmentManager } from './log-segment';
export { SegmentManager } from './segment-manager';
export { StorageEngine } from './storage-engine';
