/**
 * Tests for storage types and validation
 *
 * Phase 7: Log Segments & Storage Engine
 */

import { describe, it, expect } from 'vitest';
import {
  StorageRecord,
  SegmentMetadata,
  validateStorageRecord,
  validateSegmentMetadata,
  StorageError,
} from '../../../src/storage';

describe('Storage Types', () => {
  describe('validateStorageRecord', () => {
    it('should validate a valid storage record', () => {
      const record: StorageRecord = {
        offset: 0,
        key: Buffer.from('key'),
        value: Buffer.from('value'),
        timestamp: Date.now(),
        headers: [],
      };
      expect(validateStorageRecord(record)).toBe(true);
    });

    it('should validate record with null key and value', () => {
      const record: StorageRecord = {
        offset: 0,
        key: null,
        value: null,
        timestamp: Date.now(),
        headers: [],
      };
      expect(validateStorageRecord(record)).toBe(true);
    });

    it('should validate record with headers', () => {
      const record: StorageRecord = {
        offset: 0,
        key: Buffer.from('key'),
        value: Buffer.from('value'),
        timestamp: Date.now(),
        headers: [
          { key: 'header1', value: Buffer.from('val1') },
          { key: 'header2', value: null },
        ],
      };
      expect(validateStorageRecord(record)).toBe(true);
    });

    it('should reject record with negative offset', () => {
      const record: StorageRecord = {
        offset: -1,
        key: Buffer.from('key'),
        value: Buffer.from('value'),
        timestamp: Date.now(),
        headers: [],
      };
      expect(validateStorageRecord(record)).toBe(false);
    });

    it('should reject record with negative timestamp', () => {
      const record: StorageRecord = {
        offset: 0,
        key: Buffer.from('key'),
        value: Buffer.from('value'),
        timestamp: -1,
        headers: [],
      };
      expect(validateStorageRecord(record)).toBe(false);
    });

    it('should reject record with invalid key', () => {
      const record = {
        offset: 0,
        key: 'not a buffer' as any,
        value: Buffer.from('value'),
        timestamp: Date.now(),
        headers: [],
      };
      expect(validateStorageRecord(record)).toBe(false);
    });

    it('should reject record with invalid headers', () => {
      const record = {
        offset: 0,
        key: Buffer.from('key'),
        value: Buffer.from('value'),
        timestamp: Date.now(),
        headers: 'not an array' as any,
      };
      expect(validateStorageRecord(record)).toBe(false);
    });

    it('should reject null record', () => {
      expect(validateStorageRecord(null as any)).toBe(false);
    });
  });

  describe('validateSegmentMetadata', () => {
    it('should validate valid segment metadata', () => {
      const metadata: SegmentMetadata = {
        segmentId: '00000000000000000000',
        baseOffset: 0,
        state: 'ACTIVE',
        createdAt: Date.now(),
        size: 1024,
        recordCount: 10,
        maxTimestamp: Date.now(),
        minTimestamp: Date.now() - 1000,
        path: '/data/topic/partition-0',
      };
      expect(validateSegmentMetadata(metadata)).toBe(true);
    });

    it('should validate segment in INACTIVE state', () => {
      const metadata: SegmentMetadata = {
        segmentId: '00000000000000001000',
        baseOffset: 1000,
        state: 'INACTIVE',
        createdAt: Date.now() - 10000,
        rolledAt: Date.now(),
        size: 2048,
        recordCount: 20,
        maxTimestamp: Date.now(),
        minTimestamp: Date.now() - 10000,
        path: '/data/topic/partition-0',
      };
      expect(validateSegmentMetadata(metadata)).toBe(true);
    });

    it('should validate segment in DELETED state', () => {
      const metadata: SegmentMetadata = {
        segmentId: '00000000000000002000',
        baseOffset: 2000,
        state: 'DELETED',
        createdAt: Date.now() - 20000,
        deletedAt: Date.now(),
        size: 0,
        recordCount: 0,
        maxTimestamp: -1,
        minTimestamp: -1,
        path: '/data/topic/partition-0',
      };
      expect(validateSegmentMetadata(metadata)).toBe(true);
    });

    it('should reject metadata with empty segmentId', () => {
      const metadata = {
        segmentId: '',
        baseOffset: 0,
        state: 'ACTIVE',
        createdAt: Date.now(),
        size: 1024,
        recordCount: 10,
        maxTimestamp: Date.now(),
        minTimestamp: Date.now() - 1000,
        path: '/data/topic/partition-0',
      };
      expect(validateSegmentMetadata(metadata)).toBe(false);
    });

    it('should reject metadata with negative baseOffset', () => {
      const metadata = {
        segmentId: '00000000000000000000',
        baseOffset: -1,
        state: 'ACTIVE',
        createdAt: Date.now(),
        size: 1024,
        recordCount: 10,
        maxTimestamp: Date.now(),
        minTimestamp: Date.now() - 1000,
        path: '/data/topic/partition-0',
      };
      expect(validateSegmentMetadata(metadata)).toBe(false);
    });

    it('should reject metadata with invalid state', () => {
      const metadata = {
        segmentId: '00000000000000000000',
        baseOffset: 0,
        state: 'INVALID' as any,
        createdAt: Date.now(),
        size: 1024,
        recordCount: 10,
        maxTimestamp: Date.now(),
        minTimestamp: Date.now() - 1000,
        path: '/data/topic/partition-0',
      };
      expect(validateSegmentMetadata(metadata)).toBe(false);
    });

    it('should reject null metadata', () => {
      expect(validateSegmentMetadata(null as any)).toBe(false);
    });
  });

  describe('StorageError', () => {
    it('should create error with message and code', () => {
      const error = new StorageError('Test error', 'TEST_ERROR');
      expect(error.message).toBe('Test error');
      expect(error.code).toBe('TEST_ERROR');
      expect(error.name).toBe('StorageError');
    });

    it('should create error with context', () => {
      const context = { topicName: 'test-topic', partitionId: 0 };
      const error = new StorageError('Partition not found', 'PARTITION_NOT_FOUND', context);
      expect(error.context).toEqual(context);
    });

    it('should be instanceof Error', () => {
      const error = new StorageError('Test', 'TEST');
      expect(error).toBeInstanceOf(Error);
    });
  });
});
