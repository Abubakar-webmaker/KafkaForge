/**
 * Tests for StorageEngine
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { StorageRecord, StorageConfig, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('StorageEngine', () => {
  let tempDir: string;
  let engine: StorageEngine;
  let config: Partial<StorageConfig>;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-storage-engine-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });
    config = { baseDir: tempDir };
    engine = new StorageEngine(config);
  });

  afterEach(async () => {
    if (engine) {
      await engine.shutdown();
    }
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('initialize', () => {
    it('should initialize storage engine', async () => {
      await engine.initialize();
      expect(engine.isInitialized()).toBe(true);
    });

    it('should create base directory', async () => {
      await engine.initialize();
      expect(fs.existsSync(tempDir)).toBe(true);
    });
  });

  describe('append', () => {
    it('should append records to topic partition', async () => {
      await engine.initialize();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      const result = await engine.append('test-topic', 0, records);
      expect(result.recordCount).toBe(1);
      expect(result.baseOffset).toBe(0);
    });

    it('should append to multiple partitions', async () => {
      await engine.initialize();

      const records1: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      const records2: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key2'),
          value: Buffer.from('value2'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records1);
      await engine.append('test-topic', 1, records2);

      const info0 = engine.getPartitionInfo('test-topic', 0);
      const info1 = engine.getPartitionInfo('test-topic', 1);

      expect(info0?.logEndOffset).toBe(1);
      expect(info1?.logEndOffset).toBe(1);
    });

    it('should append to multiple topics', async () => {
      await engine.initialize();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await engine.append('topic1', 0, records);
      await engine.append('topic2', 0, records);

      const info1 = engine.getPartitionInfo('topic1', 0);
      const info2 = engine.getPartitionInfo('topic2', 0);

      expect(info1).toBeDefined();
      expect(info2).toBeDefined();
    });
  });

  describe('read', () => {
    it('should read appended records', async () => {
      await engine.initialize();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);
      const result = await engine.read('test-topic', 0, 0);
      expect(result.recordCount).toBe(1);
      expect(result.records[0].key!.toString()).toBe('key1');
    });

    it('should read multiple records', async () => {
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      const result = await engine.read('test-topic', 0, 0);
      expect(result.recordCount).toBe(20);
    });

    it('should throw on non-existent partition', async () => {
      await engine.initialize();
      await expect(engine.read('non-existent', 0, 0)).rejects.toThrow();
    });
  });

  describe('getPartitionInfo', () => {
    it('should get partition info', async () => {
      await engine.initialize();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);
      const info = engine.getPartitionInfo('test-topic', 0);

      expect(info).toBeDefined();
      expect(info?.topicName).toBe('test-topic');
      expect(info?.partitionId).toBe(0);
      expect(info?.logEndOffset).toBe(1);
    });

    it('should return null for non-existent partition', async () => {
      await engine.initialize();
      const info = engine.getPartitionInfo('non-existent', 0);
      expect(info).toBeNull();
    });
  });

  describe('truncatePartition', () => {
    it('should truncate partition log', async () => {
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.truncatePartition('test-topic', 0, 10);

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.logEndOffset).toBe(10);
    });

    it('should throw on non-existent partition', async () => {
      await engine.initialize();
      await expect(engine.truncatePartition('non-existent', 0, 10)).rejects.toThrow();
    });
  });

  describe('deleteOldSegments', () => {
    it('should delete old segments', async () => {
      await engine.initialize();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);
      const count = await engine.deleteOldSegments('test-topic', 0, 0);
      expect(typeof count).toBe('number');
    });
  });

  describe('flush', () => {
    it('should flush all data', async () => {
      await engine.initialize();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);
      await engine.flush();
      // If no error, test passes
      expect(true).toBe(true);
    });
  });

  describe('shutdown', () => {
    it('should shutdown storage engine', async () => {
      await engine.initialize();
      await engine.shutdown();
      expect(engine.isInitialized()).toBe(false);
    });
  });

  describe('getStats', () => {
    it('should return storage stats', async () => {
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('topic1', 0, records);
      await engine.append('topic1', 1, records);
      await engine.append('topic2', 0, records);

      const stats = engine.getStats();
      expect(stats.topicCount).toBe(2);
      expect(stats.partitionCount).toBe(3);
      expect(stats.segmentCount).toBeGreaterThan(0);
      expect(stats.totalBytes).toBeGreaterThan(0);
    });
  });
});
