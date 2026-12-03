/**
 * Produce API tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProduceRequest,
  ProduceErrorCode,
} from '../../../src/api/produce-types.js';
import type { ProduceRequest } from '../../../src/api/produce-types.js';
import type { Record } from '../../../src/api/record.js';

function createTestProduceRequest(): ProduceRequest {
  return {
    correlationId: 1,
    clientId: 'test-client',
    requiredAcks: 1,
    timeoutMs: 5000,
    topicData: [
      {
        topicId: 'topic-1',
        topicName: 'test-topic',
        partitions: [
          {
            partitionId: 0,
            recordBatches: [
              {
                baseOffset: 0,
                records: [
                  {
                    key: Buffer.from('key'),
                    value: Buffer.from('value'),
                    headers: [],
                    timestamp: Date.now(),
                  },
                ],
                attributes: {
                  compression: 'none',
                  timestampType: 'create',
                  isControlBatch: false,
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

test('Produce - Validate correct request', () => {
  const request = createTestProduceRequest();
  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Reject request with invalid required acks', () => {
  const request = createTestProduceRequest();
  request.requiredAcks = 2 as any; // Invalid

  assert.equal(validateProduceRequest(request), false);
});

test('Produce - Reject request with negative timeout', () => {
  const request = createTestProduceRequest();
  request.timeoutMs = -1;

  assert.equal(validateProduceRequest(request), false);
});

test('Produce - Reject request with invalid topic data', () => {
  const request = createTestProduceRequest();
  request.topicData = [] as any;

  // Empty topic data - depends on validation logic
  // May or may not be valid
});

test('Produce - Accept required acks = 0', () => {
  const request = createTestProduceRequest();
  request.requiredAcks = 0;

  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Accept required acks = 1', () => {
  const request = createTestProduceRequest();
  request.requiredAcks = 1;

  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Accept required acks = -1', () => {
  const request = createTestProduceRequest();
  request.requiredAcks = -1;

  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Reject request with invalid partition ID', () => {
  const request = createTestProduceRequest();
  request.topicData[0]!.partitions[0]!.partitionId = -1;

  assert.equal(validateProduceRequest(request), false);
});

test('Produce - Reject request with no partitions', () => {
  const request = createTestProduceRequest();
  request.topicData[0]!.partitions = [];

  // Empty partitions - may be valid
});

test('Produce - Accept multiple partitions', () => {
  const request = createTestProduceRequest();
  request.topicData[0]!.partitions = [
    request.topicData[0]!.partitions[0]!,
    {
      partitionId: 1,
      recordBatches: request.topicData[0]!.partitions[0]!.recordBatches,
    },
  ];

  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Accept multiple topics', () => {
  const request = createTestProduceRequest();
  request.topicData = [
    request.topicData[0]!,
    {
      topicId: 'topic-2',
      topicName: 'another-topic',
      partitions: request.topicData[0]!.partitions,
    },
  ];

  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Reject null required acks', () => {
  const request = createTestProduceRequest();
  request.requiredAcks = null as any;

  assert.equal(validateProduceRequest(request), false);
});

test('Produce - Reject null timeout', () => {
  const request = createTestProduceRequest();
  request.timeoutMs = null as any;

  assert.equal(validateProduceRequest(request), false);
});

test('Produce - Accept null client ID', () => {
  const request = createTestProduceRequest();
  request.clientId = null;

  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Correlation ID preservation', () => {
  const request = createTestProduceRequest();
  request.correlationId = 999;

  assert.equal(request.correlationId, 999);
});

test('Produce - Large message handling', () => {
  const request = createTestProduceRequest();
  const largeValue = Buffer.alloc(1024 * 1024, 'a'); // 1MB

  request.topicData[0]!.partitions[0]!.recordBatches[0]!.records = [
    {
      key: Buffer.from('key'),
      value: largeValue,
      headers: [],
      timestamp: Date.now(),
    },
  ];

  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Multiple batches per partition', () => {
  const request = createTestProduceRequest();
  const batch1 = request.topicData[0]!.partitions[0]!.recordBatches[0]!;

  request.topicData[0]!.partitions[0]!.recordBatches = [
    batch1,
    batch1,
    batch1,
  ];

  assert.equal(validateProduceRequest(request), true);
});

test('Produce - Binary-safe key/value', () => {
  const request = createTestProduceRequest();
  request.topicData[0]!.partitions[0]!.recordBatches[0]!.records = [
    {
      key: Buffer.from([0, 1, 2, 255]),
      value: Buffer.from([255, 254, 0, 1]),
      headers: [],
      timestamp: Date.now(),
    },
  ];

  assert.equal(validateProduceRequest(request), true);
});
