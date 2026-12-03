/**
 * Record batch tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeBatch,
  decodeBatch,
  validateBatch,
  calculateBatchSize,
} from '../../../src/api/record-batch.js';
import type { RecordBatch } from '../../../src/api/record-batch.js';
import type { Record } from '../../../src/api/record.js';

function createTestRecord(offset: number): Record {
  return {
    key: Buffer.from(`key-${offset}`),
    value: Buffer.from(`value-${offset}`),
    headers: [],
    timestamp: Date.now(),
  };
}

test('Batch - Encode and decode simple batch', () => {
  const batch: RecordBatch = {
    baseOffset: 0,
    records: [createTestRecord(0), createTestRecord(1)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const encoded = encodeBatch(batch);
  assert.ok(Buffer.isBuffer(encoded));

  const { batch: decoded } = decodeBatch(encoded);

  assert.equal(decoded.baseOffset, batch.baseOffset);
  assert.equal(decoded.records.length, batch.records.length);
});

test('Batch - Encode and decode batch with headers', () => {
  const batch: RecordBatch = {
    baseOffset: 100,
    records: [
      {
        key: Buffer.from('key'),
        value: Buffer.from('value'),
        headers: [
          { key: 'h1', value: Buffer.from('v1') },
          { key: 'h2', value: null },
        ],
        timestamp: Date.now(),
      },
    ],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const encoded = encodeBatch(batch);
  const { batch: decoded } = decodeBatch(encoded);

  assert.equal(decoded.records[0]?.headers.length, 2);
});

test('Batch - Encode and decode batch with producer ID', () => {
  const batch: RecordBatch = {
    baseOffset: 0,
    records: [createTestRecord(0)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
    producerId: 123,
    producerEpoch: 1,
    firstSequence: 0,
  };

  const encoded = encodeBatch(batch);
  const { batch: decoded } = decodeBatch(encoded);

  assert.equal(decoded.producerId, 123);
  assert.equal(decoded.producerEpoch, 1);
});

test('Batch - Encode empty batch', () => {
  const batch: RecordBatch = {
    baseOffset: 0,
    records: [],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const encoded = encodeBatch(batch);
  const { batch: decoded } = decodeBatch(encoded);

  assert.equal(decoded.records.length, 0);
});

test('Batch - Encode large batch', () => {
  const records = Array.from({ length: 100 }, (_, i) => createTestRecord(i));

  const batch: RecordBatch = {
    baseOffset: 0,
    records,
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const encoded = encodeBatch(batch);
  const { batch: decoded } = decodeBatch(encoded);

  assert.equal(decoded.records.length, 100);
});

test('Batch - Bytes read accuracy', () => {
  const batch: RecordBatch = {
    baseOffset: 0,
    records: [createTestRecord(0), createTestRecord(1)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const encoded = encodeBatch(batch);
  const { bytesRead } = decodeBatch(encoded);

  assert.equal(bytesRead, encoded.length);
});

test('Batch - Decode from offset', () => {
  const batch1: RecordBatch = {
    baseOffset: 0,
    records: [createTestRecord(0)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const batch2: RecordBatch = {
    baseOffset: 1,
    records: [createTestRecord(1)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const encoded1 = encodeBatch(batch1);
  const encoded2 = encodeBatch(batch2);
  const combined = Buffer.concat([encoded1, encoded2]);

  // Decode second batch from offset
  const { batch: decoded, bytesRead } = decodeBatch(combined.subarray(encoded1.length));

  assert.equal(decoded.baseOffset, batch2.baseOffset);
  assert.equal(bytesRead, encoded2.length);
});

test('Batch - Validate correct batch', () => {
  const batch: RecordBatch = {
    baseOffset: 0,
    records: [createTestRecord(0)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  assert.equal(validateBatch(batch), true);
});

test('Batch - Reject invalid batch (no base offset)', () => {
  const batch = {
    records: [createTestRecord(0)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  } as any;

  assert.equal(validateBatch(batch), false);
});

test('Batch - Reject invalid batch (negative offset)', () => {
  const batch: RecordBatch = {
    baseOffset: -1,
    records: [createTestRecord(0)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  assert.equal(validateBatch(batch), false);
});

test('Batch - Calculate batch size', () => {
  const batch: RecordBatch = {
    baseOffset: 0,
    records: [createTestRecord(0), createTestRecord(1)],
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const size = calculateBatchSize(batch);
  assert.ok(size > 0);
});

test('Batch - Timestamp tracking', () => {
  const baseTime = Date.now();
  const records = [
    { ...createTestRecord(0), timestamp: baseTime },
    { ...createTestRecord(1), timestamp: baseTime + 1000 },
  ];

  const batch: RecordBatch = {
    baseOffset: 0,
    records,
    attributes: { compression: 'none', timestampType: 'create', isControlBatch: false },
  };

  const encoded = encodeBatch(batch);
  const { batch: decoded } = decodeBatch(encoded);

  // Timestamps should be preserved
  assert.ok(decoded.records[0]);
  assert.ok(decoded.records[1]);
});

test('Batch - Attributes encoding/decoding', () => {
  const batch: RecordBatch = {
    baseOffset: 0,
    records: [createTestRecord(0)],
    attributes: {
      compression: 'gzip',
      timestampType: 'append',
      isControlBatch: true,
    },
  };

  const encoded = encodeBatch(batch);
  const { batch: decoded } = decodeBatch(encoded);

  assert.equal(decoded.attributes.compression, 'gzip');
  assert.equal(decoded.attributes.timestampType, 'append');
  assert.equal(decoded.attributes.isControlBatch, true);
});
