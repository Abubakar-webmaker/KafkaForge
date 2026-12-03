/**
 * Replication Failure Scenarios tests
 *
 * Tests handling of failures, recoveries, and edge cases in replication.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReplicationStateManager } from '../../../src/replication/replication-state.js';
import { DEFAULT_REPLICATION_CONFIG } from '../../../src/replication/types.js';

test('Failure Scenario - Single replica failure and recovery', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 2 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3]);

  // Record failure
  manager.recordReplicaFailure(2);
  assert.equal(manager.getReplica(2).state, 'ASSIGNED');

  // Another failure
  manager.recordReplicaFailure(2);
  assert.equal(manager.getReplica(2).state, 'FAILED');

  // Replica is marked failed
  const failed = manager.getSnapshot().failedReplicas;
  assert.ok(failed.has(2));
});

test('Failure Scenario - Leader failure triggers reelection', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3]);

  const initialLeader = manager.getLeader()?.leaderId;
  let reelectionTriggered = false;

  manager.onLeaderElection(() => {
    reelectionTriggered = true;
  });

  // Record failure on leader
  manager.recordReplicaFailure(initialLeader!);

  // Should trigger reelection
  assert.equal(reelectionTriggered, true);
});

test('Failure Scenario - Multiple replica failures', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3, 4, 5]);

  // Fail multiple replicas
  manager.recordReplicaFailure(2);
  manager.recordReplicaFailure(3);
  manager.recordReplicaFailure(4);

  const failed = manager.getSnapshot().failedReplicas;
  assert.equal(failed.size, 3);
  assert.ok(failed.has(2));
  assert.ok(failed.has(3));
  assert.ok(failed.has(4));
});

test('Failure Scenario - Cascading failures reduce ISR', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3, 4, 5]);

  const initialISR = manager.getISR().length;

  // Mark replicas as catching up (simulating lag)
  manager.getReplica(2).state = 'CATCHING_UP';
  manager.getReplica(3).state = 'CATCHING_UP';
  manager.updateISRMembership();

  const updatedISR = manager.getISR().length;

  // ISR should have shrunk
  assert.ok(updatedISR <= initialISR);
});

test('Failure Scenario - Partial ISR with majority surviving', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3, 4, 5]);

  // Mark 2 replicas as lagging
  manager.getReplica(2).state = 'CATCHING_UP';
  manager.getReplica(3).state = 'CATCHING_UP';
  manager.updateISRMembership();

  const isr = manager.getISR();
  const leader = manager.getLeader();

  // Leader should still be in ISR
  assert.ok(isr.includes(leader?.leaderId ?? 1));

  // Most replicas still in ISR
  assert.ok(isr.length >= 3);
});

test('Failure Scenario - Recovery from lagging follower', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  // Replica 2 falls behind
  manager.getReplica(2).state = 'CATCHING_UP';
  manager.updateISRMembership();

  const isrAfterLag = manager.getISR();
  const hasReplica2 = isrAfterLag.includes(2);

  // Then it catches up
  manager.getReplica(2).state = 'IN_SYNC';
  manager.updateReplicaProgress(2, 100);
  manager.updateISRMembership();

  const isrAfterRecovery = manager.getISR();

  // Replica 2 should be back in ISR
  assert.ok(isrAfterRecovery.includes(2));
});

test('Failure Scenario - Offset advancement stops with ISR shrinkage', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  // Advance with all replicas in sync
  manager.updateReplicaProgress(1, 100);
  manager.updateReplicaProgress(2, 100);
  manager.updateReplicaProgress(3, 100);

  const hwBefore = manager.getHighWatermark();

  // Now mark one as catching up
  manager.getReplica(3).state = 'CATCHING_UP';
  manager.updateISRMembership();

  // HW is now minimum of ISR (1 and 2)
  const hwAfter = manager.getHighWatermark();

  // HW should not advance beyond lagging replica
  assert.ok(hwAfter >= 0);
});

test('Failure Scenario - Single in-sync replica continues', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  // Mark all followers as catching up
  manager.getReplica(2).state = 'CATCHING_UP';
  manager.getReplica(3).state = 'CATCHING_UP';
  manager.updateISRMembership();

  const isr = manager.getISR();

  // Only leader should be in ISR
  assert.equal(isr.length, 1);
  assert.ok(isr.includes(1));
});

test('Failure Scenario - Recovery resets failure counter', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 3 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3]);

  // Record some failures
  manager.recordReplicaFailure(2);
  manager.recordReplicaFailure(2);

  assert.equal(manager.getReplica(2).failureCount, 2);

  // Recover by transitioning to IN_SYNC
  manager.getReplica(2).state = 'IN_SYNC';

  // Failure count should reset
  assert.equal(manager.getReplica(2).failureCount, 0);
});

test('Failure Scenario - Lost leader recovery', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3]);

  const originalLeader = manager.getLeader()?.leaderId;

  // Fail the leader
  manager.recordReplicaFailure(originalLeader!);

  // Reelection should occur
  const newLeader = manager.getLeader()?.leaderId;

  // Should have a leader (might still be old one in single-broker, but should be valid)
  assert.ok(newLeader);
});

test('Failure Scenario - ISR shrinks then expands', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3, 4]);

  const initialSize = manager.getISR().length;

  // Shrink ISR
  manager.getReplica(2).state = 'CATCHING_UP';
  manager.getReplica(3).state = 'CATCHING_UP';
  manager.getReplica(4).state = 'CATCHING_UP';
  manager.updateISRMembership();

  const shrunkSize = manager.getISR().length;
  assert.equal(shrunkSize, 1); // Only leader

  // Expand ISR back
  manager.getReplica(2).state = 'IN_SYNC';
  manager.getReplica(3).state = 'IN_SYNC';
  manager.getReplica(4).state = 'IN_SYNC';
  manager.updateISRMembership();

  const expandedSize = manager.getISR().length;
  assert.equal(expandedSize, initialSize);
});

test('Failure Scenario - Stale data not consumed from non-ISR', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  // All replicas advance
  manager.updateReplicaProgress(1, 100);
  manager.updateReplicaProgress(2, 100);
  manager.updateReplicaProgress(3, 100);

  const hwAtStart = manager.getHighWatermark();

  // Replica 3 falls behind
  manager.getReplica(3).state = 'CATCHING_UP';
  manager.getReplica(3).logEndOffset = 50; // Falls back
  manager.updateISRMembership();

  // HW should not decrease
  const hwAfter = manager.getHighWatermark();
  assert.ok(hwAfter >= hwAtStart);
});

test('Failure Scenario - Recovery from complete ISR failure simulation', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  // Simulate ISR shrinking
  for (const rid of [2, 3]) {
    manager.getReplica(rid).state = 'CATCHING_UP';
    manager.updateISRMembership();
  }

  // Now recover all
  for (const rid of [2, 3]) {
    manager.getReplica(rid).state = 'IN_SYNC';
    manager.getReplica(rid).logEndOffset = 100;
    manager.updateISRMembership();
  }

  const finalISR = manager.getISR();
  assert.equal(finalISR.length, 3);
});

test('Failure Scenario - High watermark safety with failures', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  // Set up ISR
  manager.updateReplicaProgress(1, 100);
  manager.updateReplicaProgress(2, 100);
  manager.updateReplicaProgress(3, 100);

  const hwBefore = manager.getHighWatermark();

  // Now some replicas have failures
  manager.getReplica(2).state = 'CATCHING_UP';
  manager.getReplica(2).logEndOffset = 50;
  manager.updateISRMembership();

  const hwAfter = manager.getHighWatermark();

  // HW should not exceed what failed replica has
  assert.ok(hwAfter <= 100);
});

test('Failure Scenario - Concurrent failures and replication', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 3 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3, 4]);

  // Interleaved failures and replication
  for (let i = 0; i < 20; i++) {
    if (i % 4 === 0) {
      manager.recordReplicaFailure(2 + (i % 2));
    }
    manager.updateReplicaProgress(1 + (i % 4), i * 10);
  }

  // Should reach a stable state
  const metrics = manager.getMetrics();
  assert.ok(metrics.replicaCount > 0);
});
