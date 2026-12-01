/**
 * Topic management public exports
 */

export { TopicManager } from './topic-manager.js';
export type { TopicMetadata, TopicConfig, CreateTopicRequest, TopicResult } from './types.js';
export type { TopicState } from './types.js';
export {
  TopicError,
  InvalidTopicNameError,
  TopicAlreadyExistsError,
  TopicNotFoundError,
  InvalidPartitionCountError,
  InvalidReplicationFactorError,
  TopicStateInvalidError,
  isTopicError,
} from './topic-errors.js';
