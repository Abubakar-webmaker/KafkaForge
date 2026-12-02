/**
 * Integration tests for segment rolling
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { StorageRecord, StorageConfig } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Segment Rolling', () => {
  let tempDir: string;
  let engine: StorageEngine;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-rolling-${Date.now()}`);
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

  describe('Size-Based Rolling', () => {
    it('should roll segment on size threshold', async () => {
      // Use small segment size
      const config: Partial<StorageConfig> = {
        baseDir: tempDir,
        segmentSizeBytes: 1000, // 1KB - very small
      };

      engine = new StorageEngine(config);
      await engine.initialize();

      // Append large records to trigger roll
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(50)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.segments.length).toBeGreaterThan(1);
    });

    it('should create multiple segments', async () => {
      const config: Partial<StorageConfig> = {
        baseDir: tempDir,
        segmentSizeBytes: 500, // Very small
      };

      engine = new StorageEngine(config);
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(100)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const info = engine.getPartitionInfo('test-topic', 0);
      expect(info?.segments.length).toBeGreaterThanOrEqual(2);
    });

    it('should read across rolled segments', async () => {
      const config: Partial<StorageConfig> = {
        baseDir: tempDir,
        segmentSizeBytes: 1000,
      };

      engine = new StorageEngine(config);
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(50)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      // Read all records across segments
      const result = await engine.read('test-topic', 0, 0);
      expect(result.recordCount).toBeGreaterThan(0);
    });

    it('should maintain offset continuity across rolls', async () => {
      const config: Partial<StorageConfig> = {
        baseDir: tempDir,
        segmentSizeBytes: 1000,
      };

      engine = new StorageEngine(config);
      await engine.initialize();

      const batch1: StorageRecord[] = Array.from({ length: 25 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(50)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const batch2: StorageRecord[] = Array.from({ length: 25 }, (_, i) => ({
        offset: i + 25,
        key: Buffer.from(`key${i + 25}-${'x'.repeat(50)}`),
        value: Buffer.from(`value${i + 25}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i + 25,
        headers: [],
      }));

      await engine.append('test-topic', 0, batch1);
      await engine.append('test-topic', 0, batch2);

      // Read all
      const result = await engine.read('test-topic', 0, 0);
      expect(result.records.length).toBe(50);

      // Verify offset continuity
      for (let i = 0; i < result.records.length; i++) {
        expect(result.records[i].offset).toBe(i);
      }
    });
  });

  describe('Multiple Partitions with Rolling', () => {
    it('should roll segments independently per partition', async () => {
      const config: Partial<StorageConfig> = {
        baseDir: tempDir,
        segmentSizeBytes: 1000,
      };

      engine = new StorageEngine(config);
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(50)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      await engine.append('test-topic', 1, records);
      await engine.append('test-topic', 2, records);

      const info0 = engine.getPartitionInfo('test-topic', 0);
      const info1 = engine.getPartitionInfo('test-topic', 1);
      const info2 = engine.getPartitionInfo('test-topic', 2);

      expect(info0?.segments.length).toBeGreaterThan(1);
      expect(info1?.segments.length).toBeGreaterThan(1);
      expect(info2?.segments.length).toBeGreaterThan(1);
    });
  });

  describe('Stats with Rolled Segments', () => {
    it('should track correct stats across rolls', async () => {
      const config: Partial<StorageConfig> = {
        baseDir: tempDir,
        segmentSizeBytes: 1000,
      };

      engine = new StorageEngine(config);
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 100 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(100)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);

      const stats = engine.getStats();
      expect(stats.topicCount).toBe(1);
      expect(stats.partitionCount).toBe(1);
      expect(stats.segmentCount).toBeGreaterThanOrEqual(2);
      expect(stats.totalBytes).toBeGreaterThan(1000);
    });
  });

  describe('Recovery with Rolled Segments', () => {
    it('should recover all segments after restart', async () => {
      let config: Partial<StorageConfig> = {
        baseDir: tempDir,
        segmentSizeBytes: 1000,
      };

      engine = new StorageEngine(config);
      await engine.initialize();

      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(50)}`),
        value: Buffer.from(`value${i}-${'y'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await engine.append('test-topic', 0, records);
      const info1 = engine.getPartitionInfo('test-topic', 0);
      const segmentCount1 = info1?.segments.length || 0;

      await engine.shutdown();

      // Restart
      engine = new StorageEngine(config);
      await engine.initialize();

      const info2 = engine.getPartitionInfo('test-topic', 0);
      const segmentCount2 = info2?.segments.length || 0;

      expect(segmentCount2).toBe(segmentCount1);
      expect(info2?.logEndOffset).toBe(50);
    });
  });
});
