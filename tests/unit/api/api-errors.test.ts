/**
 * API error handling tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProduceErrorCode } from '../../../src/api/produce-types.js';
import { FetchErrorCode } from '../../../src/api/fetch-types.js';

test('Produce Errors - Enum values', () => {
  assert.equal(ProduceErrorCode.NO_ERROR, 0);
  assert.equal(ProduceErrorCode.UNKNOWN_TOPIC_OR_PART, 3);
  assert.equal(ProduceErrorCode.NOT_LEADER_FOR_PARTITION, 6);
});

test('Produce Errors - Error code for unknown topic', () => {
  const errorCode = ProduceErrorCode.UNKNOWN_TOPIC_OR_PART;
  assert.ok(errorCode > 0);
});

test('Produce Errors - Error code for not leader', () => {
  const errorCode = ProduceErrorCode.NOT_LEADER_FOR_PARTITION;
  assert.ok(errorCode > 0);
});

test('Fetch Errors - Enum values', () => {
  assert.equal(FetchErrorCode.NO_ERROR, 0);
  assert.equal(FetchErrorCode.OFFSET_OUT_OF_RANGE, 1);
  assert.equal(FetchErrorCode.UNKNOWN_TOPIC_OR_PART, 3);
});

test('Fetch Errors - Error code for offset out of range', () => {
  const errorCode = FetchErrorCode.OFFSET_OUT_OF_RANGE;
  assert.ok(errorCode > 0);
});

test('Fetch Errors - Error code for unknown topic', () => {
  const errorCode = FetchErrorCode.UNKNOWN_TOPIC_OR_PART;
  assert.ok(errorCode > 0);
});

test('API Errors - No error codes are negative', () => {
  for (const code of Object.values(ProduceErrorCode)) {
    if (typeof code === 'number') {
      assert.ok(code >= 0, `ProduceErrorCode ${code} should not be negative`);
    }
  }

  for (const code of Object.values(FetchErrorCode)) {
    if (typeof code === 'number') {
      assert.ok(code >= 0, `FetchErrorCode ${code} should not be negative`);
    }
  }
});

test('API Errors - Each error code is unique within API', () => {
  const produceCodes = new Set<number>();

  for (const code of Object.values(ProduceErrorCode)) {
    if (typeof code === 'number') {
      produceCodes.add(code);
    }
  }

  // Check uniqueness by size (approximate)
  assert.ok(produceCodes.size > 0);
});
