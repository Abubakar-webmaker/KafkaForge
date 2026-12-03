/**
 * Produce aur Fetch concurrency tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeRecord, decodeRecord } from '../../../src/api/record.js';
import type { Record } from '../../../src/api/record.js';

test('Concurrency - Multiple concurrent produce operations', async () => {
  const produceOps = [];

  for (let i = 0; i < 100; i++) {
    produceOps.push(
      Promise.resolve().then(() => {
        const record: Record = {
          key: Buffer.from(`key-${i}`),
          value: Buffer.from(`value-${i}`),
          headers: [],
          timestamp: Date.now(),
        };

        return encodeRecord(record);
      })
    );
  }

  const results = await Promise.all(produceOps);
  assert.equal(results.length, 100);
  assert.ok(results.every(r => Buffer.isBuffer(r)));
});

test('Concurrency - Multiple concurrent fetch operations', async () => {
  // Create a test buffer
  const testRecord: Record = {
    key: Buffer.from('key'),
    value: Buffer.from('value'),
    headers: [],
    timestamp: Date.now(),
  };

  const encoded = encodeRecord(testRecord);

  // Concurrent fetches from same buffer
  const fetchOps = [];

  for (let i = 0; i < 50; i++) {
    fetchOps.push(
      Promise.resolve().then(() => {
        const { record } = decodeRecord(encoded);
        return record;
      })
    );
  }

  const results = await Promise.all(fetchOps);
  assert.equal(results.length, 50);
  assert.ok(results.every(r => r.key?.equals(testRecord.key)));
});

test('Concurrency - Interleaved produce and fetch', async () => {
  const operations = [];
  const buffers: Buffer[] = [];

  // Mix produce and fetch operations
  for (let i = 0; i < 100; i++) {
    if (i % 2 === 0) {
      // Produce
      operations.push(
        Promise.resolve().then(() => {
          const record: Record = {
            key: Buffer.from(`key-${i}`),
            value: Buffer.from(`value-${i}`),
            headers: [],
            timestamp: Date.now(),
          };

          const encoded = encodeRecord(record);
          buffers.push(encoded);
          return encoded;
        })
      );
    } else {
      // Fetch
      if (buffers.length > 0) {
        const bufferIdx = i % buffers.length;
        operations.push(
          Promise.resolve().then(() => {
            const { record } = decodeRecord(buffers[bufferIdx]!);
            return record;
          })
        );
      }
    }
  }

  await Promise.all(operations);
  assert.ok(buffers.length > 0);
});

test('Concurrency - Produce stream into single buffer', async () => {
  const records: Record[] = [];

  // Produce records concurrently
  for (let i = 0; i < 50; i++) {
    records.push({
      key: Buffer.from(`key-${i}`),
      value: Buffer.from(`value-${i}`),
      headers: [],
      timestamp: Date.now(),
    });
  }

  // Encode all concurrently
  const produceOps = records.map(r =>
    Promise.resolve().then(() => encodeRecord(r))
  );

  const encoded = await Promise.all(produceOps);

  // Combine into single buffer
  const combined = Buffer.concat(encoded);

  // Fetch all from combined buffer (sequential)
  let offset = 0;
  let count = 0;

  while (offset < combined.length) {
    const { record, bytesRead } = decodeRecord(combined.subarray(offset));
    assert.ok(record);
    offset += bytesRead;
    count++;
  }

  assert.equal(count, 50);
});

test('Concurrency - Stress test: many small records', async () => {
  const recordCount = 1000;
  const buffers: Buffer[] = [];

  // Produce many records
  for (let i = 0; i < recordCount; i++) {
    const record: Record = {
      key: Buffer.from(`k${i}`),
      value: Buffer.from(`v${i}`),
      headers: [],
      timestamp: Date.now(),
    };

    buffers.push(encodeRecord(record));
  }

  assert.equal(buffers.length, recordCount);

  // Fetch all concurrently
  const fetchOps = buffers.map(buffer =>
    Promise.resolve().then(() => {
      const { record } = decodeRecord(buffer);
      return record;
    })
  );

  const results = await Promise.all(fetchOps);
  assert.equal(results.length, recordCount);
});

test('Concurrency - Stress test: large records', async () => {
  const largeValue = Buffer.alloc(100 * 1024); // 100KB each
  const recordCount = 100;

  // Produce large records
  const produceOps = [];

  for (let i = 0; i < recordCount; i++) {
    produceOps.push(
      Promise.resolve().then(() => {
        const record: Record = {
          key: Buffer.from(`key-${i}`),
          value: largeValue,
          headers: [],
          timestamp: Date.now(),
        };

        return encodeRecord(record);
      })
    );
  }

  const buffers = await Promise.all(produceOps);

  // Fetch concurrently
  const fetchOps = buffers.map(buffer =>
    Promise.resolve().then(() => {
      const { record } = decodeRecord(buffer);
      return record;
    })
  );

  const results = await Promise.all(fetchOps);
  assert.equal(results.length, recordCount);
  assert.ok(results.every(r => r.value?.length === 100 * 1024));
});
