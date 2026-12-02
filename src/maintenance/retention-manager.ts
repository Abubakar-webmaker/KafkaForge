/**
 * Retention Manager - Time/size/count based retention
 *
 * Phase 8: Log Compaction & Retention
 */

import type { RetentionPolicy, RetentionEvaluation } from './compaction-types.js';
import { MaintenanceError, validateRetentionPolicy } from './compaction-types.js';
import { SegmentManager } from '../storage/segment-manager.js';

/**
 * RetentionManager - Apply retention policies
 */
export class RetentionManager {
  private segmentManager: SegmentManager;
  private policies: RetentionPolicy[];

  constructor(segmentManager: SegmentManager, policies: RetentionPolicy[] = []) {
    this.segmentManager = segmentManager;
    this.policies = policies.filter((p) => validateRetentionPolicy(p));
  }

  /**
   * Add karo retention policy
   */
  addPolicy(policy: RetentionPolicy): void {
    if (validateRetentionPolicy(policy)) {
      this.policies.push(policy);
    } else {
      throw new MaintenanceError('Invalid retention policy', 'INVALID_POLICY', { policy });
    }
  }

  /**
   * Evaluate karo retention eligibility
   */
  async evaluateRetention(): Promise<RetentionEvaluation> {
    const plog = this.segmentManager.getPartitionLog();
    const evaluation: RetentionEvaluation = {
      topicName: plog.topicName,
      partitionId: plog.partitionId,
      policies: this.policies,
      eligibleSegments: [],
      estimatedBytesToFree: 0,
    };

    if (this.policies.length === 0) {
      return evaluation;
    }

    const segments = this.segmentManager.getAllSegments();
    const now = Date.now();

    // Check each segment against policies
    for (const segment of segments) {
      const metadata = segment.getMetadata();

      // Don't delete active segment
      if (segment.getSegment().isActive) {
        continue;
      }

      // Skip most recent segment
      if (metadata.baseOffset === segments[segments.length - 1]?.getMetadata().baseOffset) {
        continue;
      }

      let shouldDelete = false;
      let reason = '';

      // Check TIME policy
      const timePolicy = this.policies.find((p) => p.type === 'TIME');
      if (timePolicy && metadata.rolledAt) {
        const ageMs = now - metadata.rolledAt;
        if (ageMs > timePolicy.value) {
          shouldDelete = true;
          reason = `Exceeds time retention: ${ageMs}ms > ${timePolicy.value}ms`;
        }
      }

      // Check SIZE policy
      const sizePolicy = this.policies.find((p) => p.type === 'SIZE');
      if (sizePolicy && !shouldDelete) {
        // Calculate total size of all segments after this one
        let totalSize = 0;
        for (let i = segments.indexOf(segment) + 1; i < segments.length; i++) {
          totalSize += segments[i]?.getMetadata().size ?? 0;
        }

        if (totalSize > sizePolicy.value) {
          shouldDelete = true;
          reason = `Exceeds size retention: ${totalSize} > ${sizePolicy.value}`;
        }
      }

      // Check SEGMENT_COUNT policy
      const countPolicy = this.policies.find((p) => p.type === 'SEGMENT_COUNT');
      if (countPolicy && !shouldDelete) {
        // Count active segments after this one
        const activeAfter = segments
          .slice(segments.indexOf(segment) + 1)
          .filter((s) => !s.getSegment().isActive).length;

        if (activeAfter > countPolicy.value) {
          shouldDelete = true;
          reason = `Exceeds segment count retention: ${activeAfter} > ${countPolicy.value}`;
        }
      }

      if (shouldDelete) {
        evaluation.eligibleSegments.push({
          baseOffset: metadata.baseOffset,
          reason,
        });
        evaluation.estimatedBytesToFree += metadata.size;
      }
    }

    return evaluation;
  }

  /**
   * Apply karo retention policies
   */
  async applyRetention(): Promise<number> {
    const evaluation = await this.evaluateRetention();
    let deletedCount = 0;

    for (const eligible of evaluation.eligibleSegments) {
      try {
        const segment = this.segmentManager.getSegment(eligible.baseOffset);
        if (segment) {
          await segment.delete();
          deletedCount++;
        }
      } catch (error) {
        console.error(`Error deleting segment ${eligible.baseOffset}:`, error);
      }
    }

    return deletedCount;
  }

  /**
   * Check karo kya retention needed
   */
  async isRetentionNeeded(): Promise<boolean> {
    const evaluation = await this.evaluateRetention();
    return evaluation.eligibleSegments.length > 0;
  }

  /**
   * Get policies
   */
  getPolicies(): RetentionPolicy[] {
    return [...this.policies];
  }

  /**
   * Clear policies
   */
  clearPolicies(): void {
    this.policies = [];
  }
}
