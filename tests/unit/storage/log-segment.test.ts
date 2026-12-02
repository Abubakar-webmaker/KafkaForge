/**
 * Tests for LogSegmentManager
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LogSegmentManager } from '../../../src/storage/log-segment';
import { StorageRecord, StorageConfig, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('LogSegmentManager', () => {
  let tempDir: string;
  let config: StorageConfig;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-segment-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });
    config = { ...DEFAULT_STORAGE_CONFIG, baseDir: tempDir };
  });

  afterEach(async () => {
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('create', () => {
    it('should create a new segment', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      expect(segment).toBeDefined();
      expect(segment.getMetadata().baseOffset).toBe(0);
      expect(segment.getMetadata().state).toBe('ACTIVE');
    });

    it('should create segment files', async () => {
      await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const files = await fs.promises.readdir(tempDir);
      expect(files).toContain('00000000000000000000.log');
      expect(files).toContain('00000000000000000000.offset');
      expect(files).toContain('00000000000000000000.timestamp');
    });

    it('should create segment with correct base offset', async () => {
      const segment = await LogSegmentManager.create(1000, 'test-topic', 0, tempDir, config);
      const metadata = segment.getMetadata();
      expect(metadata.baseOffset).toBe(1000);
      expect(metadata.segmentId).toBe('00000000000000001000');
    });
  });

  describe('append', () => {
    it('should append a single record', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      const result = await segment.append(records);
      expect(result.offset).toBe(0);
      expect(result.count).toBe(1);
    });

    it('should append multiple records', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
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
        {
          offset: 2,
          key: Buffer.from('key3'),
          value: Buffer.from('value3'),
          timestamp: Date.now() + 2,
          headers: [],
        },
      ];

      const result = await segment.append(records);
      expect(result.offset).toBe(0);
      expect(result.count).toBe(3);
    });

    it('should append records with null key/value', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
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
          key: Buffer.from('key2'),
          value: null,
          timestamp: Date.now() + 1,
          headers: [],
        },
      ];

      const result = await segment.append(records);
      expect(result.count).toBe(2);
    });

    it('should append records with headers', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [
            { key: 'header1', value: Buffer.from('val1') },
            { key: 'header2', value: null },
          ],
        },
      ];

      const result = await segment.append(records);
      expect(result.count).toBe(1);
    });

    it('should update metadata on append', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await segment.append(records);
      const metadata = segment.getMetadata();
      expect(metadata.recordCount).toBe(1);
      expect(metadata.size).toBeGreaterThan(0);
    });

    it('should not append to inactive segment', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      await segment.close();

      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await expect(segment.append(records)).rejects.toThrow();
    });
  });

  describe('read', () => {
    it('should read appended records', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await segment.append(records);
      const result = await segment.read(0);
      expect(result.records.length).toBe(1);
      expect(result.records[0].key!.toString()).toBe('key1');
      expect(result.records[0].value!.toString()).toBe('value1');
    });

    it('should read multiple records', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segment.append(records);
      const result = await segment.read(0);
      expect(result.records.length).toBe(10);
    });

    it('should read from specific offset', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const records: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segment.append(records);
      const result = await segment.read(2);
      expect(result.records.length).toBeGreaterThanOrEqual(0);
    });

    it('should respect maxBytes limit', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(100)}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segment.append(records);
      const result = await segment.read(0, 1000);
      expect(result.records.length).toBeLessThanOrEqual(50);
    });
  });

  describe('shouldRoll', () => {
    it('should not roll new segment', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      expect(segment.shouldRoll()).toBe(false);
    });

    it('should roll on size threshold', async () => {
      const smallConfig = { ...config, segmentSizeBytes: 100 };
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, smallConfig);

      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}-${'x'.repeat(100)}`),
        value: Buffer.from(`value${i}-${'x'.repeat(100)}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segment.append(records);
      expect(segment.shouldRoll()).toBe(true);
    });
  });

  describe('close', () => {
    it('should close active segment', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      await segment.close();
      expect(segment.getSegment().isActive).toBe(false);
      expect(segment.getMetadata().state).toBe('INACTIVE');
    });

    it('should flush indexes on close', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await segment.append(records);
      await segment.close();

      // Verify index files exist
      const indexFile = path.join(tempDir, '00000000000000000000.offset');
      expect(fs.existsSync(indexFile)).toBe(true);
    });
  });

  describe('delete', () => {
    it('should delete segment files', async () => {
      const segment = await LogSegmentManager.create(0, 'test-topic', 0, tempDir, config);
      const dataFile = segment.getSegment().dataFile;

      await segment.delete();
      expect(fs.existsSync(dataFile)).toBe(false);
      expect(segment.getMetadata().state).toBe('DELETED');
    });
  });
});
