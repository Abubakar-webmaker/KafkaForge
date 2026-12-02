/**
 * Tests for compaction types and validation
 *
 * Phase 8: Log Compaction & Retention
 */

import { describe, it, expect } from 'vitest';
import {
  RetentionPolicy,
  MaintenanceConfig,
  validateRetentionPolicy,
  validateMaintenanceConfig,
  MaintenanceError,
  DEFAULT_MAINTENANCE_CONFIG,
} from '../../../src/maintenance';

describe('Compaction Types', () => {
  describe('validateRetentionPolicy', () => {
    it('should validate TIME policy', () => {
      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 7 * 24 * 60 * 60 * 1000, // 7 days
      };
      expect(validateRetentionPolicy(policy)).toBe(true);
    });

    it('should validate SIZE policy', () => {
      const policy: RetentionPolicy = {
        type: 'SIZE',
        value: 1024 * 1024 * 1024, // 1GB
      };
      expect(validateRetentionPolicy(policy)).toBe(true);
    });

    it('should validate SEGMENT_COUNT policy', () => {
      const policy: RetentionPolicy = {
        type: 'SEGMENT_COUNT',
        value: 10,
      };
      expect(validateRetentionPolicy(policy)).toBe(true);
    });

    it('should validate policy with tombstone retention', () => {
      const policy: RetentionPolicy = {
        type: 'TIME',
        value: 7 * 24 * 60 * 60 * 1000,
        tombstoneRetentionMs: 24 * 60 * 60 * 1000,
      };
      expect(validateRetentionPolicy(policy)).toBe(true);
    });

    it('should reject policy with invalid type', () => {
      const policy = {
        type: 'INVALID' as any,
        value: 1000,
      };
      expect(validateRetentionPolicy(policy)).toBe(false);
    });

    it('should reject policy with negative value', () => {
      const policy: RetentionPolicy = {
        type: 'TIME',
        value: -1000,
      };
      expect(validateRetentionPolicy(policy)).toBe(false);
    });

    it('should reject policy with zero value', () => {
      const policy: RetentionPolicy = {
        type: 'SIZE',
        value: 0,
      };
      expect(validateRetentionPolicy(policy)).toBe(false);
    });

    it('should reject null policy', () => {
      expect(validateRetentionPolicy(null as any)).toBe(false);
    });
  });

  describe('validateMaintenanceConfig', () => {
    it('should validate valid config', () => {
      const config: MaintenanceConfig = {
        compactionEnabled: true,
        compactionCheckIntervalMs: 60 * 1000,
        compactionMaxConcurrency: 2,
        retentionEnabled: true,
        retentionCheckIntervalMs: 60 * 1000,
        compactionProgressCheckMs: 5 * 1000,
      };
      expect(validateMaintenanceConfig(config)).toBe(true);
    });

    it('should validate config with retention settings', () => {
      const config: MaintenanceConfig = {
        compactionEnabled: true,
        compactionCheckIntervalMs: 60 * 1000,
        compactionMaxConcurrency: 2,
        retentionEnabled: true,
        retentionCheckIntervalMs: 60 * 1000,
        defaultRetentionMs: 7 * 24 * 60 * 60 * 1000,
        defaultRetentionBytes: 1024 * 1024 * 1024,
        tombstoneRetentionMs: 24 * 60 * 60 * 1000,
        compactionProgressCheckMs: 5 * 1000,
      };
      expect(validateMaintenanceConfig(config)).toBe(true);
    });

    it('should reject config with negative interval', () => {
      const config = {
        compactionEnabled: true,
        compactionCheckIntervalMs: -1000 as any,
        compactionMaxConcurrency: 2,
        retentionEnabled: true,
        retentionCheckIntervalMs: 60 * 1000,
        compactionProgressCheckMs: 5 * 1000,
      };
      expect(validateMaintenanceConfig(config)).toBe(false);
    });

    it('should reject config with zero concurrency', () => {
      const config = {
        compactionEnabled: true,
        compactionCheckIntervalMs: 60 * 1000,
        compactionMaxConcurrency: 0 as any,
        retentionEnabled: true,
        retentionCheckIntervalMs: 60 * 1000,
        compactionProgressCheckMs: 5 * 1000,
      };
      expect(validateMaintenanceConfig(config)).toBe(false);
    });

    it('should reject null config', () => {
      expect(validateMaintenanceConfig(null as any)).toBe(false);
    });
  });

  describe('MaintenanceError', () => {
    it('should create error with message and code', () => {
      const error = new MaintenanceError('Test error', 'TEST_ERROR');
      expect(error.message).toBe('Test error');
      expect(error.code).toBe('TEST_ERROR');
      expect(error.name).toBe('MaintenanceError');
    });

    it('should create error with context', () => {
      const context = { topicName: 'test-topic', partitionId: 0 };
      const error = new MaintenanceError('Compaction failed', 'COMPACTION_FAILED', context);
      expect(error.context).toEqual(context);
    });

    it('should be instanceof Error', () => {
      const error = new MaintenanceError('Test', 'TEST');
      expect(error).toBeInstanceOf(Error);
    });
  });

  describe('Default Configuration', () => {
    it('should have valid default config', () => {
      expect(validateMaintenanceConfig(DEFAULT_MAINTENANCE_CONFIG)).toBe(true);
    });

    it('should have compaction enabled by default', () => {
      expect(DEFAULT_MAINTENANCE_CONFIG.compactionEnabled).toBe(true);
    });

    it('should have retention enabled by default', () => {
      expect(DEFAULT_MAINTENANCE_CONFIG.retentionEnabled).toBe(true);
    });

    it('should have reasonable default intervals', () => {
      expect(DEFAULT_MAINTENANCE_CONFIG.compactionCheckIntervalMs).toBe(60 * 1000);
      expect(DEFAULT_MAINTENANCE_CONFIG.retentionCheckIntervalMs).toBe(60 * 1000);
    });

    it('should have default retention time', () => {
      expect(DEFAULT_MAINTENANCE_CONFIG.defaultRetentionMs).toBe(7 * 24 * 60 * 60 * 1000);
    });
  });
});
