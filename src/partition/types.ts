/**
 * Partition domain types and interfaces
 */

/**
 * Partition state
 */
export type PartitionState = 'NEW' | 'ONLINE' | 'OFFLINE' | 'ASSIGNED' | 'REASSIGNING' | 'DELETED';

/**
 * Leader metadata
 * Phase 3: Placeholder for future replication
 */
export interface LeaderMetadata {
  leaderId: number;
  epoch: number;
}

/**
 * In-sync replica metadata
 * Phase 3: Placeholder for future replication
 */
export interface IsrMetadata {
  replicas: number[];
  epoch: number;
}

/**
 * Partition metadata
 */
export interface PartitionMetadata {
  topicId: string;
  topicName: string;
  partitionId: number;
  createdAt: number;
  state: PartitionState;
  leader?: LeaderMetadata;
  isr?: IsrMetadata;
  replicas: number[];
}

/**
 * Partition creation request
 */
export interface CreatePartitionRequest {
  topicId: string;
  topicName: string;
  partitionId: number;
  replicas: number[];
}

/**
 * Partition lookup by ID
 */
export interface PartitionLookup {
  topicId: string;
  partitionId: number;
}
