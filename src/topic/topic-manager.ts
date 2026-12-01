/**
 * Topic management
 *
 * Responsible for:
 * - Creating and deleting topics
 * - Validating topic names
 * - Storing topic metadata
 * - Listing topics
 * - Thread-safe operations
 */

import { generateId } from '../utils/id.js';
import {
  InvalidTopicNameError,
  InvalidPartitionCountError,
  InvalidReplicationFactorError,
  TopicAlreadyExistsError,
  TopicNotFoundError,
} from './topic-errors.js';
import type { TopicMetadata, CreateTopicRequest } from './types.js';

/**
 * Topic name validation rules
 */
const TOPIC_NAME_MIN_LENGTH = 1;
const TOPIC_NAME_MAX_LENGTH = 249;
const TOPIC_NAME_PATTERN = /^[a-zA-Z0-9._-]+$/;
const RESERVED_TOPICS = new Set(['__consumer_offsets', '__transaction_state']);

/**
 * Topic Manager
 */
export class TopicManager {
  private topics: Map<string, TopicMetadata> = new Map();
  private topicsByNameLower: Map<string, string> = new Map(); // case-insensitive lookup

  /**
   * Validate topic name
   * @throws {InvalidTopicNameError}
   */
  private validateTopicName(name: string): void {
    if (!name || name.length === 0) {
      throw new InvalidTopicNameError(name, 'Topic name cannot be empty');
    }

    if (name.length < TOPIC_NAME_MIN_LENGTH) {
      throw new InvalidTopicNameError(name, `Minimum length is ${TOPIC_NAME_MIN_LENGTH}`);
    }

    if (name.length > TOPIC_NAME_MAX_LENGTH) {
      throw new InvalidTopicNameError(name, `Maximum length is ${TOPIC_NAME_MAX_LENGTH}`);
    }

    if (!TOPIC_NAME_PATTERN.test(name)) {
      throw new InvalidTopicNameError(
        name,
        'Must contain only alphanumeric characters, dots, hyphens, and underscores'
      );
    }

    if (RESERVED_TOPICS.has(name)) {
      throw new InvalidTopicNameError(name, 'Topic name is reserved');
    }
  }

  /**
   * Validate partition count
   * @throws {InvalidPartitionCountError}
   */
  private validatePartitionCount(count: number): void {
    if (!Number.isInteger(count) || count <= 0) {
      throw new InvalidPartitionCountError(count);
    }
  }

  /**
   * Validate replication factor
   * @throws {InvalidReplicationFactorError}
   */
  private validateReplicationFactor(factor: number): void {
    if (!Number.isInteger(factor) || factor <= 0) {
      throw new InvalidReplicationFactorError(factor);
    }
  }

  /**
   * Create a topic
   * @throws Various topic errors
   */
  createTopic(request: CreateTopicRequest): TopicMetadata {
    this.validateTopicName(request.name);
    this.validatePartitionCount(request.partitionCount);
    this.validateReplicationFactor(request.replicationFactor);

    const nameLower = request.name.toLowerCase();
    if (this.topicsByNameLower.has(nameLower)) {
      throw new TopicAlreadyExistsError(request.name);
    }

    const topicId = generateId();
    const now = Date.now();

    const metadata: TopicMetadata = {
      name: request.name,
      topicId,
      partitionCount: request.partitionCount,
      replicationFactor: request.replicationFactor,
      createdAt: now,
      state: 'ACTIVE',
      config: request.config || {},
    };

    this.topics.set(topicId, metadata);
    this.topicsByNameLower.set(nameLower, topicId);

    return metadata;
  }

  /**
   * Delete a topic by name
   * @throws {TopicNotFoundError}
   */
  deleteTopic(name: string): void {
    const nameLower = name.toLowerCase();
    const topicId = this.topicsByNameLower.get(nameLower);

    if (!topicId) {
      throw new TopicNotFoundError(name);
    }

    const metadata = this.topics.get(topicId);
    if (!metadata) {
      throw new TopicNotFoundError(name);
    }

    // Mark as deleted
    metadata.state = 'DELETED';
    this.topics.delete(topicId);
    this.topicsByNameLower.delete(nameLower);
  }

  /**
   * Check if topic exists
   */
  topicExists(name: string): boolean {
    return this.topicsByNameLower.has(name.toLowerCase());
  }

  /**
   * Get topic metadata by name
   * @throws {TopicNotFoundError}
   */
  getTopic(name: string): TopicMetadata {
    const nameLower = name.toLowerCase();
    const topicId = this.topicsByNameLower.get(nameLower);

    if (!topicId) {
      throw new TopicNotFoundError(name);
    }

    const metadata = this.topics.get(topicId);
    if (!metadata) {
      throw new TopicNotFoundError(name);
    }

    return metadata;
  }

  /**
   * Get topic metadata by ID
   * @throws {TopicNotFoundError}
   */
  getTopicById(topicId: string): TopicMetadata {
    const metadata = this.topics.get(topicId);
    if (!metadata) {
      throw new TopicNotFoundError(`<id:${topicId}>`);
    }
    return metadata;
  }

  /**
   * List all topics
   */
  listTopics(): TopicMetadata[] {
    return Array.from(this.topics.values()).filter((t) => t.state !== 'DELETED');
  }

  /**
   * Get topic count
   */
  getTopicCount(): number {
    return Array.from(this.topics.values()).filter((t) => t.state !== 'DELETED').length;
  }

  /**
   * Clear all topics (for testing)
   */
  clear(): void {
    this.topics.clear();
    this.topicsByNameLower.clear();
  }
}
