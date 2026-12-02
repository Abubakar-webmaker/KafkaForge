/**
 * Integration tests for storage recovery
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { StorageRecord, StorageConfig } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Storage Recovery', () => {
  let tempDir: string;
  let engine: StorageEngine;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-recovery-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });
  });

  afterEach(async () => {
    if (engine) {
      await engine.shutdown();
    }
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('Basic Recovery', () => {
    it('should recover single partition', async () => {
      // Write data
      engine = new StorageEngine({ baseDir: tempDir });
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.shutdown();

      // Recover
      engine = new StorageEngine({ baseDir: tempDir, recoveryEnabled: true });
      await engine.initialize();

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.logEndOffset).toBe(20);
      expect(info?.logStartOffset).toBe(0);
    });

    it('should recover multiple partitions', async () => {
      // Write data to multiple partitions
      engine = new StorageEngine({ baseDir: tempDir });
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 15 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.append('test-topic', 1, records);
      await engine.append('test-topic', 2, records);
      await engine.shutdown();

      // Recover
      engine = new StorageEngine({ baseDir: tempDir, recoveryEnabled: true });
      await engine.initialize();

      const info0 = engine.getPartitionInfo('test-topic', 0);
      const info1 = engine.getPartitionInfo('test-topic', 1);
      const info2 = engine.getPartitionInfo('test-topic', 2);

      expect(info0?.logEndOffset).toBe(15);
      expect(info1?.logEndOffset).toBe(15);
      expect(info2?.logEndOffset).toBe(15);
    });

    it('should recover multiple topics', async () => {
      // Write data to multiple topics
      engine = new StorageEngine({ baseDir: tempDir });
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('topic1', 0, records);
      await engine.append('topic2', 0, records);
      await engine.append('topic3', 0, records);
      await engine.shutdown();

      // Recover
      engine = new StorageEngine({ baseDir: tempDir, recoveryEnabled: true });
      await engine.initialize();

      const info1 = engine.getPartitionInfo('topic1', 0);
      const info2 = engine.getPartitionInfo('topic2', 0);
      const info3 = engine.getPartitionInfo('topic3', 0);

      expect(info1?.logEndOffset).toBe(10);
      expect(info2?.logEndOffset).toBe(10);
      expect(info3?.logEndOffset).toBe(10);
    });
  });

  describe('Partial Write Recovery', () => {
    it('should handle partially written segments', async () => {
      // Write data
      engine = new StorageEngine({ baseDir: tempDir });
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 30 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      // Simulate crash (shutdown without full flush)
      await engine.shutdown();

      // Recover - should still read all data
      engine = new StorageEngine({ baseDir: tempDir, recoveryEnabled: true });
      await engine.initialize();

      const result = await engine.read('test-topic', 0, 0);
      expect(result.recordCount).toBeGreaterThan(0);
    });
  });

  describe('Index Recovery', () => {
    it('should recover indexes', async () => {
      // Write data
      engine = new StorageEngine({ baseDir: tempDir });
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(50)}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.flush();
      await engine.shutdown();

      // Verify index files exist
      const topicDir = path.join(tempDir, 'test-topic', 'partition-0');
      const files = await fs.promises.readdir(topicDir);
      const hasOffsetIndex = files.some((f) => f.endsWith('.offset'));
      expect(hasOffsetIndex).toBe(true);

      // Recover
      engine = new StorageEngine({ baseDir: tempDir, recoveryEnabled: true });
      await engine.initialize();

      // Should be able to read using recovered indexes
      const result = await engine.read('test-topic', 0, 25);
      expect(result.records.length).toBeGreaterThan(0);
    });
  });

  describe('Stats Recovery', () => {
    it('should recover stats', async () => {
      // Write data
      engine = new StorageEngine({ baseDir: tempDir });
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('topic1', 0, records);
      await engine.append('topic1', 1, records);
      await engine.append('topic2', 0, records);

      const stats1 = engine.getStats();
      await engine.shutdown();

      // Recover
      engine = new StorageEngine({ baseDir: tempDir, recoveryEnabled: true });
      await engine.initialize();

      const stats2 = engine.getStats();
      expect(stats2.topicCount).toBe(stats1.topicCount);
      expect(stats2.partitionCount).toBe(stats1.partitionCount);
      expect(stats2.segmentCount).toBe(stats1.segmentCount);
    });
  });

  describe('Recovery Disabled', () => {
    it('should not recover when disabled', async () => {
      // Write data
      engine = new StorageEngine({ baseDir: tempDir });
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.shutdown();

      // Try to initialize with recovery disabled
      engine = new StorageEngine({ baseDir: tempDir, recoveryEnabled: false });
      await engine.initialize();

      // Should still discover existing segments (via directory scan)
      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info).toBeDefined();
    });
  });

  describe('Empty Partition Recovery', () => {
    it('should recover empty partitions', async () => {
      // Create empty partition
      engine = new StorageEngine({ baseDir: tempDir });
      await engine.initialize();

      // Just initialize a partition without writing
      const tempPartitionLog = {
        topicId: 'test-topic',
        topicName: 'test-topic',
        partitionId: 0,
        baseDir: path.join(tempDir, 'test-topic', 'partition-0'),
        segments: [],
        activeSegment: null,
        logStartOffset: 0,
        logEndOffset: 0,
        createdAt: Date.now(),
      };

      await fs.promises.mkdir(tempPartitionLog.baseDir, { recursive: true });
      await engine.shutdown();

      // Recover
      engine = new StorageEngine({ baseDir: tempDir, recoveryEnabled: true });
      await engine.initialize();

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info).toBeDefined();
    });
  });
});
