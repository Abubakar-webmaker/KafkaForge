/**
 * Replication domain types and interfaces
 *
 * Defines the core data structures for:
 * - Replica identity and state
 * - Leader election and epochs
 * - In-Sync Replicas (ISR) membership
 * - High watermark and offset tracking
 * - Replication state machine
 */

/**
 * Replica role in partition
 */
export type ReplicaRole = 'LEADER' | 'FOLLOWER';

/**
 * Replica operational state
 */
export type ReplicaOperationalState = 'ASSIGNED' | 'CATCHING_UP' | 'IN_SYNC' | 'FAILED' | 'RECOVERING';

/**
 * Replica information
 *
 * Tracks individual replica state including:
 * - Identity (brokerId)
 * - Role and operational state
 * - Log progress (startOffset, logEndOffset)
 * - Synchronization tracking
 * - Failure metrics
 */
export interface Replica {
  replicaId: number; // Broker ID
  role: ReplicaRole;
  state: ReplicaOperationalState;
  startOffset: number; // First offset assigned to this replica
  logEndOffset: number; // Latest offset in replica's log
  lastFetchTime?: number; // Last successful fetch from leader (ms)
  lastSyncTime?: number; // Last time replica was in-sync (ms)
  failureCount: number; // Consecutive failures
  recoveryAttempts: number; // Total recovery attempts
}

/**
 * Leader epoch
 *
 * Prevents stale leaders from modifying partition state.
 * Epoch increments on each leader election.
 */
export interface LeaderEpoch {
  epoch: number; // Monotonically increasing epoch number
  leaderId: number; // Current leader broker ID
  electedAt: number; // Election timestamp (ms)
  term: number; // Election term (monotonic)
}

/**
 * ISR (In-Sync Replicas) metadata
 *
 * Tracks the set of replicas that are caught up with the leader.
 * ISR changes are tracked with epoch for consistency.
 */
export interface ISRMetadata {
  replicas: Set<number>; // Set of replica IDs in ISR
  epoch: number; // ISR epoch (increments on membership change)
  changedAt: number; // Last change timestamp (ms)
}

/**
 * High watermark state
 *
 * Tracks committed offsets across replicas.
 * - HW (High Watermark): Minimum replicated offset across ISR
 * - LEO (Log End Offset): Latest offset on leader
 * - Committed Offset: Consumers can read up to this offset
 */
export interface HighWatermarkState {
  hw: number; // High watermark (committed across all in-sync replicas)
  leo: number; // Log end offset (latest on leader)
  committedOffset: number; // Offset for consumer consumption
  hwAdvancedAt: number; // Last HW advancement timestamp (ms)
}

/**
 * Replication progress for a replica
 */
export interface ReplicaProgress {
  replicaId: number;
  offset: number; // Current replicated offset
  timestamp: number; // When reported (ms)
}

/**
 * ISR change event
 */
export interface ISRChange {
  timestamp: number;
  epoch: number;
  addedReplicas: Set<number>;
  removedReplicas: Set<number>;
  currentISR: Set<number>;
}

/**
 * Leader election event
 */
export interface LeaderElectionEvent {
  timestamp: number;
  previousLeaderId: number | null;
  newLeaderId: number;
  newEpoch: number;
  reason: 'STARTUP' | 'FAILURE' | 'REELECTION' | 'RECOVERY';
}

/**
 * Replication state for a partition
 *
 * Unified state container for all replication aspects of a partition.
 * Manages:
 * - Replica collection and states
 * - Current leader and leadership epoch
 * - ISR membership and changes
 * - High watermark and offset tracking
 * - Failure tracking and recovery
 */
export interface ReplicationStateSnapshot {
  partitionId: number;
  topicId: string;
  topicName: string;
  
  // Replica collection
  replicas: Map<number, Replica>;
  replicaCount: number;
  
  // Leadership
  leader: LeaderEpoch;
  previousLeader: number | null;
  
  // ISR membership
  isr: ISRMetadata;
  
  // Offset tracking
  highWatermark: HighWatermarkState;
  
  // Failure tracking
  failedReplicas: Set<number>;
  recoverySchedule: Map<number, number>; // replicaId -> recovery time (ms)
  
  // Statistics
  electionCount: number;
  isrChangeCount: number;
  failoverCount: number;
  createdAt: number;
}

/**
 * Replication configuration
 *
 * Controls replication behavior and timeouts
 */
export interface ReplicationConfig {
  // ISR management
  replicaLagTimeMaxMs: number; // Max time before replica considered out-of-sync (default: 10000)
  replicaFetchMaxWaitMs: number; // Max wait for replica fetch (default: 500)
  
  // Failure handling
  maxFailureAttempts: number; // Max failures before replica marked FAILED (default: 3)
  failureRecoveryDelayMs: number; // Delay before attempting recovery (default: 5000)
  
  // Leader election
  leaderElectionTimeoutMs: number; // Timeout for leader election (default: 10000)
  
  // High watermark
  hwAdvanceIntervalMs: number; // Interval to check and advance HW (default: 1000)
}

/**
 * Default replication configuration
 */
export const DEFAULT_REPLICATION_CONFIG: ReplicationConfig = {
  replicaLagTimeMaxMs: 10000,
  replicaFetchMaxWaitMs: 500,
  maxFailureAttempts: 3,
  failureRecoveryDelayMs: 5000,
  leaderElectionTimeoutMs: 10000,
  hwAdvanceIntervalMs: 1000,
};

/**
 * Replication metrics
 */
export interface ReplicationMetrics {
  replicaCount: number;
  isrSize: number;
  failedReplicaCount: number;
  highWatermark: number;
  logEndOffset: number;
  electionCount: number;
  isrChangeCount: number;
}
