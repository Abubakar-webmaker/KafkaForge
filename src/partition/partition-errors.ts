/**
 * Partition domain errors
 */

import { BaseError } from '../errors/base-error.js';
import type { ErrorContext } from '../errors/base-error.js';

/**
 * Base partition error
 */
export class PartitionError extends BaseError {
  constructor(message: string, context: ErrorContext = {}, cause: Error | undefined = undefined) {
    super(message, 'PARTITION_ERROR', 'operational', context, cause);
    Object.setPrototypeOf(this, PartitionError.prototype);
  }
}

/**
 * Invalid partition ID error
 */
export class InvalidPartitionIdError extends PartitionError {
  constructor(partitionId: number, context: ErrorContext = {}) {
    super(
      `Invalid partition ID: ${partitionId} (must be >= 0)`,
      { ...context, partitionId }
    );
    Object.setPrototypeOf(this, InvalidPartitionIdError.prototype);
  }
}

/**
 * Partition not found error
 */
export class PartitionNotFoundError extends PartitionError {
  constructor(topicId: string, partitionId: number, context: ErrorContext = {}) {
    super(
      `Partition not found: topic=${topicId} partition=${partitionId}`,
      { ...context, topicId, partitionId }
    );
    Object.setPrototypeOf(this, PartitionNotFoundError.prototype);
  }
}

/**
 * Invalid replica list error
 */
export class InvalidReplicaListError extends PartitionError {
  constructor(replicas: number[], context: ErrorContext = {}) {
    super(
      `Invalid replica list: ${replicas.join(',')} (must be non-empty)`,
      { ...context, replicas }
    );
    Object.setPrototypeOf(this, InvalidReplicaListError.prototype);
  }
}

/**
 * Check if error is partition error
 */
export function isPartitionError(error: unknown): error is PartitionError {
  return error instanceof PartitionError;
}
