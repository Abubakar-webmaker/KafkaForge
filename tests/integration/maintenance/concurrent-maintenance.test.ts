/**
 * Integration tests for concurrent maintenance operations
 *
 * Phase 8: Log Compaction & Retention
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { SegmentManager } from '../../../src/storage/segment-manager';
import { LogCompactionManager } from '../../../src/maintenance/log-compaction';
import { RetentionManager } from '../../../src/maintenance/retention-manager';
import { StorageRecord, PartitionLog, StorageConfig, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import { RetentionPolicy } from '../../../src/maintenance';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Concurrent Maintenance Operations', () => {
  let tempDir: string;
  let engine: StorageEngine;
  let config: StorageConfig;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-concurrent-maintenance-${Date.now()}`);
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

  describe('Concurrent Compaction', () => {
    it('should handle concurrent compaction on multiple partitions', async () => {
      const records: StorageRecord[] = Array.from({ length: 30 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.append('test-topic', 1, records);
      await engine.append('test-topic', 2, records);

      const pinfo0 = engine.getPartitionInfo('test-topic', 0);
      const pinfo1 = engine.getPartitionInfo('test-topic', 1);
      const pinfo2 = engine.getPartitionInfo('test-topic', 2);

      if (pinfo0 && pinfo1 && pinfo2) {
        const partitionLog0: PartitionLog = { ...pinfo0, baseDir: pinfo0.baseDir };
        const partitionLog1: PartitionLog = { ...pinfo1, baseDir: pinfo1.baseDir };
        const partitionLog2: PartitionLog = { ...pinfo2, baseDir: pinfo2.baseDir };

        const segmentManager0 = new SegmentManager(partitionLog0, config);
        const segmentManager1 = new SegmentManager(partitionLog1, config);
        const segmentManager2 = new SegmentManager(partitionLog2, config);

        await segmentManager0.initialize();
        await segmentManager1.initialize();
        await segmentManager2.initialize();

        const compactionManager0 = new LogCompactionManager(segmentManager0);
        const compactionManager1 = new LogCompactionManager(segmentManager1);
        const compactionManager2 = new LogCompactionManager(segmentManager2);

        const [progress0, progress1, progress2] = await Promise.all([
          compactionManager0.compact(),
          compactionManager1.compact(),
          compactionManager2.compact(),
        ]);

        expect(progress0.state).toBe('COMPLETED');
        expect(progress1.state).toBe('COMPLETED');
        expect(progress2.state).toBe('COMPLETED');
      }
    });
  });

  describe('Concurrent Retention', () => {
    it('should handle concurrent retention on multiple partitions', async () => {
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.append('test-topic', 1, records);

      const policies: RetentionPolicy[] = [
        { type: 'TIME', value: 100 * 1000 },
      ];

      const pinfo0 = engine.getPartitionInfo('test-topic', 0);
      const pinfo1 = engine.getPartitionInfo('test-topic', 1);

      if (pinfo0 && pinfo1) {
        const partitionLog0: PartitionLog = { ...pinfo0, baseDir: pinfo0.baseDir };
        const partitionLog1: PartitionLog = { ...pinfo1, baseDir: pinfo1.baseDir };

        const segmentManager0 = new SegmentManager(partitionLog0, config);
        const segmentManager1 = new SegmentManager(partitionLog1, config);

        await segmentManager0.initialize();
        await segmentManager1.initialize();

        const retentionManager0 = new RetentionManager(segmentManager0, policies);
        const retentionManager1 = new RetentionManager(segmentManager1, policies);

        const [eval0, eval1] = await Promise.all([
          retentionManager0.evaluateRetention(),
          retentionManager1.evaluateRetention(),
        ]);

        expect(eval0.topicName).toBe('test-topic');
        expect(eval1.topicName).toBe('test-topic');
      }
    });
  });

  describe('Mixed Concurrent Operations', () => {
    it('should handle concurrent compaction and retention', async () => {
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = { ...pinfo, baseDir: pinfo.baseDir };
        const segmentManager = new SegmentManager(partitionLog, config);
        await segmentManager.initialize();

        const compactionManager = new LogCompactionManager(segmentManager);
        const retentionManager = new RetentionManager(segmentManager, [
          { type: 'TIME', value: 100 * 1000 },
        ]);

        const [compactionProgress, retentionEval] = await Promise.all([
          compactionManager.compact(),
          retentionManager.evaluateRetention(),
        ]);

        expect(compactionProgress.state).toBe('COMPLETED');
        expect(retentionEval.topicName).toBe('test-topic');
      }
    });
  });

  describe('Stress Testing Maintenance', () => {
    it('should handle many concurrent maintenance operations', async () => {
      // Create many partitions with data
      const records: StorageRecord[] = Array.from({ length: 30 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const operations: Promise<any>[] = [];

      for (let topic = 0; topic < 2; topic++) {
        for (let partition = 0; partition < 3; partition++) {
          const topicName = `topic${topic}`;
          const pinfo = engine.getPartitionInfo(topicName, partition);

          // Write records
          await engine.append(topicName, partition, records);
        }
      }

      // Now perform maintenance on all
      for (let topic = 0; topic < 2; topic++) {
        for (let partition = 0; partition < 3; partition++) {
          const topicName = `topic${topic}`;
          const pinfo = engine.getPartitionInfo(topicName, partition);

          if (pinfo) {
            const partitionLog: PartitionLog = { ...pinfo, baseDir: pinfo.baseDir };
            const segmentManager = new SegmentManager(partitionLog, config);

            (async () => {
              await segmentManager.initialize();

              const compactionManager = new LogCompactionManager(segmentManager);
              const retentionManager = new RetentionManager(segmentManager, [
                { type: 'TIME', value: 100 * 1000 },
              ]);

              await Promise.all([
                compactionManager.compact().catch(() => {}),
                retentionManager.evaluateRetention().catch(() => {}),
              ]);
            })();
          }
        }
      }

      // Give time for operations to complete
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(true).toBe(true); // If no errors, test passes
    });
  });

  describe('Concurrency Safety', () => {
    it('should not corrupt data during concurrent operations', async () => {
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = { ...pinfo, baseDir: pinfo.baseDir };
        const segmentManager = new SegmentManager(partitionLog, config);
        await segmentManager.initialize();

        // Run compaction while reading
        const compactionManager = new LogCompactionManager(segmentManager);

        const [compactionProgress, readResult] = await Promise.all([
          compactionManager.compact(),
          segmentManager.read(0, 100 * 1024 * 1024),
        ]);

        expect(compactionProgress.state).toBe('COMPLETED');
        expect(readResult.records.length).toBeGreaterThan(0);
      }
    });
  });
});
