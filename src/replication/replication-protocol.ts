/**
 * Replication Protocol - Advanced replication protocol types
 *
 * Phase 9: Advanced Replication & Recovery
 */

/**
 * Replica identity
 */
export interface ReplicaIdentity {
  brokerId: number;
  host: string;
  port: number;
}

/**
 * Replication request type
 */
export type ReplicationRequestType = 'FETCH' | 'APPEND' | 'TRUNCATE' | 'SYNC_OFFSET';

/**
 * Replication request
 */
export interface ReplicationRequest {
  type: ReplicationRequestType;
  correlationId: number;
  replicaId: number;
  leaderEpoch: number;
  topicName: string;
  partitionId: number;
  fromOffset: number;
  maxBytes: number;
  timestamp: number;
}

/**
 * Replication response status
 */
export type ReplicationResponseStatus = 'SUCCESS' | 'FAILURE' | 'NOT_LEADER' | 'STALE_EPOCH' | 'NOT_REPLICA';

/**
 * Replication response
 */
export interface ReplicationResponse {
  correlationId: number;
  status: ReplicationResponseStatus;
  leaderEpoch: number;
  highWatermark: number;
  endOffset: number;
  timestamp: number;
  error?: string;
}

/**
 * Replica state
 */
export type ReplicaState = 'HEALTHY' | 'LAGGING' | 'STALE' | 'RECOVERING' | 'OUT_OF_SYNC';

/**
 * Replica progress - Track replica offset progress
 */
export interface ReplicaProgress {
  replicaId: number;
  logEndOffset: number;
  lastFetchTime: number;
  lag: number;
  state: ReplicaState;
  leaderEpoch: number;
}

/**
 * Leader epoch - Track leadership changes
 */
export interface LeaderEpoch {
  epoch: number;
  leaderId: number;
  startOffset: number;
  createdAt: number;
}

/**
 * High watermark - Highest offset safely replicated
 */
export interface HighWatermark {
  offset: number;
  leaderEpoch: number;
  lastUpdatedAt: number;
}

/**
 * ISR (In-Sync Replicas) state
 */
export interface ISRState {
  topicName: string;
  partitionId: number;
  leader: number;
  replicas: number[];
  isr: number[]; // In-sync replicas
  leaderEpoch: number;
  lastUpdatedAt: number;
}

/**
 * Replica recovery state
 */
export interface ReplicaRecoveryState {
  replicaId: number;
  state: 'IDLE' | 'RECOVERING' | 'RECOVERED' | 'FAILED';
  startedAt: number;
  completedAt?: number;
  bytesRecovered: number;
  recordsRecovered: number;
  error?: string;
}

/**
 * Replication consistency check
 */
export interface ReplicationConsistencyCheck {
  topicName: string;
  partitionId: number;
  leaderOffset: number;
  replicaOffset: number;
  consistent: boolean;
  divergencePoint?: number;
}

/**
 * Replica synchronization status
 */
export interface ReplicaSyncStatus {
  replicaId: number;
  targetOffset: number;
  currentOffset: number;
  syncProgress: number; // percentage
  estimatedTimeMs: number;
  lastUpdateTime: number;
}

/**
 * Replication error codes
 */
export const REPLICATION_ERROR_CODES = {
  SUCCESS: 0,
  UNKNOWN_ERROR: 1,
  NOT_LEADER: 2,
  STALE_EPOCH: 3,
  NOT_REPLICA: 4,
  OFFSET_OUT_OF_RANGE: 5,
  NETWORK_ERROR: 6,
  PARTITION_NOT_FOUND: 7,
  INVALID_REPLICA: 8,
  TIMEOUT: 9,
  DUPLICATE_REQUEST: 10,
  INCONSISTENT_STATE: 11,
};

/**
 * Validation functions
 */
export function validateReplicationRequest(request: ReplicationRequest): boolean {
  if (!request) return false;
  if (!['FETCH', 'APPEND', 'TRUNCATE', 'SYNC_OFFSET'].includes(request.type)) return false;
  if (typeof request.correlationId !== 'number' || request.correlationId < 0) return false;
  if (typeof request.replicaId !== 'number' || request.replicaId < 0) return false;
  if (typeof request.leaderEpoch !== 'number' || request.leaderEpoch < 0) return false;
  if (typeof request.partitionId !== 'number' || request.partitionId < 0) return false;
  if (typeof request.fromOffset !== 'number' || request.fromOffset < 0) return false;
  if (typeof request.maxBytes !== 'number' || request.maxBytes <= 0) return false;
  return true;
}

export function validateReplicationResponse(response: ReplicationResponse): boolean {
  if (!response) return false;
  if (!['SUCCESS', 'FAILURE', 'NOT_LEADER', 'STALE_EPOCH', 'NOT_REPLICA'].includes(response.status)) return false;
  if (typeof response.correlationId !== 'number' || response.correlationId < 0) return false;
  if (typeof response.leaderEpoch !== 'number' || response.leaderEpoch < 0) return false;
  if (typeof response.highWatermark !== 'number' || response.highWatermark < 0) return false;
  if (typeof response.endOffset !== 'number' || response.endOffset < 0) return false;
  return true;
}

export function validateReplicaIdentity(replica: ReplicaIdentity): boolean {
  if (!replica) return false;
  if (typeof replica.brokerId !== 'number' || replica.brokerId < 0) return false;
  if (typeof replica.host !== 'string' || replica.host.length === 0) return false;
  if (typeof replica.port !== 'number' || replica.port <= 0 || replica.port > 65535) return false;
  return true;
}

export function validateISRState(isr: ISRState): boolean {
  if (!isr) return false;
  if (!isr.topicName || isr.topicName.length === 0) return false;
  if (typeof isr.partitionId !== 'number' || isr.partitionId < 0) return false;
  if (typeof isr.leader !== 'number' || isr.leader < 0) return false;
  if (!Array.isArray(isr.replicas)) return false;
  if (!Array.isArray(isr.isr)) return false;
  if (typeof isr.leaderEpoch !== 'number' || isr.leaderEpoch < 0) return false;
  // ISR must be subset of replicas
  for (const r of isr.isr) {
    if (!isr.replicas.includes(r)) return false;
  }
  // Leader must be in replicas
  if (!isr.replicas.includes(isr.leader)) return false;
  return true;
}

/**
 * Replication errors
 */
export class ReplicationError extends Error {
  constructor(
    message: string,
    public code: number,
    public context?: Record<string, any>
  ) {
    super(message);
    this.name = 'ReplicationError';
    Object.setPrototypeOf(this, ReplicationError.prototype);
  }
}
