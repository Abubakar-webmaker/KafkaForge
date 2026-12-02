/**
 * Integration tests for concurrent storage operations
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { StorageRecord } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Concurrent Storage Operations', () => {
  let tempDir: string;
  let engine: StorageEngine;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-concurrent-${Date.now()}`);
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

  describe('Concurrent Appends', () => {
    it('should handle concurrent appends to same partition', async () => {
      const records1: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`batch1-key${i}`),
        value: Buffer.from(`batch1-value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const records2: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i + 10,
        key: Buffer.from(`batch2-key${i}`),
        value: Buffer.from(`batch2-value${i}`),
        timestamp: Date.now() + i + 10,
        headers: [],
      }));

      // Concurrent appends
      const [result1, result2] = await Promise.all([
        engine.append('test-topic', 0, records1),
        engine.append('test-topic', 0, records2),
      ]);

      expect(result1.recordCount).toBe(10);
      expect(result2.recordCount).toBe(10);

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.logEndOffset).toBe(20);
    });

    it('should handle concurrent appends to different partitions', async () => {
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      // Concurrent appends to different partitions
      const results = await Promise.all([
        engine.append('test-topic', 0, records),
        engine.append('test-topic', 1, records),
        engine.append('test-topic', 2, records),
      ]);

      expect(results.every((r) => r.recordCount === 10)).toBe(true);

      const info0 = engine.getPartitionInfo('test-topic', 0);
      const info1 = engine.getPartitionInfo('test-topic', 1);
      const info2 = engine.getPartitionInfo('test-topic', 2);

      expect(info0?.logEndOffset).toBe(10);
      expect(info1?.logEndOffset).toBe(10);
      expect(info2?.logEndOffset).toBe(10);
    });

    it('should handle concurrent appends to different topics', async () => {
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      // Concurrent appends to different topics
      await Promise.all([
        engine.append('topic1', 0, records),
        engine.append('topic2', 0, records),
        engine.append('topic3', 0, records),
      ]);

      const info1 = engine.getPartitionInfo('topic1', 0);
      const info2 = engine.getPartitionInfo('topic2', 0);
      const info3 = engine.getPartitionInfo('topic3', 0);

      expect(info1?.logEndOffset).toBe(10);
      expect(info2?.logEndOffset).toBe(10);
      expect(info3?.logEndOffset).toBe(10);
    });
  });

  describe('Concurrent Read and Write', () => {
    it('should handle concurrent reads and writes', async () => {
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      // Initial append
      await engine.append('test-topic', 0, records);

      // Concurrent reads and writes
      const readPromises = Array.from({ length: 5 }, (_, i) =>
        engine.read('test-topic', 0, i * 10)
      );

      const writePromises = Array.from({ length: 3 }, (_, i) => {
        const newRecords: StorageRecord[] = Array.from({ length: 10 }, (_, j) => ({
          offset: 50 + i * 10 + j,
          key: Buffer.from(`new-key${i}-${j}`),
          value: Buffer.from(`new-value${i}-${j}`),
          timestamp: Date.now() + i * 100 + j,
          headers: [],
        }));
        return engine.append('test-topic', 0, newRecords);
      });

      const results = await Promise.all([...readPromises, ...writePromises]);

      expect(results.length).toBe(8);
      expect(results.slice(0, 5).every((r) => r.recordCount)).toBe(true);
      expect(results.slice(5).every((r) => r.recordCount === 10)).toBe(true);
    });
  });

  describe('Large Batch Operations', () => {
    it('should handle large batch appends', async () => {
      const records: StorageRecord[] = Array.from({ length: 1000 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(10)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(50)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const result = await engine.append('test-topic', 0, records);
      expect(result.recordCount).toBe(1000);

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.logEndOffset).toBe(1000);
    });

    it('should handle concurrent large batch appends', async () => {
      const batch1: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`batch1-key${i}`),
        value: Buffer.from(`batch1-value${i}-${'x'.repeat(50)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const batch2: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i + 100,
        key: Buffer.from(`batch2-key${i}`),
        value: Buffer.from(`batch2-value${i}-${'y'.repeat(50)}`),
        timestamp: Date.now() + i + 100,
        headers: [],
      }));

      const [result1, result2] = await Promise.all([
        engine.append('test-topic', 0, batch1),
        engine.append('test-topic', 0, batch2),
      ]);

      expect(result1.recordCount).toBe(100);
      expect(result2.recordCount).toBe(100);

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.logEndOffset).toBe(200);
    });
  });

  describe('Stress Testing', () => {
    it('should handle many concurrent operations', async () => {
      const operations: Promise<any>[] = [];

      for (let topic = 0; topic < 3; topic++) {
        for (let partition = 0; partition < 3; partition++) {
          for (let batch = 0; batch < 2; batch++) {
            const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
              offset: i + batch * 10,
              key: Buffer.from(`key-${topic}-${partition}-${batch}-${i}`),
              value: Buffer.from(`value-${topic}-${partition}-${batch}-${i}`),
              timestamp: Date.now() + i,
              headers: [],
            }));

            operations.push(
              engine.append(`topic${topic}`, partition, records)
            );
          }
        }
      }

      const results = await Promise.all(operations);
      expect(results.length).toBe(18);
      expect(results.every((r) => r.recordCount === 10)).toBe(true);
    });
  });
});
