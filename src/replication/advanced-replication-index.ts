/**
 * Advanced Replication Module Exports
 *
 * Phase 9: Advanced Replication & Recovery
 */

export type {
  ReplicaIdentity,
  ReplicationRequestType,
  ReplicationRequest,
  ReplicationResponseStatus,
  ReplicationResponse,
  ReplicaState,
  ReplicaProgress,
  LeaderEpoch,
  HighWatermark,
  ISRState,
  ReplicaRecoveryState,
  ReplicationConsistencyCheck,
  ReplicaSyncStatus,
} from './replication-protocol.js';

export {
  REPLICATION_ERROR_CODES,
  ReplicationError,
  validateReplicationRequest,
  validateReplicationResponse,
  validateReplicaIdentity,
  validateISRState,
} from './replication-protocol.js';

export { ReplicaManager } from './replica-manager.js';
export { NetworkReplicationClient, NetworkReplicationServer } from './network-replication.js';
export { ReplicaRecoveryManager } from './replica-recovery.js';
export { LeaderCoordinator, type LeadershipState } from './leader-coordinator.js';
