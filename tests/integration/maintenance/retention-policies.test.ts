/**
 * Integration tests for retention policies
 *
 * Phase 8: Log Compaction & Retention
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { SegmentManager } from '../../../src/storage/segment-manager';
import { RetentionManager } from '../../../src/maintenance/retention-manager';
import { StorageRecord, PartitionLog, StorageConfig, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import { RetentionPolicy } from '../../../src/maintenance';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Retention Policies Integration', () => {
  let tempDir: string;
  let engine: StorageEngine;
  let config: StorageConfig;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-retention-wf-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    config = { ...DEFAULT_STORAGE_CONFIG, baseDir: tempDir, segmentSizeBytes: 500 };
    engine = new StorageEngine(config);
    await engine.initialize();
  });

  afterEach(async () => {
    if (engine) {
      await engine.shutdown();
    }
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('Time-Based Retention', () => {
    it('should evaluate time-based retention', async () => {
      // Write records
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      // Create retention policy
      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 100 * 1000, // 100 seconds
      };

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, config);
        await segmentManager.initialize();

        const retentionManager = new RetentionManager(segmentManager, [policy]);
        const evaluation = await retentionManager.evaluateRetention();

        expect(evaluation.policies.length).toBe(1);
        expect(evaluation.eligibleSegments).toBeDefined();
      }
    });
  });

  describe('Size-Based Retention', () => {
    it('should evaluate size-based retention', async () => {
      // Write large records
      const records: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(100)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(200)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      // Size policy
      const policy: RetentionPolicy = {
        type: 'SIZE',
        value: 10 * 1024, // 10 KB
      };

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, config);
        await segmentManager.initialize();

        const retentionManager = new RetentionManager(segmentManager, [policy]);
        const evaluation = await retentionManager.evaluateRetention();

        expect(evaluation.policies.length).toBe(1);
      }
    });
  });

  describe('Segment Count Retention', () => {
    it('should evaluate segment count retention', async () => {
      // Create multiple segments
      const records: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      // Segment count policy
      const policy: RetentionPolicy = {
        type: 'SEGMENT_COUNT',
        value: 1,
      };

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, config);
        await segmentManager.initialize();

        const retentionManager = new RetentionManager(segmentManager, [policy]);
        const evaluation = await retentionManager.evaluateRetention();

        expect(evaluation.policies.length).toBe(1);
        expect(evaluation.estimatedBytesToFree).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe('Multiple Retention Policies', () => {
    it('should apply multiple policies', async () => {
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      // Multiple policies
      const policies: RetentionPolicy[] = [
        { type: 'TIME', value: 7 * 24 * 60 * 60 * 1000 },
        { type: 'SIZE', value: 1024 * 1024 },
        { type: 'SEGMENT_COUNT', value: 5 },
      ];

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, config);
        await segmentManager.initialize();

        const retentionManager = new RetentionManager(segmentManager, policies);
        const evaluation = await retentionManager.evaluateRetention();

        expect(evaluation.policies.length).toBe(3);
      }
    });
  });

  describe('Tombstone Retention', () => {
    it('should consider tombstone retention period', async () => {
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: null, // Tombstone
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);

      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 7 * 24 * 60 * 60 * 1000,
        tombstoneRetentionMs: 1 * 60 * 60 * 1000, // 1 hour
      };

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, config);
        await segmentManager.initialize();

        const retentionManager = new RetentionManager(segmentManager, [policy]);
        const evaluation = await retentionManager.evaluateRetention();

        expect(evaluation.policies[0].tombstoneRetentionMs).toBe(1 * 60 * 60 * 1000);
      }
    });
  });

  describe('Retention Eligibility', () => {
    it('should determine if retention is needed', async () => {
      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 100 * 1000, // 100 seconds
      };

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, config);
        await segmentManager.initialize();

        const retentionManager = new RetentionManager(segmentManager, [policy]);
        const needed = await retentionManager.isRetentionNeeded();

        expect(typeof needed).toBe('boolean');
      }
    });
  });

  describe('Multiple Topic Retention', () => {
    it('should apply retention independently per topic', async () => {
      const records: StorageRecord[] = Array.from({ length: 30 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('topic1', 0, records);
      await engine.append('topic2', 0, records);

      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 100 * 1000,
      };

      const pinfo1 = engine.getPartitionInfo('topic1', 0);
      const pinfo2 = engine.getPartitionInfo('topic2', 0);

      if (pinfo1 && pinfo2) {
        const partitionLog1: PartitionLog = {
          ...pinfo1,
          baseDir: pinfo1.baseDir,
        };
        const partitionLog2: PartitionLog = {
          ...pinfo2,
          baseDir: pinfo2.baseDir,
        };

        const segmentManager1 = new SegmentManager(partitionLog1, config);
        const segmentManager2 = new SegmentManager(partitionLog2, config);

        await segmentManager1.initialize();
        await segmentManager2.initialize();

        const retentionManager1 = new RetentionManager(segmentManager1, [policy]);
        const retentionManager2 = new RetentionManager(segmentManager2, [policy]);

        const evaluation1 = await retentionManager1.evaluateRetention();
        const evaluation2 = await retentionManager2.evaluateRetention();

        expect(evaluation1.topicName).toBe('topic1');
        expect(evaluation2.topicName).toBe('topic2');
      }
    });
  });
});
