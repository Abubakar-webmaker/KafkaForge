/**
 * Integration tests for persistent storage
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { StorageRecord } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Persistent Storage Integration', () => {
  let tempDir: string;
  let engine: StorageEngine;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-persist-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });
    engine = new StorageEngine({ baseDir: tempDir });
  });

  afterEach(async () => {
    if (engine) {
      await engine.shutdown();
    }
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('Persistence Across Restarts', () => {
    it('should persist data to disk', async () => {
      // Write data
      await engine.initialize();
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
          key: Buffer.from('key2'),
          value: Buffer.from('value2'),
          timestamp: Date.now() + 1,
          headers: [],
        },
      ];

      await engine.append('test-topic', 0, records);
      await engine.flush();
      await engine.shutdown();

      // Verify files exist
      const topicDir = path.join(tempDir, 'test-topic', 'partition-0');
      const files = await fs.promises.readdir(topicDir);
      expect(files.some((f) => f.endsWith('.log'))).toBe(true);
    });

    it('should recover data after restart', async () => {
      // Write data
      await engine.initialize();
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.flush();
      await engine.shutdown();

      // Restart and verify
      const engine2 = new StorageEngine({ baseDir: tempDir });
      await engine2.initialize();

      const result = await engine2.read('test-topic', 0, 0);
      expect(result.recordCount).toBe(10);
      expect(result.records[0].key!.toString()).toBe('key0');
      expect(result.records[9].key!.toString()).toBe('key9');

      await engine2.shutdown();
    });

    it('should recover metadata after restart', async () => {
      // Write data
      await engine.initialize();
      const records: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.flush();
      await engine.shutdown();

      // Restart and verify metadata
      const engine2 = new StorageEngine({ baseDir: tempDir });
      await engine2.initialize();

      const info = engine2.getPartitionInfo('test-topic', 0);
      expect(info?.logEndOffset).toBe(5);
      expect(info?.logStartOffset).toBe(0);
      expect(info?.segments.length).toBeGreaterThan(0);

      await engine2.shutdown();
    });
  });

  describe('Multiple Topics and Partitions', () => {
    it('should handle multiple topics', async () => {
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      // Write to multiple topics
      await engine.append('topic1', 0, records);
      await engine.append('topic2', 0, records);
      await engine.append('topic3', 0, records);

      await engine.flush();
      await engine.shutdown();

      // Verify persistence
      const engine2 = new StorageEngine({ baseDir: tempDir });
      await engine2.initialize();

      const result1 = await engine2.read('topic1', 0, 0);
      const result2 = await engine2.read('topic2', 0, 0);
      const result3 = await engine2.read('topic3', 0, 0);

      expect(result1.recordCount).toBe(10);
      expect(result2.recordCount).toBe(10);
      expect(result3.recordCount).toBe(10);

      await engine2.shutdown();
    });

    it('should handle multiple partitions', async () => {
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      // Write to multiple partitions
      await engine.append('test-topic', 0, records);
      await engine.append('test-topic', 1, records);
      await engine.append('test-topic', 2, records);

      await engine.flush();
      await engine.shutdown();

      // Verify persistence
      const engine2 = new StorageEngine({ baseDir: tempDir });
      await engine2.initialize();

      const result0 = await engine2.read('test-topic', 0, 0);
      const result1 = await engine2.read('test-topic', 1, 0);
      const result2 = await engine2.read('test-topic', 2, 0);

      expect(result0.recordCount).toBe(10);
      expect(result1.recordCount).toBe(10);
      expect(result2.recordCount).toBe(10);

      await engine2.shutdown();
    });
  });

  describe('Index Persistence', () => {
    it('should persist offset index', async () => {
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.flush();

      // Verify index files exist
      const topicDir = path.join(tempDir, 'test-topic', 'partition-0');
      const files = await fs.promises.readdir(topicDir);
      expect(files.some((f) => f.endsWith('.offset'))).toBe(true);
    });

    it('should use indexes for fast reads', async () => {
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(50)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.flush();

      // Read from middle
      const result = await engine.read('test-topic', 0, 25);
      expect(result.records.length).toBeGreaterThan(0);
    });
  });

  describe('Stats and Tracking', () => {
    it('should track storage stats', async () => {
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

      const stats = engine.getStats();
      expect(stats.topicCount).toBe(2);
      expect(stats.partitionCount).toBe(3);
      expect(stats.segmentCount).toBe(3);
      expect(stats.totalBytes).toBeGreaterThan(0);
    });

    it('should update stats after truncation', async () => {
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      const stats1 = engine.getStats();

      await engine.truncatePartition('test-topic', 0, 10);
      const stats2 = engine.getStats();

      expect(stats2.partitionCount).toBe(1);
    });
  });
});
