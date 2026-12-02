/**
 * Integration tests for compaction workflow
 *
 * Phase 8: Log Compaction & Retention
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { SegmentManager } from '../../../src/storage/segment-manager';
import { LogCompactionManager } from '../../../src/maintenance/log-compaction';
import { StorageRecord, PartitionLog, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Compaction Workflow Integration', () => {
  let tempDir: string;
  let engine: StorageEngine;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-compaction-wf-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });
    engine = new StorageEngine({ baseDir: tempDir });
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

  describe('Key-based Compaction', () => {
    it('should identify duplicate keys for compaction', async () => {
      // Write records with duplicate keys
      const batch1: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1-v1'),
          timestamp: Date.now(),
          headers: [],
        },
        {
          offset: 1,
          key: Buffer.from('key2'),
          value: Buffer.from('value2-v1'),
          timestamp: Date.now() + 1,
          headers: [],
        },
      ];

      const batch2: StorageRecord[] = [
        {
          offset: 2,
          key: Buffer.from('key1'),
          value: Buffer.from('value1-v2'),
          timestamp: Date.now() + 2,
          headers: [],
        },
        {
          offset: 3,
          key: Buffer.from('key2'),
          value: Buffer.from('value2-v2'),
          timestamp: Date.now() + 3,
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, batch1);
      await engine.append('test-topic', 0, batch2);

      // Setup compaction
      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, DEFAULT_STORAGE_CONFIG);
        await segmentManager.initialize();

        const compactionManager = new LogCompactionManager(segmentManager);
        const stats = await compactionManager.analyzeCompaction();

        expect(stats.uniqueKeys).toBe(2);
        expect(stats.totalRecords).toBeGreaterThanOrEqual(2);
      }
    });

    it('should track latest value per key', async () => {
      // Write multiple versions of same key
      const records: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i,
        key: Buffer.from('mykey'),
        value: Buffer.from(`version-${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, DEFAULT_STORAGE_CONFIG);
        await segmentManager.initialize();

        const compactionManager = new LogCompactionManager(segmentManager);
        const stats = await compactionManager.analyzeCompaction();

        expect(stats.uniqueKeys).toBe(1);
        expect(stats.totalRecords).toBe(5);
        expect(stats.estimatedReduction).toBeGreaterThan(0);
      }
    });
  });

  describe('Tombstone Handling', () => {
    it('should identify tombstones during analysis', async () => {
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
        {
          offset: 1,
          key: Buffer.from('key1'),
          value: null, // Tombstone
          timestamp: Date.now() + 1,
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, DEFAULT_STORAGE_CONFIG);
        await segmentManager.initialize();

        const compactionManager = new LogCompactionManager(segmentManager);
        const stats = await compactionManager.analyzeCompaction();

        expect(stats.tombstones).toBeGreaterThan(0);
      }
    });

    it('should track deleted keys via tombstones', async () => {
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('deleted-key'),
          value: null, // Tombstone
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, DEFAULT_STORAGE_CONFIG);
        await segmentManager.initialize();

        const compactionManager = new LogCompactionManager(segmentManager);
        await compactionManager.analyzeCompaction();

        const isDeleted = compactionManager.isKeyDeleted(Buffer.from('deleted-key'));
        expect(isDeleted).toBe(true);
      }
    });
  });

  describe('Compaction Progress', () => {
    it('should track compaction progress', async () => {
      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, DEFAULT_STORAGE_CONFIG);
        await segmentManager.initialize();

        const compactionManager = new LogCompactionManager(segmentManager);
        const progress = await compactionManager.compact();

        expect(progress.state).toBe('COMPLETED');
        expect(progress.recordsRead).toBeGreaterThan(0);
        expect(progress.recordsRetained).toBeGreaterThan(0);
        expect(progress.recordsDiscarded).toBeGreaterThanOrEqual(0);
        expect(progress.completedAt).toBeDefined();
      }
    });

    it('should calculate byte savings', async () => {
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
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, DEFAULT_STORAGE_CONFIG);
        await segmentManager.initialize();

        const compactionManager = new LogCompactionManager(segmentManager);
        const progress = await compactionManager.compact();

        expect(progress.bytesWritten).toBeLessThanOrEqual(progress.bytesRead);
      }
    });
  });

  describe('Null Key Handling', () => {
    it('should handle records with null keys', async () => {
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: null,
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
        {
          offset: 1,
          key: null,
          value: Buffer.from('value2'),
          timestamp: Date.now() + 1,
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);

      const pinfo = engine.getPartitionInfo('test-topic', 0);
      if (pinfo) {
        const partitionLog: PartitionLog = {
          ...pinfo,
          baseDir: pinfo.baseDir,
        };

        const segmentManager = new SegmentManager(partitionLog, DEFAULT_STORAGE_CONFIG);
        await segmentManager.initialize();

        const compactionManager = new LogCompactionManager(segmentManager);
        const stats = await compactionManager.analyzeCompaction();

        // Null-key records should still be counted
        expect(stats.totalRecords).toBeGreaterThanOrEqual(2);
      }
    });
  });

  describe('Multiple Topic Compaction', () => {
    it('should handle compaction for multiple topics independently', async () => {
      // Write to multiple topics
      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('topic1', 0, records);
      await engine.append('topic2', 0, records);

      // Check both topics can be compacted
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

        const segmentManager1 = new SegmentManager(partitionLog1, DEFAULT_STORAGE_CONFIG);
        const segmentManager2 = new SegmentManager(partitionLog2, DEFAULT_STORAGE_CONFIG);

        await segmentManager1.initialize();
        await segmentManager2.initialize();

        const compactionManager1 = new LogCompactionManager(segmentManager1);
        const compactionManager2 = new LogCompactionManager(segmentManager2);

        const progress1 = await compactionManager1.compact();
        const progress2 = await compactionManager2.compact();

        expect(progress1.state).toBe('COMPLETED');
        expect(progress2.state).toBe('COMPLETED');
      }
    });
  });
});
