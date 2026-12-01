/**
 * Topic domain types and interfaces
 */

/**
 * Topic state lifecycle
 */
export type TopicState = 'CREATED' | 'ACTIVE' | 'DELETING' | 'DELETED';

/**
 * Topic configuration
 */
export interface TopicConfig {
  // Retention policy
  retentionMs?: number; // -1 for infinite
  retentionBytes?: number; // -1 for infinite
  
  // Segment policy
  segmentMs?: number;
  segmentBytes?: number;
  
  // Cleanup policy
  cleanupPolicy?: 'delete' | 'compact';
  
  // Compression
  compressionType?: 'snappy' | 'gzip' | 'lz4' | 'zstd' | 'uncompressed';
  
  // Min insync replicas
  minInsyncReplicas?: number;
}

/**
 * Topic metadata
 */
export interface TopicMetadata {
  name: string;
  topicId: string;
  partitionCount: number;
  replicationFactor: number;
  createdAt: number; // Milliseconds since epoch
  state: TopicState;
  config: TopicConfig;
}

/**
 * Topic creation request
 */
export interface CreateTopicRequest {
  name: string;
  partitionCount: number;
  replicationFactor: number;
  config?: TopicConfig;
}

/**
 * Topic result
 */
export interface TopicResult {
  success: boolean;
  topicId?: string;
  error?: string;
  code?: number; // Kafka error code
}
