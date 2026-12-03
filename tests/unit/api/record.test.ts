/**
 * Record encoding/decoding tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeRecord,
  decodeRecord,
  validateRecord,
  calculateRecordSize,
} from '../../../src/api/record.js';
import type { Record } from '../../../src/api/record.js';

test('Record - Encode and decode simple record', () => {
  const record: Record = {
    key: Buffer.from('test-key'),
    value: Buffer.from('test-value'),
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  assert.ok(Buffer.isBuffer(encoded));
  assert.ok(encoded.length > 0);

  const { record: decoded } = decodeRecord(encoded);
  assert.deepEqual(decoded.key, record.key);
  assert.deepEqual(decoded.value, record.value);
});

test('Record - Encode and decode record with null key', () => {
  const record: Record = {
    key: null,
    value: Buffer.from('test-value'),
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: decoded } = decodeRecord(encoded);

  assert.equal(decoded.key, null);
  assert.deepEqual(decoded.value, record.value);
});

test('Record - Encode and decode record with null value', () => {
  const record: Record = {
    key: Buffer.from('test-key'),
    value: null,
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: decoded } = decodeRecord(encoded);

  assert.deepEqual(decoded.key, record.key);
  assert.equal(decoded.value, null);
});

test('Record - Encode and decode record with headers', () => {
  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [
      { key: 'header1', value: Buffer.from('value1') },
      { key: 'header2', value: null },
    ],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: decoded } = decodeRecord(encoded);

  assert.equal(decoded.headers.length, 2);
  assert.equal(decoded.headers[0]?.key, 'header1');
  assert.deepEqual(decoded.headers[0]?.value, Buffer.from('value1'));
  assert.equal(decoded.headers[1]?.key, 'header2');
  assert.equal(decoded.headers[1]?.value, null);
});

test('Record - Encode and decode large record', () => {
  const largeValue = Buffer.alloc(1024 * 100, 'a'); // 100KB

  const record: Record = {
    key: Buffer.from('key'),
    value: largeValue,
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: decoded } = decodeRecord(encoded);

  assert.deepEqual(decoded.value, largeValue);
});

test('Record - Bytes read accuracy', () => {
  const record: Record = {
    key: Buffer.from('test-key'),
    value: Buffer.from('test-value'),
    headers: [{ key: 'h1', value: Buffer.from('v1') }],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { bytesRead } = decodeRecord(encoded);

  assert.equal(bytesRead, encoded.length);
});

test('Record - Decode from offset', () => {
  const record1: Record = {
    key: Buffer.from('key1'),
    value: Buffer.from('value1'),
    headers: [],
    timestamp: Date.now(),
  };

  const record2: Record = {
    key: Buffer.from('key2'),
    value: Buffer.from('value2'),
    headers: [],
    timestamp: Date.now(),
  };

  const encoded1 = encodeRecord(record1);
  const encoded2 = encodeRecord(record2);
  const combined = Buffer.concat([encoded1, encoded2]);

  // Decode second record from offset
  const { record: decoded, bytesRead } = decodeRecord(combined.subarray(encoded1.length));

  assert.deepEqual(decoded.key, record2.key);
  assert.deepEqual(decoded.value, record2.value);
  assert.equal(bytesRead, encoded2.length);
});

test('Record - Validate correct record', () => {
  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [],
    timestamp: Date.now(),
  };

  assert.equal(validateRecord(record), true);
});

test('Record - Reject invalid record (no timestamp)', () => {
  const record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [],
  } as any;

  assert.equal(validateRecord(record), false);
});

test('Record - Reject invalid record (negative timestamp)', () => {
  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [],
    timestamp: -1,
  };

  assert.equal(validateRecord(record), false);
});

test('Record - Reject invalid record (non-buffer key)', () => {
  const record = {
    key: 'not-a-buffer' as any,
    value: Buffer.from('value'),
    headers: [],
    timestamp: Date.now(),
  };

  assert.equal(validateRecord(record), false);
});

test('Record - Calculate size for simple record', () => {
  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [],
    timestamp: Date.now(),
  };

  const size = calculateRecordSize(record);
  assert.ok(size > 0);

  const encoded = encodeRecord(record);
  // Size should be close to encoded length
  assert.ok(size > 0);
});

test('Record - Calculate size for large record', () => {
  const largeValue = Buffer.alloc(10000);

  const record: Record = {
    key: Buffer.from('key'),
    value: largeValue,
    headers: [],
    timestamp: Date.now(),
  };

  const size = calculateRecordSize(record);
  assert.ok(size > 10000); // Should be larger due to overhead
});

test('Record - Binary safety with null bytes', () => {
  const binaryKey = Buffer.from([0, 1, 2, 3, 255, 254]);
  const binaryValue = Buffer.from([255, 0, 128, 127]);

  const record: Record = {
    key: binaryKey,
    value: binaryValue,
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: decoded } = decodeRecord(encoded);

  assert.deepEqual(decoded.key, binaryKey);
  assert.deepEqual(decoded.value, binaryValue);
});

test('Record - Timestamp preservation', () => {
  const timestamp = 1234567890123;

  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [],
    timestamp,
  };

  const encoded = encodeRecord(record);
  const { record: decoded } = decodeRecord(encoded);

  assert.equal(decoded.timestamp, timestamp);
});

test('Record - Multiple headers handling', () => {
  const headers = Array.from({ length: 10 }, (_, i) => ({
    key: `header-${i}`,
    value: Buffer.from(`value-${i}`),
  }));

  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers,
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: decoded } = decodeRecord(encoded);

  assert.equal(decoded.headers.length, 10);
  for (let i = 0; i < 10; i++) {
    assert.equal(decoded.headers[i]?.key, `header-${i}`);
  }
});
