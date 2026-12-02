/**
 * Log Compaction types aur interfaces
 *
 * Phase 8: Log Compaction & Retention
 */

/**
 * Compaction state
 */
export type CompactionState = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';

/**
 * Tombstone - null value record (deleted key marker)
 */
export interface Tombstone {
  key: Buffer;
  offset: number;
  timestamp: number;
  createdAt: number;
  expiresAt?: number;
}

/**
 * Compaction progress tracking
 */
export interface CompactionProgress {
  topicName: string;
  partitionId: number;
  state: CompactionState;
  startedAt: number;
  completedAt?: number;
  inputSegments: number;
  outputSegments: number;
  recordsRead: number;
  recordsRetained: number;
  recordsDiscarded: number;
  bytesRead: number;
  bytesWritten: number;
  error?: string;
}

/**
 * Key stats for compaction
 */
export interface KeyStats {
  key: Buffer;
  latestOffset: number;
  latestTimestamp: number;
  isTombstone: boolean;
  occurrences: number;
}

/**
 * Compaction statistics
 */
export interface CompactionStats {
  topicName: string;
  partitionId: number;
  uniqueKeys: number;
  totalRecords: number;
  tombstones: number;
  estimatedReduction: number; // percentage
  estimatedByteSavings: number;
}

/**
 * Retention policy type
 */
export type RetentionType = 'TIME' | 'SIZE' | 'SEGMENT_COUNT';

/**
 * Retention configuration
 */
export interface RetentionPolicy {
  topicName?: string; // null = default
  type: RetentionType;
  value: number; // ms for TIME, bytes for SIZE, count for SEGMENT_COUNT
  tombstoneRetentionMs?: number; // How long to keep tombstones (default: unlimited)
}

/**
 * Retention evaluation result
 */
export interface RetentionEvaluation {
  topicName: string;
  partitionId: number;
  policies: RetentionPolicy[];
  eligibleSegments: Array<{
    baseOffset: number;
    reason: string;
  }>;
  estimatedBytesToFree: number;
}

/**
 * Maintenance configuration
 */
export interface MaintenanceConfig {
  compactionEnabled: boolean;
  compactionCheckIntervalMs: number; // How often to check for compaction
  compactionMaxConcurrency: number; // Max parallel compactions
  retentionEnabled: boolean;
  retentionCheckIntervalMs: number;
  defaultRetentionMs?: number; // Default time retention
  defaultRetentionBytes?: number; // Default size retention
  tombstoneRetentionMs?: number; // How long to keep tombstones
  compactionProgressCheckMs: number; // How often to check compaction progress
}

/**
 * Default maintenance config
 */
export const DEFAULT_MAINTENANCE_CONFIG: MaintenanceConfig = {
  compactionEnabled: true,
  compactionCheckIntervalMs: 60 * 1000, // 1 minute
  compactionMaxConcurrency: 2,
  retentionEnabled: true,
  retentionCheckIntervalMs: 60 * 1000, // 1 minute
  defaultRetentionMs: 7 * 24 * 60 * 60 * 1000, // 7 days
  defaultRetentionBytes: undefined as unknown as number, // No size limit by default
  tombstoneRetentionMs: 24 * 60 * 60 * 1000, // 1 day
  compactionProgressCheckMs: 5 * 1000, // 5 seconds
};

/**
 * Maintenance errors
 */
export class MaintenanceError extends Error {
  constructor(
    message: string,
    public code: string,
    public context?: Record<string, any>
  ) {
    super(message);
    this.name = 'MaintenanceError';
    Object.setPrototypeOf(this, MaintenanceError.prototype);
  }
}

/**
 * Validation functions
 */
export function validateRetentionPolicy(policy: RetentionPolicy): boolean {
  if (!policy) return false;
  if (!['TIME', 'SIZE', 'SEGMENT_COUNT'].includes(policy.type)) return false;
  if (typeof policy.value !== 'number' || policy.value <= 0) return false;
  if (policy.tombstoneRetentionMs !== undefined && policy.tombstoneRetentionMs < 0) return false;
  return true;
}

export function validateMaintenanceConfig(config: MaintenanceConfig): boolean {
  if (!config) return false;
  if (typeof config.compactionEnabled !== 'boolean') return false;
  if (typeof config.retentionEnabled !== 'boolean') return false;
  if (typeof config.compactionCheckIntervalMs !== 'number' || config.compactionCheckIntervalMs <= 0)
    return false;
  if (typeof config.retentionCheckIntervalMs !== 'number' || config.retentionCheckIntervalMs <= 0)
    return false;
  if (typeof config.compactionMaxConcurrency !== 'number' || config.compactionMaxConcurrency < 1)
    return false;
  return true;
}
