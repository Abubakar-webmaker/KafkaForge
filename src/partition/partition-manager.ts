/**
 * Partition management
 *
 * Responsible for:
 * - Creating and tracking partitions
 * - Partition metadata
 * - Partition state management
 * - Thread-safe operations
 */

import {
  InvalidPartitionIdError,
  InvalidReplicaListError,
  PartitionNotFoundError,
} from './partition-errors.js';
import type { PartitionMetadata, CreatePartitionRequest } from './types.js';

/**
 * Partition Manager
 */
export class PartitionManager {
  // Key: "topicId:partitionId"
  private partitions: Map<string, PartitionMetadata> = new Map();
  // Key: topicId, Value: Set of partition IDs
  private partitionsByTopic: Map<string, Set<number>> = new Map();

  /**
   * Generate partition key
   */
  private getPartitionKey(topicId: string, partitionId: number): string {
    return `${topicId}:${partitionId}`;
  }

  /**
   * Validate partition ID
   * @throws {InvalidPartitionIdError}
   */
  private validatePartitionId(partitionId: number): void {
    if (!Number.isInteger(partitionId) || partitionId < 0) {
      throw new InvalidPartitionIdError(partitionId);
    }
  }

  /**
   * Validate replica list
   * @throws {InvalidReplicaListError}
   */
  private validateReplicaList(replicas: number[]): void {
    if (!Array.isArray(replicas) || replicas.length === 0) {
      throw new InvalidReplicaListError(replicas);
    }

    if (!replicas.every((r) => Number.isInteger(r) && r >= 0)) {
      throw new InvalidReplicaListError(replicas);
    }
  }

  /**
   * Create a partition
   * @throws Various partition errors
   */
  createPartition(request: CreatePartitionRequest): PartitionMetadata {
    this.validatePartitionId(request.partitionId);
    this.validateReplicaList(request.replicas);

    const key = this.getPartitionKey(request.topicId, request.partitionId);
    if (this.partitions.has(key)) {
      // Already exists, return existing
      const existing = this.partitions.get(key);
      if (existing) return existing;
    }

    const metadata: PartitionMetadata = {
      topicId: request.topicId,
      topicName: request.topicName,
      partitionId: request.partitionId,
      createdAt: Date.now(),
      state: 'ONLINE',
      replicas: request.replicas,
      leader: {
        leaderId: request.replicas[0] ?? 0,
        epoch: 0,
      },
      isr: {
        replicas: request.replicas,
        epoch: 0,
      },
    };

    this.partitions.set(key, metadata);

    // Track by topic
    if (!this.partitionsByTopic.has(request.topicId)) {
      this.partitionsByTopic.set(request.topicId, new Set());
    }
    this.partitionsByTopic.get(request.topicId)!.add(request.partitionId);

    return metadata;
  }

  /**
   * Get partition metadata
   * @throws {PartitionNotFoundError}
   */
  getPartition(topicId: string, partitionId: number): PartitionMetadata {
    this.validatePartitionId(partitionId);

    const key = this.getPartitionKey(topicId, partitionId);
    const metadata = this.partitions.get(key);

    if (!metadata) {
      throw new PartitionNotFoundError(topicId, partitionId);
    }

    return metadata;
  }

  /**
   * List partitions for a topic
   */
  listPartitionsByTopic(topicId: string): PartitionMetadata[] {
    const partitionIds = this.partitionsByTopic.get(topicId);
    if (!partitionIds) {
      return [];
    }

    const partitions: PartitionMetadata[] = [];
    for (const partitionId of Array.from(partitionIds).sort((a, b) => a - b)) {
      const key = this.getPartitionKey(topicId, partitionId);
      const metadata = this.partitions.get(key);
      if (metadata && metadata.state !== 'DELETED') {
        partitions.push(metadata);
      }
    }

    return partitions;
  }

  /**
   * Get partition count for topic
   */
  getPartitionCountByTopic(topicId: string): number {
    const partitions = this.listPartitionsByTopic(topicId);
    return partitions.length;
  }

  /**
   * Check if partition exists
   */
  partitionExists(topicId: string, partitionId: number): boolean {
    try {
      this.getPartition(topicId, partitionId);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Delete partition
   */
  deletePartition(topicId: string, partitionId: number): void {
    this.validatePartitionId(partitionId);

    const key = this.getPartitionKey(topicId, partitionId);
    const metadata = this.partitions.get(key);

    if (metadata) {
      metadata.state = 'DELETED';
      this.partitions.delete(key);
      this.partitionsByTopic.get(topicId)?.delete(partitionId);
    }
  }

  /**
   * Delete all partitions for a topic
   */
  deletePartitionsByTopic(topicId: string): void {
    const partitionIds = this.partitionsByTopic.get(topicId);
    if (partitionIds) {
      for (const partitionId of partitionIds) {
        this.deletePartition(topicId, partitionId);
      }
    }
    this.partitionsByTopic.delete(topicId);
  }

  /**
   * Clear all partitions (for testing)
   */
  clear(): void {
    this.partitions.clear();
    this.partitionsByTopic.clear();
  }
}
