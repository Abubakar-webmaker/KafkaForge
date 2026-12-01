/**
 * Topic domain errors
 */

import { BaseError } from '../errors/base-error.js';
import type { ErrorContext } from '../errors/base-error.js';

/**
 * Base topic error
 */
export class TopicError extends BaseError {
  constructor(message: string, context: ErrorContext = {}, cause: Error | undefined = undefined) {
    super(message, 'TOPIC_ERROR', 'operational', context, cause);
    Object.setPrototypeOf(this, TopicError.prototype);
  }
}

/**
 * Invalid topic name error
 */
export class InvalidTopicNameError extends TopicError {
  constructor(topicName: string, reason?: string, context: ErrorContext = {}) {
    super(
      `Invalid topic name: ${topicName}${reason ? ` (${reason})` : ''}`,
      { ...context, topicName, reason }
    );
    Object.setPrototypeOf(this, InvalidTopicNameError.prototype);
  }
}

/**
 * Topic already exists error
 */
export class TopicAlreadyExistsError extends TopicError {
  constructor(topicName: string, context: ErrorContext = {}) {
    super(
      `Topic already exists: ${topicName}`,
      { ...context, topicName }
    );
    Object.setPrototypeOf(this, TopicAlreadyExistsError.prototype);
  }
}

/**
 * Topic not found error
 */
export class TopicNotFoundError extends TopicError {
  constructor(topicName: string, context: ErrorContext = {}) {
    super(
      `Topic not found: ${topicName}`,
      { ...context, topicName }
    );
    Object.setPrototypeOf(this, TopicNotFoundError.prototype);
  }
}

/**
 * Invalid partition count error
 */
export class InvalidPartitionCountError extends TopicError {
  constructor(count: number, context: ErrorContext = {}) {
    super(
      `Invalid partition count: ${count} (must be > 0)`,
      { ...context, count }
    );
    Object.setPrototypeOf(this, InvalidPartitionCountError.prototype);
  }
}

/**
 * Invalid replication factor error
 */
export class InvalidReplicationFactorError extends TopicError {
  constructor(factor: number, context: ErrorContext = {}) {
    super(
      `Invalid replication factor: ${factor} (must be > 0)`,
      { ...context, factor }
    );
    Object.setPrototypeOf(this, InvalidReplicationFactorError.prototype);
  }
}

/**
 * Topic state invalid error
 */
export class TopicStateInvalidError extends TopicError {
  constructor(topicName: string, state: string, context: ErrorContext = {}) {
    super(
      `Topic in invalid state: ${topicName} (${state})`,
      { ...context, topicName, state }
    );
    Object.setPrototypeOf(this, TopicStateInvalidError.prototype);
  }
}

/**
 * Check if error is topic error
 */
export function isTopicError(error: unknown): error is TopicError {
  return error instanceof TopicError;
}
