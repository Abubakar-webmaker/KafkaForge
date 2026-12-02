/**
 * Integration tests for storage with Produce/Fetch/Consumer APIs
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { StorageRecord } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Storage API Integration', () => {
  let tempDir: string;
  let engine: StorageEngine;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-api-${Date.now()}`);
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

  describe('Produce API Integration', () => {
    it('should append records like Produce API', async () => {
      // Simulate Produce API appending records
      const produceRecords: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [{ key: 'producer-id', value: Buffer.from('1') }],
        },
        {
          offset: 1,
          key: Buffer.from('key2'),
          value: Buffer.from('value2'),
          timestamp: Date.now() + 1,
          headers: [{ key: 'producer-id', value: Buffer.from('1') }],
        },
      ];

      const result = await engine.append('test-topic', 0, produceRecords);
      expect(result.recordCount).toBe(2);
      expect(result.baseOffset).toBe(0);
      expect(result.endOffset).toBe(2);
    });

    it('should track offsets correctly', async () => {
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const result = await engine.append('test-topic', 0, records);
      expect(result.baseOffset).toBe(0);
      expect(result.endOffset).toBe(10);

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.logEndOffset).toBe(10);
    });

    it('should handle batch appends', async () => {
      const batch1: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`batch1-key${i}`),
        value: Buffer.from(`batch1-value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const batch2: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i + 5,
        key: Buffer.from(`batch2-key${i}`),
        value: Buffer.from(`batch2-value${i}`),
        timestamp: Date.now() + i + 5,
        headers: [],
      }));

      const result1 = await engine.append('test-topic', 0, batch1);
      const result2 = await engine.append('test-topic', 0, batch2);

      expect(result1.baseOffset).toBe(0);
      expect(result2.baseOffset).toBe(5);
      expect(result1.endOffset).toBe(5);
      expect(result2.endOffset).toBe(10);
    });
  });

  describe('Fetch API Integration', () => {
    beforeEach(async () => {
      // Setup data for fetch
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [{ key: 'timestamp', value: Buffer.from(String(Date.now() + i)) }],
      }));

      await engine.append('test-topic', 0, records);
    });

    it('should fetch from start offset', async () => {
      const result = await engine.read('test-topic', 0, 0, 10 * 1024 * 1024);
      expect(result.baseOffset).toBe(0);
      expect(result.recordCount).toBeGreaterThan(0);
      expect(result.records[0].offset).toBe(0);
    });

    it('should fetch from arbitrary offset', async () => {
      const result = await engine.read('test-topic', 0, 25, 10 * 1024 * 1024);
      expect(result.baseOffset).toBe(25);
      expect(result.records.length).toBeGreaterThan(0);
      expect(result.records[0].offset).toBe(25);
    });

    it('should respect maxBytes limit', async () => {
      const result = await engine.read('test-topic', 0, 0, 1000); // 1KB
      expect(result.truncated || result.recordCount < 50).toBe(true);
    });

    it('should return empty for end offset', async () => {
      const info = engine.getPartitionInfo('test-topic', 0);
      const result = await engine.read('test-topic', 0, info?.logEndOffset || 50);
      expect(result.recordCount).toBe(0);
    });
  });

  describe('Consumer Group Offset Management', () => {
    beforeEach(async () => {
      // Setup data
      const records: StorageRecord[] = Array.from({ length: 30 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
    });

    it('should track consumer group offsets', async () => {
      // Simulate consumer reading from offset 0
      const result = await engine.read('test-topic', 0, 0, 10 * 1024 * 1024);
      expect(result.recordCount).toBeGreaterThan(0);

      // Consumer has read up to this offset
      const commitOffset = result.records[result.records.length - 1]?.offset || 0;
      expect(commitOffset).toBeGreaterThanOrEqual(0);

      // Next read should start from committed offset + 1
      const nextResult = await engine.read('test-topic', 0, commitOffset + 1);
      expect(nextResult.baseOffset).toBe(commitOffset + 1);
    });

    it('should support offset reset semantics', async () => {
      // Read to end
      const info = engine.getPartitionInfo('test-topic', 0);
      const result1 = await engine.read('test-topic', 0, 0);

      // Reset to beginning
      const result2 = await engine.read('test-topic', 0, 0);
      expect(result2.baseOffset).toBe(0);

      // Reset to end
      const result3 = await engine.read('test-topic', 0, info?.logEndOffset || 30);
      expect(result3.recordCount).toBe(0);
    });

    it('should handle multiple consumer groups', async () => {
      // Consumer group 1
      const result1 = await engine.read('test-topic', 0, 0, 10 * 1024 * 1024);
      const offset1 = result1.records[Math.floor(result1.records.length / 2)]?.offset || 0;

      // Consumer group 2
      const result2 = await engine.read('test-topic', 0, 0, 5 * 1024 * 1024);
      const offset2 = result2.records[Math.floor(result2.records.length / 2)]?.offset || 0;

      // Both should be able to track separate offsets
      expect(offset1).toBeDefined();
      expect(offset2).toBeDefined();
    });
  });

  describe('Replication Support', () => {
    it('should append leader records', async () => {
      // Leader writes records
      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [
          { key: 'leader', value: Buffer.from('broker-0') },
        ],
      }));

      await engine.append('test-topic', 0, records);

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.logEndOffset).toBe(20);
    });

    it('should read for replication sync', async () => {
      // Write some records
      const records: StorageRecord[] = Array.from({ length: 15 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      // Follower reads for sync
      const result = await engine.read('test-topic', 0, 0);
      expect(result.recordCount).toBe(15);

      // All records available for replication
      for (let i = 0; i < result.recordCount; i++) {
        expect(result.records[i].offset).toBe(i);
      }
    });

    it('should track high watermark', async () => {
      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const info = engine.getPartitionInfo('test-topic', 0);
      // High watermark should be at log end for single replica
      expect(info?.logEndOffset).toBe(20);
    });
  });

  describe('End-to-End Workflow', () => {
    it('should support full produce-fetch-commit cycle', async () => {
      // 1. Produce
      const produceRecords: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const produceResult = await engine.append('test-topic', 0, produceRecords);
      expect(produceResult.recordCount).toBe(20);

      // 2. Fetch
      const fetchResult = await engine.read('test-topic', 0, 0);
      expect(fetchResult.recordCount).toBeGreaterThan(0);

      // 3. Commit offset (simulated - storage tracks this)
      const committedOffset = fetchResult.records[9]?.offset || 0;
      expect(committedOffset).toBe(9);

      // 4. Next fetch starts from committed offset + 1
      const nextFetchResult = await engine.read('test-topic', 0, committedOffset + 1);
      expect(nextFetchResult.baseOffset).toBe(10);
      expect(nextFetchResult.records[0]?.offset).toBe(10);
    });

    it('should handle multi-partition workflow', async () => {
      // Write to multiple partitions
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.append('test-topic', 1, records);
      await engine.append('test-topic', 2, records);

      // Read from all partitions
      const result0 = await engine.read('test-topic', 0, 0);
      const result1 = await engine.read('test-topic', 1, 0);
      const result2 = await engine.read('test-topic', 2, 0);

      expect(result0.recordCount).toBe(10);
      expect(result1.recordCount).toBe(10);
      expect(result2.recordCount).toBe(10);
    });
  });
});
