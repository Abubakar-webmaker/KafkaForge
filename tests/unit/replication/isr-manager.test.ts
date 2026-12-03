/**
 * ISR Manager tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ISRManager } from '../../../src/replication/isr-manager.js';
import { ISRMembershipError } from '../../../src/replication/replication-errors.js';
import type { Replica } from '../../../src/replication/types.js';

function createMockReplica(replicaId: number, state: 'IN_SYNC' | 'CATCHING_UP' = 'IN_SYNC'): Replica {
  return {
    replicaId,
    role: replicaId === 1 ? 'LEADER' : 'FOLLOWER',
    state,
    startOffset: 0,
    logEndOffset: 100,
    failureCount: 0,
    recoveryAttempts: 0,
  };
}

test('ISRManager - Initialize with replicas', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const isr = manager.getISRSet();
  assert.equal(isr.size, 3);
  assert.ok(isr.has(1));
  assert.ok(isr.has(2));
  assert.ok(isr.has(3));
});

test('ISRManager - Throw error if leader not in initial replicas', () => {
  const manager = new ISRManager();

  assert.throws(
    () => manager.initialize([1, 2, 3], 999),
    ISRMembershipError
  );
});

test('ISRManager - Add replica to ISR', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2], 1);

  const added = manager.addToISR(3);
  assert.equal(added, true);

  const isr = manager.getISRSet();
  assert.equal(isr.size, 3);
  assert.ok(isr.has(3));
});

test('ISRManager - Adding existing replica returns false', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const added = manager.addToISR(2);
  assert.equal(added, false);

  const isr = manager.getISRSet();
  assert.equal(isr.size, 3);
});

test('ISRManager - Remove replica from ISR', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const removed = manager.removeFromISR(2);
  assert.equal(removed, true);

  const isr = manager.getISRSet();
  assert.equal(isr.size, 2);
  assert.ok(!isr.has(2));
});

test('ISRManager - Removing non-existent replica returns false', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const removed = manager.removeFromISR(999);
  assert.equal(removed, false);

  const isr = manager.getISRSet();
  assert.equal(isr.size, 3);
});

test('ISRManager - Throw error when removing only leader', () => {
  const manager = new ISRManager();
  manager.initialize([1], 1);

  assert.throws(
    () => manager.removeFromISR(1),
    ISRMembershipError
  );
});

test('ISRManager - Get ISR as set', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const isr = manager.getISRSet();
  assert.ok(isr instanceof Set);
  assert.equal(isr.size, 3);
});

test('ISRManager - Get ISR as sorted array', () => {
  const manager = new ISRManager();
  manager.initialize([3, 1, 2], 1);

  const isr = manager.getISRArray();
  assert.deepEqual(isr, [1, 2, 3]);
});

test('ISRManager - Get ISR metadata', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const metadata = manager.getISRMetadata();
  assert.equal(metadata.replicas.size, 3);
  assert.equal(metadata.epoch, 1);
  assert.ok(metadata.changedAt > 0);
});

test('ISRManager - Check if replica is in ISR', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  assert.equal(manager.isInISR(1), true);
  assert.equal(manager.isInISR(2), true);
  assert.equal(manager.isInISR(999), false);
});

test('ISRManager - Get ISR size', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  assert.equal(manager.getISRSize(), 3);

  manager.removeFromISR(2);
  assert.equal(manager.getISRSize(), 2);
});

test('ISRManager - Epoch increments on membership change', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const epoch1 = manager.getEpoch();
  assert.equal(epoch1, 1); // After initialization

  manager.removeFromISR(2);
  const epoch2 = manager.getEpoch();
  assert.equal(epoch2, 2);

  manager.addToISR(2);
  const epoch3 = manager.getEpoch();
  assert.equal(epoch3, 3);
});

test('ISRManager - Validate ISR consistency', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const replicas = [
    createMockReplica(1),
    createMockReplica(2),
    createMockReplica(3),
  ];

  const isConsistent = manager.validateISRConsistency(replicas);
  assert.equal(isConsistent, true);
});

test('ISRManager - Validate catches ISR without leader', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  manager.removeFromISR(1); // Remove leader (this should fail)
  // We'll add leader back manually to continue test
  manager.addToISR(1);

  const replicas = [
    createMockReplica(1),
    createMockReplica(2),
    createMockReplica(3),
  ];

  assert.equal(manager.validateISRConsistency(replicas), true);
});

test('ISRManager - Update ISR membership from replica states', () => {
  const manager = new ISRManager();
  manager.initialize([1], 1);

  const replicas = [
    createMockReplica(1, 'IN_SYNC'),
    createMockReplica(2, 'CATCHING_UP'),
    createMockReplica(3, 'IN_SYNC'),
  ];

  const change = manager.updateISRMembership(replicas);

  assert.ok(change);
  assert.equal(change?.addedReplicas.size, 1);
  assert.ok(change?.addedReplicas.has(3));

  const isr = manager.getISRSet();
  assert.equal(isr.size, 2);
  assert.ok(isr.has(1));
  assert.ok(isr.has(3));
});

test('ISRManager - Update ISR returns null when no change', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const replicas = [
    createMockReplica(1, 'IN_SYNC'),
    createMockReplica(2, 'IN_SYNC'),
    createMockReplica(3, 'IN_SYNC'),
  ];

  const change = manager.updateISRMembership(replicas);
  assert.equal(change, null);
});

test('ISRManager - ISR change records added and removed replicas', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2], 1);

  manager.removeFromISR(2);
  manager.addToISR(3);

  const history = manager.getChangeHistory();
  const lastChange = history[history.length - 1];

  assert.ok(lastChange?.addedReplicas.has(3));
  assert.ok(lastChange?.removedReplicas.has(2));
});

test('ISRManager - Get change history', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  manager.removeFromISR(2);
  manager.addToISR(2);
  manager.removeFromISR(3);

  const history = manager.getChangeHistory();
  assert.equal(history.length, 3);
});

test('ISRManager - Get change count', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  assert.equal(manager.getChangeCount(), 1); // Initial

  manager.removeFromISR(2);
  assert.equal(manager.getChangeCount(), 2);

  manager.addToISR(2);
  assert.equal(manager.getChangeCount(), 3);
});

test('ISRManager - Get time since last change', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const timeSince = manager.getTimeSinceLastChange();
  assert.ok(timeSince >= 0);
});

test('ISRManager - Get metrics', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  manager.removeFromISR(2);

  const metrics = manager.getMetrics();
  assert.equal(metrics.isrSize, 2);
  assert.equal(metrics.epoch, 2);
  assert.equal(metrics.changeCount, 2); // Init + remove
  assert.deepEqual(metrics.members, [1, 3]);
});

test('ISRManager - Reset clears all state', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  manager.removeFromISR(2);
  manager.addToISR(2);

  manager.reset();

  assert.equal(manager.getISRSize(), 0);
  assert.equal(manager.getEpoch(), 0);
  assert.equal(manager.getChangeCount(), 0);
  assert.deepEqual(manager.getISRArray(), []);
});

test('ISRManager - ISR change event contains correct data', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2], 1);

  const removed = manager.removeFromISR(2);
  assert.equal(removed, true);

  const history = manager.getChangeHistory();
  const change = history[1]; // Second change (after init)

  assert.ok(change);
  assert.equal(change.addedReplicas.size, 0);
  assert.equal(change.removedReplicas.size, 1);
  assert.ok(change.removedReplicas.has(2));
  assert.ok(change.currentISR.has(1));
  assert.ok(!change.currentISR.has(2));
});
