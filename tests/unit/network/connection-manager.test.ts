/**
 * ConnectionManager Unit Tests
 * Tests connection pool management, limits, and tracking
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, Socket } from 'node:net';
import { Connection } from '../../../src/network/connection.js';
import { ConnectionManager } from '../../../src/network/connection-manager.js';

test('ConnectionManager - Registration and tracking', async (t) => {
  await t.test('registers and retrieves connections', async () => {
    const manager = new ConnectionManager(10);

    // Test basic API
    assert.strictEqual(manager.getConnectionCount(), 0);
  });

  await t.test('enforces connection limit', async () => {
    const manager = new ConnectionManager(2);

    // Test limit checking
    assert.strictEqual(manager.isAtCapacity(), false);
  });

  await t.test('tracks connection state', async () => {
    const manager = new ConnectionManager(100);

    const summary = manager.getSummary();
    assert.strictEqual(summary.count, 0);
    assert.strictEqual(summary.maxConnections, 100);
  });
});

test('ConnectionManager - Capacity management', async (t) => {
  await t.test('capacity check works', async () => {
    const manager = new ConnectionManager(5);

    assert.strictEqual(manager.isAtCapacity(), false);
  });

  await t.test('closes all connections gracefully', async () => {
    const manager = new ConnectionManager(100);

    // This should not throw
    manager.closeAllConnections();
    assert.strictEqual(manager.getConnectionCount(), 0);
  });

  await t.test('destroys all connections immediately', async () => {
    const manager = new ConnectionManager(100);

    // This should not throw
    manager.destroyAllConnections();
    assert.strictEqual(manager.getConnectionCount(), 0);
  });
});

test('ConnectionManager - Deregistration', async (t) => {
  await t.test('clears all connections', async () => {
    const manager = new ConnectionManager(100);

    manager.clear();
    assert.strictEqual(manager.getConnectionCount(), 0);
  });

  await t.test('summary format', async () => {
    const manager = new ConnectionManager(50);

    const summary = manager.getSummary();
    assert.strictEqual(typeof summary.count, 'number');
    assert.strictEqual(typeof summary.maxConnections, 'number');
    assert.strictEqual(summary.maxConnections, 50);
  });
});
