/**
 * Storage Types Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Storage Types - Record structure', () => {
  interface Record {
    key: Buffer | null;
    value: Buffer;
    timestamp: number;
    headers?: Array<[string, Buffer]>;
  }

  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    timestamp: Date.now(),
  };

  assert.ok(Buffer.isBuffer(record.value));
  assert.ok(record.timestamp > 0);
});

test('Storage Types - Segment metadata', () => {
  interface SegmentMetadata {
    id: string;
    baseOffset: number;
    nextOffset: number;
    size: number;
    createdAt: number;
    lastModified: number;
  }

  const metadata: SegmentMetadata = {
    id: 'seg-0',
    baseOffset: 0,
    nextOffset: 1000,
    size: 1024 * 1024,
    createdAt: Date.now(),
    lastModified: Date.now(),
  };

  assert.ok(metadata.nextOffset >= metadata.baseOffset);
  assert.ok(metadata.size > 0);
});

test('Storage Types - Log range', () => {
  interface LogRange {
    start: number;
    end: number;
  }

  const range: LogRange = { start: 0, end: 1000 };

  assert.ok(range.end >= range.start);
});

test('Storage Types - Offset index entry', () => {
  interface IndexEntry {
    logOffset: number;
    fileOffset: number;
  }

  const entry: IndexEntry = {
    logOffset: 100,
    fileOffset: 1024,
  };

  assert.equal(typeof entry.logOffset, 'number');
  assert.equal(typeof entry.fileOffset, 'number');
});

test('Storage Types - Persistence guarantee level', () => {
  type PersistenceLevel = 'VOLATILE' | 'FSYNC' | 'REPLICATED';

  interface StorageConfig {
    level: PersistenceLevel;
  }

  const config: StorageConfig = { level: 'REPLICATED' };

  assert.ok(['VOLATILE', 'FSYNC', 'REPLICATED'].includes(config.level));
});
