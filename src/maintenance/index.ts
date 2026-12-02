/**
 * Maintenance module exports
 *
 * Phase 8: Log Compaction & Retention
 */

export {
  CompactionState,
  Tombstone,
  CompactionProgress,
  KeyStats,
  CompactionStats,
  RetentionType,
  RetentionPolicy,
  RetentionEvaluation,
  MaintenanceConfig,
  MaintenanceError,
  validateRetentionPolicy,
  validateMaintenanceConfig,
  DEFAULT_MAINTENANCE_CONFIG,
} from './compaction-types';

export { LogCompactionManager } from './log-compaction';
export { RetentionManager } from './retention-manager';
export { MaintenanceScheduler } from './maintenance-scheduler';
export { MaintenanceEngine } from './maintenance-engine';
