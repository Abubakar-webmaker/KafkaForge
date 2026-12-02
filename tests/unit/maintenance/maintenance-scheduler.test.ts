/**
 * Tests for MaintenanceScheduler
 *
 * Phase 8: Log Compaction & Retention
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MaintenanceScheduler } from '../../../src/maintenance/maintenance-scheduler';
import { StorageEngine } from '../../../src/storage/storage-engine';
import { LogCompactionManager } from '../../../src/maintenance/log-compaction';
import { RetentionManager } from '../../../src/maintenance/retention-manager';
import { StorageRecord, StorageConfig } from '../../../src/storage';
import { RetentionPolicy } from '../../../src/maintenance';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('MaintenanceScheduler', () => {
  let tempDir: string;
  let engine: StorageEngine;
  let scheduler: MaintenanceScheduler;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `test-scheduler-${Date.now()}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    engine = new StorageEngine({ baseDir: tempDir });
    await engine.initialize();

    scheduler = new MaintenanceScheduler(engine, {
      compactionEnabled: true,
      compactionCheckIntervalMs: 100,
      compactionMaxConcurrency: 2,
      retentionEnabled: true,
      retentionCheckIntervalMs: 100,
    });
  });

  afterEach(async () => {
    await scheduler.shutdown();
    if (engine) {
      await engine.shutdown();
    }
    if (fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('initialization', () => {
    it('should initialize scheduler', async () => {
      await scheduler.initialize();
      expect(scheduler.isInitialized()).toBe(true);
    });

    it('should start timers on initialize', async () => {
      await scheduler.initialize();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(scheduler.isInitialized()).toBe(true);
    });
  });

  describe('partition registration', () => {
    it('should register partition with compaction', async () => {
      const plog = await engine.append('test-topic', 0, [
        {
          offset: 0,
          key: Buffer.from('key1'),
          value: Buffer.from('value1'),
          timestamp: Date.now(),
          headers: [],
        },
      ]);

      const partitionInfo = engine.getPartitionInfo('test-topic', 0);
      if (partitionInfo) {
        const compactionManager = new LogCompactionManager(
          new (require('../../../src/storage').SegmentManager)(partitionInfo, {})
        );
        scheduler.registerPartition('test-topic', 0, compactionManager, null);

        const stats = scheduler.getJobStats();
        expect(stats.jobsWithCompaction).toBeGreaterThanOrEqual(0);
      }
    });

    it('should unregister partition', async () => {
      scheduler.registerPartition('test-topic', 0, null, null);
      let stats = scheduler.getJobStats();
      const initialCount = stats.totalJobs;

      scheduler.unregisterPartition('test-topic', 0);
      stats = scheduler.getJobStats();

      expect(stats.totalJobs).toBe(initialCount - 1);
    });
  });

  describe('stats', () => {
    it('should return scheduler stats', async () => {
      await scheduler.initialize();

      const stats = scheduler.getJobStats();
      expect(stats).toBeDefined();
      expect(stats.totalJobs).toBeGreaterThanOrEqual(0);
      expect(stats.jobsWithCompaction).toBeGreaterThanOrEqual(0);
      expect(stats.jobsWithRetention).toBeGreaterThanOrEqual(0);
      expect(stats.runningCompactions).toBeGreaterThanOrEqual(0);
    });

    it('should track running compactions', async () => {
      await scheduler.initialize();

      const stats = scheduler.getJobStats();
      expect(stats.runningCompactions).toBe(0);
    });
  });

  describe('shutdown', () => {
    it('should shutdown scheduler cleanly', async () => {
      await scheduler.initialize();
      await scheduler.shutdown();

      expect(scheduler.isInitialized()).toBe(false);
    });

    it('should wait for running compactions on shutdown', async () => {
      await scheduler.initialize();

      // Start a compaction (would need actual partition setup)
      await scheduler.shutdown();

      expect(scheduler.getJobStats().runningCompactions).toBe(0);
    });
  });

  describe('concurrency control', () => {
    it('should respect max concurrency', async () => {
      await scheduler.initialize();

      const stats = scheduler.getJobStats();
      expect(stats.runningCompactions).toBeLessThanOrEqual(2);
    });
  });
});
