/**
 * Tests for LogCompactionManager
 *
 * Phase 8: Log Compaction & Retention
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LogCompactionManager } from '../../../src/maintenance/log-compaction';
import { SegmentManager } from '../../../src/storage/segment-manager';
import { PartitionLog, StorageRecord, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('LogCompactionManager', () => {
  let tempDir: string;
  let segmentManager: SegmentManager;
  let compactionManager: LogCompactionManager;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-compaction-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    const partitionLog: PartitionLog = {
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

    segmentManager = new SegmentManager(partitionLog, DEFAULT_STORAGE_CONFIG);
    await segmentManager.initialize();

    compactionManager = new LogCompactionManager(segmentManager, 24 * 60 * 60 * 1000);
  });

  afterEach(async () => {
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('analyzeCompaction', () => {
    it('should analyze empty partition', async () => {
      const stats = await compactionManager.analyzeCompaction();
      expect(stats.topicName).toBe('test-topic');
      expect(stats.partitionId).toBe(0);
      expect(stats.uniqueKeys).toBe(0);
      expect(stats.totalRecords).toBe(0);
    });

    it('should analyze partition with unique keys', async () => {
      const records: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);
      const stats = await compactionManager.analyzeCompaction();

      expect(stats.uniqueKeys).toBe(5);
      expect(stats.totalRecords).toBe(5);
      expect(stats.estimatedReduction).toBe(0);
    });

    it('should detect duplicate keys', async () => {
      const records1: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1-v1'),
          timestamp: Date.now(),
          headers: [],
        },
      ];

      const records2: StorageRecord[] = [
        {
          offset: 1,
          key: Buffer.from('key1'),
          value: Buffer.from('value1-v2'),
          timestamp: Date.now() + 1,
          headers: [],
        },
      ];

      await segmentManager.append(records1);
      await segmentManager.append(records2);
      const stats = await compactionManager.analyzeCompaction();

      expect(stats.totalRecords).toBe(2);
      expect(stats.uniqueKeys).toBe(1);
      expect(stats.estimatedReduction).toBeGreaterThan(0);
    });

    it('should detect tombstones', async () => {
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

      await segmentManager.append(records);
      const stats = await compactionManager.analyzeCompaction();

      expect(stats.tombstones).toBeGreaterThan(0);
    });

    it('should calculate reduction percentage', async () => {
      // 10 records, 5 unique keys = 50% reduction potential
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);
      const stats = await compactionManager.analyzeCompaction();

      expect(stats.uniqueKeys).toBe(5);
      expect(stats.estimatedReduction).toBeGreaterThanOrEqual(40);
      expect(stats.estimatedReduction).toBeLessThanOrEqual(60);
    });
  });

  describe('isCompactionEligible', () => {
    it('should not be eligible with no duplicates', async () => {
      const records: StorageRecord[] = Array.from({ length: 5 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);
      const eligible = await compactionManager.isCompactionEligible(10);

      expect(eligible).toBe(false);
    });

    it('should be eligible with enough duplicates', async () => {
      // Create many duplicates
      const records: StorageRecord[] = Array.from({ length: 50 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`), // Only 5 unique keys
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);
      const eligible = await compactionManager.isCompactionEligible(10);

      expect(eligible).toBe(true);
    });

    it('should respect minimum reduction threshold', async () => {
      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 10}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);

      // With high threshold
      const notEligible = await compactionManager.isCompactionEligible(60);
      expect(notEligible).toBe(false);

      // With low threshold
      const eligible = await compactionManager.isCompactionEligible(40);
      expect(eligible).toBe(true);
    });
  });

  describe('compact', () => {
    it('should compact partition', async () => {
      const records: StorageRecord[] = Array.from({ length: 20 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i % 5}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);
      const progress = await compactionManager.compact();

      expect(progress.state).toBe('COMPLETED');
      expect(progress.recordsRead).toBe(20);
      expect(progress.recordsRetained).toBeLessThan(20);
      expect(progress.recordsDiscarded).toBeGreaterThan(0);
    });

    it('should track compaction progress', async () => {
      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
        value: Buffer.from(`value${i}`),
        timestamp: Date.now() + i,
        headers: [],
      }));

      await segmentManager.append(records);
      await compactionManager.compact();

      const progress = compactionManager.getProgress();
      expect(progress).toBeDefined();
      expect(progress?.state).toBe('COMPLETED');
      expect(progress?.completedAt).toBeDefined();
    });

    it('should handle tombstones in compaction', async () => {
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

      await segmentManager.append(records);
      const progress = await compactionManager.compact(false);

      expect(progress.recordsRead).toBe(2);
      // Tombstone might be retained or discarded based on retention config
    });
  });

  describe('tombstone management', () => {
    it('should track tombstones', async () => {
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: null,
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await segmentManager.append(records);
      await compactionManager.analyzeCompaction();

      const tombstones = compactionManager.getTombstones();
      expect(tombstones.length).toBeGreaterThan(0);
    });

    it('should detect deleted keys', async () => {
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: null,
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await segmentManager.append(records);
      await compactionManager.analyzeCompaction();

      const isDeleted = compactionManager.isKeyDeleted(Buffer.from('key1'));
      expect(isDeleted).toBe(true);
    });

    it('should expire old tombstones', async () => {
      const records: StorageRecord[] = [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: null,
          timestamp: Date.now(),
          headers: [],
        },
      ];

      await segmentManager.append(records);
      await compactionManager.analyzeCompaction();

      let tombstones = compactionManager.getTombstones();
      expect(tombstones.length).toBeGreaterThan(0);

      // Set to very short retention
      const cm = new LogCompactionManager(segmentManager, 1); // 1ms
      await cm.analyzeCompaction();

      await new Promise((resolve) => setTimeout(resolve, 10)); // Wait for expiry

      const expiredCount = await cm.expireTombstones();
      expect(expiredCount).toBeGreaterThan(0);
    });
  });
});
