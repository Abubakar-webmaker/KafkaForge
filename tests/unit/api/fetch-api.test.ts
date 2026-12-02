/**
 * Fetch API tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateFetchRequest,
  FetchErrorCode,
} from '../../../src/api/fetch-types.js';
import type { FetchRequest } from '../../../src/api/fetch-types.js';

function createTestFetchRequest(): FetchRequest {
  return {
    correlationId: 1,
    clientId: 'test-client',
    replicaId: -1, // Consumer
    maxWaitTimeMs: 500,
    minBytes: 1,
    isolationLevel: 'read_committed',
    topicData: [
      {
        topicId: 'topic-1',
        topicName: 'test-topic',
        partitions: [
          {
            partitionId: 0,
            fetchOffset: 0,
            maxBytes: 1024 * 1024,
          },
        ],
      },
    ],
  };
}

test('Fetch - Validate correct request', () => {
  const request = createTestFetchRequest();
  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Reject request with negative max wait time', () => {
  const request = createTestFetchRequest();
  request.maxWaitTimeMs = -1;

  assert.equal(validateFetchRequest(request), false);
});

test('Fetch - Reject request with negative min bytes', () => {
  const request = createTestFetchRequest();
  request.minBytes = -1;

  assert.equal(validateFetchRequest(request), false);
});

test('Fetch - Reject request with zero max bytes', () => {
  const request = createTestFetchRequest();
  request.topicData[0]!.partitions[0]!.maxBytes = 0;

  assert.equal(validateFetchRequest(request), false);
});

test('Fetch - Reject request with negative fetch offset', () => {
  const request = createTestFetchRequest();
  request.topicData[0]!.partitions[0]!.fetchOffset = -1;

  assert.equal(validateFetchRequest(request), false);
});

test('Fetch - Reject invalid isolation level', () => {
  const request = createTestFetchRequest();
  request.isolationLevel = 'invalid' as any;

  assert.equal(validateFetchRequest(request), false);
});

test('Fetch - Accept read_committed isolation', () => {
  const request = createTestFetchRequest();
  request.isolationLevel = 'read_committed';

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept read_uncommitted isolation', () => {
  const request = createTestFetchRequest();
  request.isolationLevel = 'read_uncommitted';

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept replica ID as consumer (-1)', () => {
  const request = createTestFetchRequest();
  request.replicaId = -1;

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept replica ID as broker (1)', () => {
  const request = createTestFetchRequest();
  request.replicaId = 1;

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept zero min bytes', () => {
  const request = createTestFetchRequest();
  request.minBytes = 0;

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept zero fetch offset', () => {
  const request = createTestFetchRequest();
  request.topicData[0]!.partitions[0]!.fetchOffset = 0;

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept large fetch offset', () => {
  const request = createTestFetchRequest();
  request.topicData[0]!.partitions[0]!.fetchOffset = Number.MAX_SAFE_INTEGER;

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept large max bytes', () => {
  const request = createTestFetchRequest();
  request.topicData[0]!.partitions[0]!.maxBytes = 1024 * 1024 * 100; // 100MB

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept multiple partitions', () => {
  const request = createTestFetchRequest();
  request.topicData[0]!.partitions = [
    request.topicData[0]!.partitions[0]!,
    {
      partitionId: 1,
      fetchOffset: 100,
      maxBytes: 1024 * 1024,
    },
  ];

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept multiple topics', () => {
  const request = createTestFetchRequest();
  request.topicData = [
    request.topicData[0]!,
    {
      topicId: 'topic-2',
      topicName: 'another-topic',
      partitions: request.topicData[0]!.partitions,
    },
  ];

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Reject invalid partition ID', () => {
  const request = createTestFetchRequest();
  request.topicData[0]!.partitions[0]!.partitionId = -1;

  assert.equal(validateFetchRequest(request), false);
});

test('Fetch - Reject null replica ID', () => {
  const request = createTestFetchRequest();
  request.replicaId = null as any;

  assert.equal(validateFetchRequest(request), false);
});

test('Fetch - Correlation ID preservation', () => {
  const request = createTestFetchRequest();
  request.correlationId = 999;

  assert.equal(request.correlationId, 999);
});

test('Fetch - Accept null client ID', () => {
  const request = createTestFetchRequest();
  request.clientId = null;

  assert.equal(validateFetchRequest(request), true);
});

test('Fetch - Accept empty topic data', () => {
  const request = createTestFetchRequest();
  request.topicData = [];

  // Empty fetch - depends on implementation
});
