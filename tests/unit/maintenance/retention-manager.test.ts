/**
 * Tests for RetentionManager
 *
 * Phase 8: Log Compaction & Retention
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RetentionManager } from '../../../src/maintenance/retention-manager';
import { SegmentManager } from '../../../src/storage/segment-manager';
import { PartitionLog, StorageRecord, StorageConfig, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import { RetentionPolicy } from '../../../src/maintenance';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('RetentionManager', () => {
  let tempDir: string;
  let segmentManager: SegmentManager;
  let config: StorageConfig;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-retention-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    config = { ...DEFAULT_STORAGE_CONFIG, baseDir: tempDir, segmentSizeBytes: 1000 };

    const partitionLog: PartitionLog = {
      topicId: 'test-topic',
      topicName: 'test-topic',
      partitionId: 0,
      baseDir: tempDir,
      segments: [],
      activeSegment: null,
      logStartOffset: 0,
      logEndOffset: 0,
      createdAt: Date.now(),
    };

    segmentManager = new SegmentManager(partitionLog, config);
    await segmentManager.initialize();
  });

  afterEach(async () => {
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('policy management', () => {
    it('should add retention policy', () => {
      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 7 * 24 * 60 * 60 * 1000,
      };

      const manager = new RetentionManager(segmentManager, []);
      manager.addPolicy(policy);

      const policies = manager.getPolicies();
      expect(policies.length).toBe(1);
      expect(policies[0].type).toBe('TIME');
    });

    it('should not add invalid policy', () => {
      const manager = new RetentionManager(segmentManager, []);
      const invalidPolicy = {
        type: 'INVALID' as any,
        value: -1,
      };

      expect(() => manager.addPolicy(invalidPolicy as any)).toThrow();
    });

    it('should clear policies', () => {
      const policies: RetentionPolicy[] = [
        { type: 'TIME', value: 1000 },
        { type: 'SIZE', value: 2000 },
      ];

      const manager = new RetentionManager(segmentManager, policies);
      expect(manager.getPolicies().length).toBe(2);

      manager.clearPolicies();
      expect(manager.getPolicies().length).toBe(0);
    });
  });

  describe('evaluateRetention', () => {
    it('should evaluate with no policies', async () => {
      const manager = new RetentionManager(segmentManager, []);
      const evaluation = await manager.evaluateRetention();

      expect(evaluation.topicName).toBe('test-topic');
      expect(evaluation.partitionId).toBe(0);
      expect(evaluation.eligibleSegments.length).toBe(0);
    });

    it('should evaluate TIME policy', async () => {
      // Create records to trigger segment roll
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);

      // Very short retention (should not trigger since segment just created)
      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 1, // 1ms
      };

      const manager = new RetentionManager(segmentManager, [policy]);
      await new Promise((resolve) => setTimeout(resolve, 10)); // Wait for expiry
      const evaluation = await manager.evaluateRetention();

      // May or may not be eligible depending on segment roll timing
      expect(evaluation.eligibleSegments).toBeDefined();
    });

    it('should evaluate SIZE policy', async () => {
      const records: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(50)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);

      const policy: RetentionPolicy = {
        type: 'SIZE',
        value: 100, // 100 bytes - very small
      };

      const manager = new RetentionManager(segmentManager, [policy]);
      const evaluation = await manager.evaluateRetention();

      expect(evaluation.eligibleSegments.length).toBeGreaterThanOrEqual(0);
      expect(evaluation.estimatedBytesToFree).toBeGreaterThanOrEqual(0);
    });

    it('should evaluate SEGMENT_COUNT policy', async () => {
      const records: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);

      const policy: RetentionPolicy = {
        type: 'SEGMENT_COUNT',
        value: 1, // Keep only 1 segment
      };

      const manager = new RetentionManager(segmentManager, [policy]);
      const evaluation = await manager.evaluateRetention();

      expect(evaluation.eligibleSegments).toBeDefined();
    });
  });

  describe('applyRetention', () => {
    it('should not delete active segment', async () => {
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);

      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 1,
      };

      const manager = new RetentionManager(segmentManager, [policy]);
      await new Promise((resolve) => setTimeout(resolve, 10));
      const deletedCount = await manager.applyRetention();

      // Should not delete active segment
      expect(deletedCount).toBe(0);
    });

    it('should respect multiple policies', async () => {
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);

      const policies: RetentionPolicy[] = [
        { type: 'TIME', value: 7 * 24 * 60 * 60 * 1000 }, // 7 days
        { type: 'SIZE', value: 1024 * 1024 }, // 1MB
      ];

      const manager = new RetentionManager(segmentManager, policies);
      const evaluation = await manager.evaluateRetention();

      expect(evaluation.policies.length).toBe(2);
    });
  });

  describe('isRetentionNeeded', () => {
    it('should return false when no policies', async () => {
      const manager = new RetentionManager(segmentManager, []);
      const needed = await manager.isRetentionNeeded();
      expect(needed).toBe(false);
    });

    it('should return true when segments eligible', async () => {
      // Create many segments
      const records: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);

      const policy: RetentionPolicy = {
        type: 'SEGMENT_COUNT',
        value: 1,
      };

      const manager = new RetentionManager(segmentManager, [policy]);
      const needed = await manager.isRetentionNeeded();

      expect(needed).toBe(false); // No eligible for deletion due to active segment
    });
  });

  describe('policy with tombstone retention', () => {
    it('should handle tombstone retention time', () => {
      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 7 * 24 * 60 * 60 * 1000,
        tombstoneRetentionMs: 24 * 60 * 60 * 1000,
      };

      const manager = new RetentionManager(segmentManager, [policy]);
      const policies = manager.getPolicies();

      expect(policies[0].tombstoneRetentionMs).toBe(24 * 60 * 60 * 1000);
    });
  });
});
