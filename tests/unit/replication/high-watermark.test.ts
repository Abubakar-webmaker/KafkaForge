/**
 * High Watermark Manager tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HighWatermarkManager } from '../../../src/replication/high-watermark.js';
import { OffsetValidationError } from '../../../src/replication/replication-errors.js';
import type { Replica, ISRMetadata } from '../../../src/replication/types.js';

function createMockReplica(replicaId: number, logEndOffset: number): Replica {
  return {
    replicaId,
    role: replicaId === 1 ? 'LEADER' : 'FOLLOWER',
    state: 'IN_SYNC',
    startOffset: 0,
    logEndOffset,
    failureCount: 0,
    recoveryAttempts: 0,
  };
}

function createISRMetadata(replicas: Set<number>): ISRMetadata {
  return {
    replicas,
    epoch: 1,
    changedAt: Date.now(),
  };
}

test('HighWatermarkManager - Initialize with starting offset', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  assert.equal(manager.getHighWatermark(), 0);
  assert.equal(manager.getLogEndOffset(), 0);
  assert.equal(manager.getCommittedOffset(), 0);
});

test('HighWatermarkManager - Initialize with non-zero starting offset', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(1000);

  assert.equal(manager.getHighWatermark(), 1000);
  assert.equal(manager.getLogEndOffset(), 1000);
  assert.equal(manager.getCommittedOffset(), 1000);
});

test('HighWatermarkManager - Update LEO', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  manager.updateLEO(100);
  assert.equal(manager.getLogEndOffset(), 100);

  manager.updateLEO(200);
  assert.equal(manager.getLogEndOffset(), 200);
});

test('HighWatermarkManager - Throw error when LEO decreases', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(100);

  assert.throws(
    () => manager.updateLEO(50),
    OffsetValidationError
  );
});

test('HighWatermarkManager - Advance high watermark when replicas catch up', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);
  manager.updateLEO(100);

  const replicas = [
    createMockReplica(1, 100), // Leader
    createMockReplica(2, 100), // Follower caught up
    createMockReplica(3, 50),  // Follower lagging
  ];

  const isr = createISRMetadata(new Set([1, 2])); // Only leader and replica 2 in ISR

  const advanced = manager.advanceHighWatermark(replicas, isr);

  assert.equal(advanced, true);
  assert.equal(manager.getHighWatermark(), 100);
});

test('HighWatermarkManager - Calculate HW as minimum of ISR offsets', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);
  manager.updateLEO(100);

  const replicas = [
    createMockReplica(1, 100), // Leader
    createMockReplica(2, 80),  // Follower lagging
    createMockReplica(3, 100), // Follower caught up
  ];

  const isr = createISRMetadata(new Set([1, 2, 3]));

  manager.advanceHighWatermark(replicas, isr);

  // HW should be minimum of ISR (80 from replica 2)
  assert.equal(manager.getHighWatermark(), 80);
});

test('HighWatermarkManager - HW cannot exceed LEO', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);
  manager.updateLEO(50);

  const replicas = [
    createMockReplica(1, 100), // Leader shows 100 but LEO is 50
    createMockReplica(2, 100),
  ];

  const isr = createISRMetadata(new Set([1, 2]));

  manager.advanceHighWatermark(replicas, isr);

  // HW should not exceed LEO
  assert.equal(manager.getHighWatermark(), 50);
});

test('HighWatermarkManager - Return false when HW does not advance', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(100);
  manager.updateLEO(100);

  const replicas = [
    createMockReplica(1, 100),
    createMockReplica(2, 100),
  ];

  const isr = createISRMetadata(new Set([1, 2]));

  const advanced = manager.advanceHighWatermark(replicas, isr);

  assert.equal(advanced, false); // Already at 100
});

test('HighWatermarkManager - Return false when ISR is empty', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);
  manager.updateLEO(100);

  const replicas = [
    createMockReplica(1, 100),
    createMockReplica(2, 100),
  ];

  const isr = createISRMetadata(new Set()); // Empty ISR

  const advanced = manager.advanceHighWatermark(replicas, isr);

  assert.equal(advanced, false);
  assert.equal(manager.getHighWatermark(), 0);
});

test('HighWatermarkManager - Get high watermark', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(50);

  assert.equal(manager.getHighWatermark(), 50);
});

test('HighWatermarkManager - Get log end offset', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(10);
  manager.updateLEO(200);

  assert.equal(manager.getLogEndOffset(), 200);
});

test('HighWatermarkManager - Get committed offset equals HW', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(50);
  manager.updateLEO(100);

  const replicas = [createMockReplica(1, 100), createMockReplica(2, 100)];
  const isr = createISRMetadata(new Set([1, 2]));

  manager.advanceHighWatermark(replicas, isr);

  assert.equal(manager.getCommittedOffset(), manager.getHighWatermark());
});

test('HighWatermarkManager - Get state snapshot', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(50);
  manager.updateLEO(100);

  const state = manager.getState();

  assert.equal(state.hw, 50);
  assert.equal(state.leo, 100);
  assert.equal(state.committedOffset, 50);
  assert.ok(state.hwAdvancedAt > 0);
});

test('HighWatermarkManager - Validate consumer offset within committed range', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  const isValid = manager.validateConsumerOffset(50);
  assert.equal(isValid, true);
});

test('HighWatermarkManager - Reject consumer offset beyond committed', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(50);

  const isValid = manager.validateConsumerOffset(100);
  assert.equal(isValid, false);
});

test('HighWatermarkManager - Throw error on negative offset', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  assert.throws(
    () => manager.validateConsumerOffset(-1),
    OffsetValidationError
  );
});

test('HighWatermarkManager - Get time since last advance', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  const timeSince = manager.getTimeSinceLastAdvance();
  assert.ok(timeSince >= 0);
});

test('HighWatermarkManager - Get advancement history', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);
  manager.updateLEO(100);

  const replicas = [
    createMockReplica(1, 100),
    createMockReplica(2, 100),
  ];
  const isr = createISRMetadata(new Set([1, 2]));

  manager.advanceHighWatermark(replicas, isr);
  manager.updateLEO(200);
  manager.advanceHighWatermark(replicas, isr);

  const history = manager.getAdvancementHistory();
  assert.equal(history.length, 2);
});

test('HighWatermarkManager - Calculate replication lag', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);
  manager.updateLEO(100);

  const replicas = [
    createMockReplica(1, 100),
    createMockReplica(2, 50), // Lagging
  ];
  const isr = createISRMetadata(new Set([1])); // Only leader in ISR

  manager.advanceHighWatermark(replicas, isr);

  const lag = manager.getReplicationLag();
  assert.equal(lag, 0); // HW = LEO = 100
});

test('HighWatermarkManager - Replication lag is positive when HW < LEO', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);
  manager.updateLEO(100);

  const replicas = [
    createMockReplica(1, 100),
    createMockReplica(2, 50),
  ];
  const isr = createISRMetadata(new Set([1, 2]));

  manager.advanceHighWatermark(replicas, isr);

  const lag = manager.getReplicationLag();
  assert.equal(lag, 50); // LEO (100) - HW (50)
});

test('HighWatermarkManager - Get metrics', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(10);
  manager.updateLEO(100);

  const replicas = [
    createMockReplica(1, 100),
    createMockReplica(2, 80),
  ];
  const isr = createISRMetadata(new Set([1, 2]));

  manager.advanceHighWatermark(replicas, isr);

  const metrics = manager.getMetrics();
  assert.equal(metrics.highWatermark, 80);
  assert.equal(metrics.logEndOffset, 100);
  assert.equal(metrics.committedOffset, 80);
  assert.equal(metrics.replicationLag, 20);
});

test('HighWatermarkManager - Reset clears state', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(50);
  manager.updateLEO(100);

  manager.reset();

  assert.equal(manager.getHighWatermark(), 0);
  assert.equal(manager.getLogEndOffset(), 0);
  assert.equal(manager.getCommittedOffset(), 0);
  assert.equal(manager.getAdvancementHistory().length, 0);
});

test('HighWatermarkManager - Force set offsets', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  manager.forceSetOffsets(50, 100);

  assert.equal(manager.getHighWatermark(), 50);
  assert.equal(manager.getLogEndOffset(), 100);
  assert.equal(manager.getCommittedOffset(), 50);
});

test('HighWatermarkManager - Throw error when forcing HW > LEO', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  assert.throws(
    () => manager.forceSetOffsets(100, 50),
    OffsetValidationError
  );
});

test('HighWatermarkManager - Multiple HW advancements tracked', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  // First advancement
  manager.updateLEO(50);
  let replicas = [createMockReplica(1, 50), createMockReplica(2, 50)];
  let isr = createISRMetadata(new Set([1, 2]));
  manager.advanceHighWatermark(replicas, isr);

  assert.equal(manager.getHighWatermark(), 50);

  // Second advancement
  manager.updateLEO(100);
  replicas = [createMockReplica(1, 100), createMockReplica(2, 100)];
  manager.advanceHighWatermark(replicas, isr);

  assert.equal(manager.getHighWatermark(), 100);

  const history = manager.getAdvancementHistory();
  assert.equal(history.length, 2);
  assert.equal(history[0]?.offset, 50);
  assert.equal(history[1]?.offset, 100);
});
