/**
 * Offset Manager
 *
 * Handle committed offset storage aur retrieval
 */

import type { CommittedOffset } from './consumer-group-types.js';

/**
 * Offset Manager
 *
 * Stores committed offsets per group/topic/partition
 */
export class OffsetManager {
  // Key: "groupId:topicId:partitionId"
  private offsets: Map<string, CommittedOffset> = new Map();

  /**
   * Generate offset key
   */
  private getOffsetKey(groupId: string, topicId: string, partitionId: number): string {
    return `${groupId}:${topicId}:${partitionId}`;
  }

  /**
   * Commit offset
   */
  commitOffset(offset: CommittedOffset): void {
    const key = this.getOffsetKey(offset.groupId, offset.topicId, offset.partitionId);

    // Only update if generation is newer or same
    const existing = this.offsets.get(key);
    if (existing && existing.generation > offset.generation) {
      return; // Ignore stale generation
    }

    this.offsets.set(key, offset);
  }

  /**
   * Commit multiple offsets (atomic)
   */
  commitOffsets(offsets: CommittedOffset[]): void {
    for (const offset of offsets) {
      this.commitOffset(offset);
    }
  }

  /**
   * Get committed offset
   */
  getOffset(groupId: string, topicId: string, partitionId: number): CommittedOffset | null {
    const key = this.getOffsetKey(groupId, topicId, partitionId);
    return this.offsets.get(key) ?? null;
  }

  /**
   * Get offset for partition
   */
  getPartitionOffset(groupId: string, topicId: string, partitionId: number): number {
    const offset = this.getOffset(groupId, topicId, partitionId);
    return offset?.offset ?? -1; // -1 means not found
  }

  /**
   * Get all offsets for group
   */
  getGroupOffsets(groupId: string): CommittedOffset[] {
    const offsets: CommittedOffset[] = [];

    for (const [, offset] of this.offsets) {
      if (offset.groupId === groupId) {
        offsets.push(offset);
      }
    }

    return offsets;
  }

  /**
   * Get all offsets for topic
   */
  getTopicOffsets(groupId: string, topicId: string): CommittedOffset[] {
    const offsets: CommittedOffset[] = [];

    for (const [, offset] of this.offsets) {
      if (offset.groupId === groupId && offset.topicId === topicId) {
        offsets.push(offset);
      }
    }

    return offsets;
  }

  /**
   * Check if offset committed
   */
  hasOffset(groupId: string, topicId: string, partitionId: number): boolean {
    const key = this.getOffsetKey(groupId, topicId, partitionId);
    return this.offsets.has(key);
  }

  /**
   * Delete offset
   */
  deleteOffset(groupId: string, topicId: string, partitionId: number): void {
    const key = this.getOffsetKey(groupId, topicId, partitionId);
    this.offsets.delete(key);
  }

  /**
   * Delete all offsets for group
   */
  deleteGroupOffsets(groupId: string): void {
    const keysToDelete: string[] = [];

    for (const [key, offset] of this.offsets) {
      if (offset.groupId === groupId) {
        keysToDelete.push(key);
      }
    }

    for (const key of keysToDelete) {
      this.offsets.delete(key);
    }
  }

  /**
   * Validate offset
   */
  validateOffset(groupId: string, topicId: string, partitionId: number, offset: number): boolean {
    if (offset < 0) return false;

    // Check if offset exists in committed offsets
    const committed = this.getOffset(groupId, topicId, partitionId);
    return committed !== null && committed.offset >= 0;
  }

  /**
   * Get offset lag (committed vs high watermark)
   */
  getOffsetLag(groupId: string, topicId: string, partitionId: number, highWatermark: number): number {
    const committed = this.getPartitionOffset(groupId, topicId, partitionId);
    if (committed < 0) return -1; // Not committed yet

    return highWatermark - committed;
  }

  /**
   * Get all offsets for partition across all groups
   */
  getPartitionOffsets(topicId: string, partitionId: number): CommittedOffset[] {
    const offsets: CommittedOffset[] = [];

    for (const [, offset] of this.offsets) {
      if (offset.topicId === topicId && offset.partitionId === partitionId) {
        offsets.push(offset);
      }
    }

    return offsets;
  }

  /**
   * Get offset count for group
   */
  getGroupOffsetCount(groupId: string): number {
    return this.getGroupOffsets(groupId).length;
  }

  /**
   * Get total offset count
   */
  getTotalOffsetCount(): number {
    return this.offsets.size;
  }

  /**
   * Clear all offsets (for testing)
   */
  clear(): void {
    this.offsets.clear();
  }

  /**
   * Get offset metrics
   */
  getMetrics() {
    return {
      totalOffsets: this.offsets.size,
      groups: new Set(
        Array.from(this.offsets.values()).map(o => o.groupId)
      ).size,
      topics: new Set(
        Array.from(this.offsets.values()).map(o => o.topicId)
      ).size,
    };
  }
}
