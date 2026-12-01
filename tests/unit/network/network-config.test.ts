/**
 * Network Configuration Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateNetworkConfig,
  getDefaultNetworkConfig,
} from '../../../src/network/network-config.js';

test('Network Config - Defaults', async (t) => {
  await t.test('getDefaultNetworkConfig returns valid config', () => {
    const config = getDefaultNetworkConfig();

    assert.strictEqual(typeof config.host, 'string');
    assert.strictEqual(typeof config.port, 'number');
    assert.strictEqual(typeof config.maxConnections, 'number');
    assert.strictEqual(typeof config.socketTimeoutMs, 'number');
  });

  await t.test('defaults have reasonable values', () => {
    const config = getDefaultNetworkConfig();

    assert(config.host.length > 0);
    assert(config.port >= 0 && config.port <= 65535);
    assert(config.maxConnections > 0 && config.maxConnections <= 1000000);
    assert(config.socketTimeoutMs > 0);
  });
});

test('Network Config - Validation', async (t) => {
  await t.test('validates correct config', () => {
    const config = {
      host: '0.0.0.0',
      port: 9092,
      maxConnections: 1000,
      socketTimeoutMs: 30000,
      allowHalfOpen: false,
    };

    // Should not throw
    const validated = validateNetworkConfig(config);
    assert.deepStrictEqual(validated, config);
  });

  await t.test('validates minimal config', () => {
    const config = {
      host: 'localhost',
      port: 0,
      maxConnections: 1,
      socketTimeoutMs: 1000,
      allowHalfOpen: true,
    };

    const validated = validateNetworkConfig(config);
    assert.deepStrictEqual(validated, config);
  });

  await t.test('rejects invalid host', () => {
    const config = {
      host: '',
      port: 9092,
      maxConnections: 1000,
      socketTimeoutMs: 30000,
    };

    assert.throws(() => validateNetworkConfig(config));
  });

  await t.test('rejects invalid port', () => {
    const config = {
      host: 'localhost',
      port: 65536, // Out of range
      maxConnections: 1000,
      socketTimeoutMs: 30000,
    };

    assert.throws(() => validateNetworkConfig(config));
  });

  await t.test('rejects invalid maxConnections', () => {
    const config = {
      host: 'localhost',
      port: 9092,
      maxConnections: 0, // Must be > 0
      socketTimeoutMs: 30000,
    };

    assert.throws(() => validateNetworkConfig(config));
  });

  await t.test('rejects invalid socketTimeoutMs', () => {
    const config = {
      host: 'localhost',
      port: 9092,
      maxConnections: 1000,
      socketTimeoutMs: -1, // Must be >= 0
    };

    assert.throws(() => validateNetworkConfig(config));
  });
});
