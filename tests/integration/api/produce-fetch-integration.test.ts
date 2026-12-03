/**
 * Produce aur Fetch API integration tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Record } from '../../../src/api/record.js';
import {
  encodeRecord,
  decodeRecord,
  validateRecord,
} from '../../../src/api/record.js';

test('Integration - Produce then Fetch flow', () => {
  // Create record
  const record: Record = {
    key: Buffer.from('test-key'),
    value: Buffer.from('test-value'),
    headers: [],
    timestamp: Date.now(),
  };

  // Encode (produce)
  const encoded = encodeRecord(record);
  assert.ok(Buffer.isBuffer(encoded));

  // Decode (fetch)
  const { record: fetched } = decodeRecord(encoded);
  assert.deepEqual(fetched.key, record.key);
  assert.deepEqual(fetched.value, record.value);
});

test('Integration - Produce multiple records', () => {
  const records: Record[] = [];

  for (let i = 0; i < 10; i++) {
    records.push({
      key: Buffer.from(`key-${i}`),
      value: Buffer.from(`value-${i}`),
      headers: [],
      timestamp: Date.now(),
    });
  }

  // Encode all
  const encoded = records.map(r => encodeRecord(r));

  // Combine
  const combined = Buffer.concat(encoded);
  assert.ok(Buffer.isBuffer(combined));

  // Decode all from combined buffer
  let offset = 0;
  const decoded: Record[] = [];

  while (offset < combined.length) {
    try {
      const { record, bytesRead } = decodeRecord(combined.subarray(offset));
      decoded.push(record);
      offset += bytesRead;
    } catch {
      break;
    }
  }

  assert.equal(decoded.length, 10);
});

test('Integration - Produce with headers, Fetch and verify', () => {
  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [
      { key: 'correlation-id', value: Buffer.from('123') },
      { key: 'trace-id', value: Buffer.from('xyz') },
    ],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: fetched } = decodeRecord(encoded);

  assert.equal(fetched.headers.length, 2);
  assert.equal(fetched.headers[0]?.key, 'correlation-id');
  assert.equal(fetched.headers[1]?.key, 'trace-id');
});

test('Integration - Large value produce and fetch', () => {
  const largeValue = Buffer.alloc(1024 * 100, 'X'); // 100KB

  const record: Record = {
    key: Buffer.from('large-key'),
    value: largeValue,
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: fetched } = decodeRecord(encoded);

  assert.deepEqual(fetched.value, largeValue);
  assert.equal(fetched.value?.length, 102400);
});

test('Integration - Validation after produce and fetch', () => {
  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [],
    timestamp: Date.now(),
  };

  assert.equal(validateRecord(record), true);

  const encoded = encodeRecord(record);
  const { record: fetched } = decodeRecord(encoded);

  assert.equal(validateRecord(fetched), true);
});

test('Integration - Binary-safe produce and fetch', () => {
  const binaryValue = Buffer.from([0, 1, 2, 3, 255, 254, 253, 252]);

  const record: Record = {
    key: Buffer.from([255, 0, 128, 64]),
    value: binaryValue,
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: fetched } = decodeRecord(encoded);

  assert.deepEqual(fetched.key, record.key);
  assert.deepEqual(fetched.value, binaryValue);
});

test('Integration - Timestamp accuracy produce and fetch', () => {
  const baseTime = 1234567890123;

  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [],
    timestamp: baseTime,
  };

  const encoded = encodeRecord(record);
  const { record: fetched } = decodeRecord(encoded);

  assert.equal(fetched.timestamp, baseTime);
});

test('Integration - Null value handling', () => {
  const record: Record = {
    key: Buffer.from('key'),
    value: null,
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: fetched } = decodeRecord(encoded);

  assert.equal(fetched.value, null);
});

test('Integration - Null key handling', () => {
  const record: Record = {
    key: null,
    value: Buffer.from('value'),
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: fetched } = decodeRecord(encoded);

  assert.equal(fetched.key, null);
});

test('Integration - Mixed null headers', () => {
  const record: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [
      { key: 'h1', value: Buffer.from('v1') },
      { key: 'h2', value: null },
      { key: 'h3', value: Buffer.from('v3') },
    ],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(record);
  const { record: fetched } = decodeRecord(encoded);

  assert.equal(fetched.headers[0]?.value?.length, 2);
  assert.equal(fetched.headers[1]?.value, null);
  assert.equal(fetched.headers[2]?.value?.length, 2);
});

test('Integration - Sequential produce and fetch operations', () => {
  const records: Record[] = [];

  // Produce phase
  for (let i = 0; i < 5; i++) {
    records.push({
      key: Buffer.from(`k${i}`),
      value: Buffer.from(`v${i}`),
      headers: [],
      timestamp: Date.now(),
    });
  }

  // Encode all records
  const buffers = records.map(r => encodeRecord(r));

  // Fetch phase - decode from combined buffer
  const combined = Buffer.concat(buffers);
  let offset = 0;
  let count = 0;

  while (offset < combined.length && count < records.length) {
    const { record, bytesRead } = decodeRecord(combined.subarray(offset));
    assert.deepEqual(record.key, records[count]?.key);
    assert.deepEqual(record.value, records[count]?.value);
    offset += bytesRead;
    count++;
  }

  assert.equal(count, 5);
});
