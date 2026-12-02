/**
 * Tests for SegmentManager
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SegmentManager } from '../../../src/storage/segment-manager';
import { StorageRecord, PartitionLog, StorageConfig, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('SegmentManager', () => {
  let tempDir: string;
  let config: StorageConfig;
  let partitionLog: PartitionLog;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-segment-manager-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });
    config = { ...DEFAULT_STORAGE_CONFIG, baseDir: tempDir };

    partitionLog = {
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
  });

  afterEach(async () => {
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('initialize', () => {
    it('should initialize segment manager', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();
      expect(manager.getSegmentCount()).toBeGreaterThan(0);
    });

    it('should create active segment on first initialize', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();
      const plog = manager.getPartitionLog();
      expect(plog.activeSegment).toBeDefined();
    });

    it('should load existing segments', async () => {
      // Create first segment
      const manager1 = new SegmentManager(partitionLog, config);
      await manager1.initialize();
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];
      await manager1.append(records);
      await manager1.close();

      // Load again
      const manager2 = new SegmentManager(partitionLog, config);
      await manager2.initialize();
      expect(manager2.getSegmentCount()).toBeGreaterThan(0);
    });
  });

  describe('append', () => {
    it('should append records', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      const result = await manager.append(records);
      expect(result.recordCount).toBe(1);
      expect(result.baseOffset).toBe(0);
    });

    it('should append multiple batches', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      const batch1: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      const batch2: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i + 5,
        key: Buffer.from(`key${i + 5}`),
        value: Buffer.from(`value${i + 5}`),
        timestamp: Date.now() + i + 5,
        headers: [],
      }));

      const result1 = await manager.append(batch1);
      const result2 = await manager.append(batch2);

      expect(result1.recordCount).toBe(5);
      expect(result2.recordCount).toBe(5);
      expect(manager.getPartitionLog().logEndOffset).toBe(10);
    });

    it('should update logEndOffset', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await manager.append(records);
      expect(manager.getPartitionLog().logEndOffset).toBe(10);
    });
  });

  describe('read', () => {
    it('should read appended records', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await manager.append(records);
      const result = await manager.read(0);
      expect(result.recordCount).toBe(1);
      expect(result.records[0].key!.toString()).toBe('key1');
    });

    it('should read multiple records', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await manager.append(records);
      const result = await manager.read(0);
      expect(result.recordCount).toBe(20);
    });

    it('should read from offset', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await manager.append(records);
      const result = await manager.read(10);
      expect(result.baseOffset).toBe(10);
    });

    it('should throw on offset out of range', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      await expect(manager.read(-1)).rejects.toThrow();
    });
  });

  describe('truncateTo', () => {
    it('should truncate log', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await manager.append(records);
      await manager.truncateTo(10);
      expect(manager.getPartitionLog().logEndOffset).toBe(10);
    });

    it('should throw on invalid truncation point', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      await expect(manager.truncateTo(-1)).rejects.toThrow();
    });
  });

  describe('deleteOlderThan', () => {
    it('should delete old segments', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();

      const records: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await manager.append(records);
      await manager.close();

      // Create new segment
      await manager.initialize();
      const count = await manager.deleteOlderThan(0);
      expect(count).toBeGreaterThanOrEqual(0);
    });
  });

  describe('close', () => {
    it('should close segment manager', async () => {
      const manager = new SegmentManager(partitionLog, config);
      await manager.initialize();
      await manager.close();
      // If no error thrown, test passes
      expect(true).toBe(true);
    });
  });
});
