/**
 * Maintenance module exports
 *
 * Phase 8: Log Compaction & Retention
 */

export type {
  CompactionState,
  Tombstone,
  CompactionProgress,
  KeyStats,
  CompactionStats,
  RetentionType,
  RetentionPolicy,
  RetentionEvaluation,
  MaintenanceConfig,
} from './compaction-types.js';

export {
  MaintenanceError,
  validateRetentionPolicy,
  validateMaintenanceConfig,
  DEFAULT_MAINTENANCE_CONFIG,
} from './compaction-types.js';

export { LogCompactionManager } from './log-compaction.js';
export { RetentionManager } from './retention-manager.js';
export { MaintenanceScheduler } from './maintenance-scheduler.js';
export { MaintenanceEngine } from './maintenance-engine.js';
