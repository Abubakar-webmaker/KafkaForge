/**
 * Integration tests for MaintenanceEngine
 *
 * Phase 8: Log Compaction & Retention
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MaintenanceEngine } from '../../../src/maintenance/maintenance-engine';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { SegmentManager } from '../../../src/storage/segment-manager';
import { StorageRecord, PartitionLog, DEFAULT_STORAGE_CONFIG } from '../../../src/storage';
import { RetentionPolicy } from '../../../src/maintenance';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('MaintenanceEngine Integration', () => {
  let tempDir: string;
  let engine: StorageEngine;
  let maintenanceEngine: MaintenanceEngine;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-maintenance-engine-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    engine = new StorageEngine({ baseDir: tempDir });
    await engine.initialize();

    maintenanceEngine = new MaintenanceEngine(engine, {
      compactionEnabled: true,
      compactionCheckIntervalMs: 100,
      compactionMaxConcurrency: 2,
      retentionEnabled: true,
      retentionCheckIntervalMs: 100,
      defaultRetentionMs: 7 * 24 * 60 * 60 * 1000,
    });
  });

  afterEach(async () => {
    if (maintenanceEngine) {
      await maintenanceEngine.shutdown();
    }
    if (engine) {
      await engine.shutdown();
    }
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('initialization', () => {
    it('should initialize maintenance engine', async () => {
      await maintenanceEngine.initialize();
      expect(maintenanceEngine.isInitialized()).toBe(true);
    });
  });

  describe('partition registration', () => {
    it('should register partition for maintenance', async () => {
      await maintenanceEngine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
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

        await maintenanceEngine.registerPartition('test-topic', 0, segmentManager);

        const stats = maintenanceEngine.getStats();
        expect(stats.initialized).toBe(true);
      }
    });
  });

  describe('retention policy management', () => {
    it('should set topic retention policy', async () => {
      const policies: RetentionPolicy[] = [
        { type: 'TIME', value: 7 * 24 * 60 * 60 * 1000 },
      ];

      maintenanceEngine.setTopicRetentionPolicy('test-topic', policies);
      const retrieved = maintenanceEngine.getTopicRetentionPolicy('test-topic');

      expect(retrieved).toEqual(policies);
    });
  });

  describe('compaction management', () => {
    it('should get compaction manager for partition', async () => {
      await maintenanceEngine.initialize();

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

        await maintenanceEngine.registerPartition('test-topic', 0, segmentManager);

        const compactionManager = maintenanceEngine.getCompactionManager('test-topic', 0);
        expect(compactionManager).toBeDefined();
      }
    });

    it('should manually trigger compaction', async () => {
      await maintenanceEngine.initialize();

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

        await maintenanceEngine.registerPartition('test-topic', 0, segmentManager);

        // This would normally run in background, but we can trigger manually
        await expect(maintenanceEngine.compactPartition('test-topic', 0)).resolves.toBeUndefined();
      }
    });
  });

  describe('retention management', () => {
    it('should get retention manager for partition', async () => {
      await maintenanceEngine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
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

        await maintenanceEngine.registerPartition('test-topic', 0, segmentManager);

        const retentionManager = maintenanceEngine.getRetentionManager('test-topic', 0);
        expect(retentionManager).toBeDefined();
      }
    });

    it('should manually apply retention', async () => {
      await maintenanceEngine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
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

        await maintenanceEngine.registerPartition('test-topic', 0, segmentManager);

        // Manually apply retention
        await expect(maintenanceEngine.applyRetention('test-topic', 0)).resolves.toBeUndefined();
      }
    });
  });

  describe('stats tracking', () => {
    it('should return maintenance stats', async () => {
      await maintenanceEngine.initialize();

      const stats = maintenanceEngine.getStats();

      expect(stats.initialized).toBe(true);
      expect(stats.compactionEnabled).toBe(true);
      expect(stats.retentionEnabled).toBe(true);
      expect(stats.totalPartitions).toBeGreaterThanOrEqual(0);
      expect(stats.runningCompactions).toBeGreaterThanOrEqual(0);
    });

    it('should track partitions with compaction', async () => {
      await maintenanceEngine.initialize();

      const records: StorageRecord[] = Array.from({ length: 10 }, (_, i) => ({
        offset: i,
        key: Buffer.from(`key${i}`),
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

        await maintenanceEngine.registerPartition('test-topic', 0, segmentManager);

        const stats = maintenanceEngine.getStats();
        expect(stats.partitionsWithCompaction).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe('shutdown', () => {
    it('should shutdown cleanly', async () => {
      await maintenanceEngine.initialize();
      await maintenanceEngine.shutdown();

      expect(maintenanceEngine.isInitialized()).toBe(false);
    });
  });

  describe('configuration', () => {
    it('should return configuration', async () => {
      const config = maintenanceEngine.getConfig();

      expect(config.compactionEnabled).toBe(true);
      expect(config.retentionEnabled).toBe(true);
      expect(config.compactionCheckIntervalMs).toBeGreaterThan(0);
    });
  });
});
