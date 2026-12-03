/**
 * Storage module exports
 *
 * Phase 7: Log Segments & Storage Engine
 */

export type {
  StorageRecord,
  SegmentMetadata,
  LogSegment,
  PartitionLog,
  StorageConfig,
  WriteResult,
  ReadResult,
  OffsetIndexEntry,
  TimestampIndexEntry,
  SegmentState,
  IndexType,
} from './storage-types.js';

export {
  StorageError,
  validateStorageRecord,
  validateSegmentMetadata,
  DEFAULT_STORAGE_CONFIG,
} from './storage-types.js';

export { LogSegmentManager } from './log-segment.js';
export { SegmentManager } from './segment-manager.js';
export { StorageEngine } from './storage-engine.js';
