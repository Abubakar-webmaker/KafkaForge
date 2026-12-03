/**
 * Replication module public exports
 *
 * Phase 4: Leader Election & Replication Foundation
 */

// Types
export type {
  ReplicaRole,
  ReplicaOperationalState,
  Replica,
  LeaderEpoch,
  ISRMetadata,
  HighWatermarkState,
  ReplicaProgress,
  ISRChange,
  LeaderElectionEvent,
  ReplicationStateSnapshot,
  ReplicationConfig,
  ReplicationMetrics,
} from './types.js';

export { DEFAULT_REPLICATION_CONFIG } from './types.js';

// Errors
export {
  ReplicationError,
  NoValidLeaderError,
  StaleLeaderError,
  InvalidReplicaAssignmentError,
  ReplicaNotFoundError,
  ISRMembershipError,
  OffsetValidationError,
  ReplicationStateError,
  isReplicationError,
} from './replication-errors.js';

// Managers
export { ReplicaManager } from './replica-manager.js';
export { LeaderElectionManager } from './leader-election.js';
export { ISRManager } from './isr-manager.js';
export { HighWatermarkManager } from './high-watermark.js';
export { ReplicationStateManager } from './replication-state.js';
