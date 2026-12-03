/**
 * Replication-specific errors
 */

import { BaseError } from '../errors/base-error.js';
import type { ErrorContext } from '../errors/base-error.js';

/**
 * Base replication error
 */
export class ReplicationError extends BaseError {
  constructor(message: string, context: ErrorContext = {}, cause: Error | undefined = undefined) {
    super(message, 'REPLICATION_ERROR', 'operational', context, cause);
    Object.setPrototypeOf(this, ReplicationError.prototype);
  }
}

/**
 * No valid leader available error
 */
export class NoValidLeaderError extends ReplicationError {
  constructor(topicId: string, partitionId: number, reason?: string, context: ErrorContext = {}) {
    super(
      `No valid leader for partition: topic=${topicId}, partition=${partitionId}${reason ? ` (${reason})` : ''}`,
      { ...context, topicId, partitionId, reason }
    );
    Object.setPrototypeOf(this, NoValidLeaderError.prototype);
  }
}

/**
 * Stale leader detected error
 */
export class StaleLeaderError extends ReplicationError {
  constructor(topicId: string, partitionId: number, currentEpoch: number, staleEpoch: number, context: ErrorContext = {}) {
    super(
      `Stale leader detected: topic=${topicId}, partition=${partitionId}, current epoch=${currentEpoch}, stale epoch=${staleEpoch}`,
      { ...context, topicId, partitionId, currentEpoch, staleEpoch }
    );
    Object.setPrototypeOf(this, StaleLeaderError.prototype);
  }
}

/**
 * Invalid replica assignment error
 */
export class InvalidReplicaAssignmentError extends ReplicationError {
  constructor(replicas: number[], reason?: string, context: ErrorContext = {}) {
    super(
      `Invalid replica assignment: [${replicas.join(',')}]${reason ? ` (${reason})` : ''}`,
      { ...context, replicas, reason }
    );
    Object.setPrototypeOf(this, InvalidReplicaAssignmentError.prototype);
  }
}

/**
 * Replica not found error
 */
export class ReplicaNotFoundError extends ReplicationError {
  constructor(replicaId: number, context: ErrorContext = {}) {
    super(
      `Replica not found: ${replicaId}`,
      { ...context, replicaId }
    );
    Object.setPrototypeOf(this, ReplicaNotFoundError.prototype);
  }
}

/**
 * ISR membership change error
 */
export class ISRMembershipError extends ReplicationError {
  constructor(topicId: string, partitionId: number, replicaId: number, operation: string, context: ErrorContext = {}) {
    super(
      `ISR membership error: topic=${topicId}, partition=${partitionId}, replica=${replicaId}, operation=${operation}`,
      { ...context, topicId, partitionId, replicaId, operation }
    );
    Object.setPrototypeOf(this, ISRMembershipError.prototype);
  }
}

/**
 * Offset validation error
 */
export class OffsetValidationError extends ReplicationError {
  constructor(offset: number, minOffset: number, maxOffset: number, context: ErrorContext = {}) {
    super(
      `Offset validation failed: ${offset} (valid range: ${minOffset}-${maxOffset})`,
      { ...context, offset, minOffset, maxOffset }
    );
    Object.setPrototypeOf(this, OffsetValidationError.prototype);
  }
}

/**
 * Replication state error
 */
export class ReplicationStateError extends ReplicationError {
  constructor(topicId: string, partitionId: number, message: string, context: ErrorContext = {}) {
    super(
      `Replication state error: topic=${topicId}, partition=${partitionId}: ${message}`,
      { ...context, topicId, partitionId }
    );
    Object.setPrototypeOf(this, ReplicationStateError.prototype);
  }
}

/**
 * Check if error is replication error
 */
export function isReplicationError(error: unknown): error is ReplicationError {
  return error instanceof ReplicationError;
}
