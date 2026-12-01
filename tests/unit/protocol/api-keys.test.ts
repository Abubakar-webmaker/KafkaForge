/**
 * API Keys Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiKey,
  isApiKeySupported,
  isApiVersionSupported,
  getApiName,
  getApiVersionRange,
  SUPPORTED_APIS,
} from '../../../src/protocol/api-keys.js';

test('API Keys - Basic functionality', async (t) => {
  await t.test('ApiKey enum values match Kafka', () => {
    assert.strictEqual(ApiKey.PRODUCE, 0);
    assert.strictEqual(ApiKey.FETCH, 1);
    assert.strictEqual(ApiKey.METADATA, 3);
    assert.strictEqual(ApiKey.API_VERSIONS, 18);
  });

  await t.test('isApiKeySupported - true for valid keys', () => {
    assert.strictEqual(isApiKeySupported(0), true);
    assert.strictEqual(isApiKeySupported(1), true);
    assert.strictEqual(isApiKeySupported(18), true);
  });

  await t.test('isApiKeySupported - false for invalid keys', () => {
    assert.strictEqual(isApiKeySupported(99), false);
    assert.strictEqual(isApiKeySupported(-1), false);
  });

  await t.test('getApiName returns correct names', () => {
    assert.strictEqual(getApiName(ApiKey.API_VERSIONS), 'ApiVersions');
    assert.strictEqual(getApiName(ApiKey.PRODUCE), 'Produce');
    assert.strictEqual(getApiName(ApiKey.METADATA), 'Metadata');
  });

  await t.test('getApiVersionRange - API_VERSIONS', () => {
    const range = getApiVersionRange(ApiKey.API_VERSIONS);
    assert(range);
    assert.strictEqual(range.minVersion, 0);
    assert.strictEqual(range.maxVersion, 1);
  });

  await t.test('isApiVersionSupported - correct ranges', () => {
    assert.strictEqual(isApiVersionSupported(ApiKey.API_VERSIONS, 0), true);
    assert.strictEqual(isApiVersionSupported(ApiKey.API_VERSIONS, 1), true);
    assert.strictEqual(isApiVersionSupported(ApiKey.API_VERSIONS, 2), false);
  });

  await t.test('SUPPORTED_APIS is complete', () => {
    // Should have all 21 API keys
    assert.strictEqual(Object.keys(SUPPORTED_APIS).length, 21);
  });
});
