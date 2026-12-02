/**
 * Advanced Replication Module Exports
 *
 * Phase 9: Advanced Replication & Recovery
 */

export {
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
  REPLICATION_ERROR_CODES,
  ReplicationError,
  validateReplicationRequest,
  validateReplicationResponse,
  validateReplicaIdentity,
  validateISRState,
} from './replication-protocol';

export { ReplicaManager } from './replica-manager';
export { NetworkReplicationClient, NetworkReplicationServer } from './network-replication';
export { ReplicaRecoveryManager } from './replica-recovery';
export { LeaderCoordinator, type LeadershipState } from './leader-coordinator';
