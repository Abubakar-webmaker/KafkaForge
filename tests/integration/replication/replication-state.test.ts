/**
 * Replication State Manager Integration Tests
 *
 * Tests:
 * - Full replication lifecycle
 * - Leader election and failover
 * - ISR membership coordination
 * - High watermark advancement
 * - Callback integration
 * - Concurrent operations
 * - Failure and recovery scenarios
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ReplicationStateManager,
  DEFAULT_REPLICATION_CONFIG,
} from '../../dist/replication/index.js';

test('ReplicationStateManager - Initialization', async (t) => {
  await t.test('initializes with replica assignment', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    const leader = state.getLeader();
    assert(leader !== null);
    assert.strictEqual(leader.leaderId, 0);
    assert.strictEqual(leader.epoch, 0);
  });

  await t.test('initializes all replicas', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    const replicas = state.getAllReplicas();
    assert.strictEqual(replicas.length, 3);
  });

  await t.test('initializes ISR with all replicas', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    const isr = state.getISR();
    assert.deepStrictEqual(isr, [0, 1, 2]);
  });

  await t.test('initializes high watermark at 0', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    assert.strictEqual(state.getHighWatermark(), 0);
  });
});

test('ReplicationStateManager - Replica Progress', async (t) => {
  await t.test('updates replica progress and advances HW', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    // Update all replicas to same offset
    state.updateReplicaProgress(0, 100);
    state.updateReplicaProgress(1, 100);
    state.updateReplicaProgress(2, 100);

    assert.strictEqual(state.getHighWatermark(), 100);
  });

  await t.test('calculates HW as minimum replica offset', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    state.updateReplicaProgress(0, 100);
    state.updateReplicaProgress(1, 50); // Minimum
    state.updateReplicaProgress(2, 80);

    assert.strictEqual(state.getHighWatermark(), 50);
  });
});

test('ReplicationStateManager - Leader Election', async (t) => {
  await t.test('performs initial leader election on startup', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    const leader = state.getLeader();
    assert(leader !== null);
    assert.strictEqual(leader.epoch, 0);
    assert.strictEqual(leader.term, 1);
  });

  await t.test('triggers reelection on leader failure', (t) => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    const originalLeader = state.getLeader();
    assert.strictEqual(originalLeader?.leaderId, 0);

    state.reelect('RECOVERY');

    const newLeader = state.getLeader();
    assert(newLeader !== null);
    assert.strictEqual(newLeader.epoch, originalLeader!.epoch + 1);
  });
});

test('ReplicationStateManager - ISR Management', async (t) => {
  await t.test('maintains ISR with all in-sync replicas', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    state.updateISRMembership();

    const isr = state.getISR();
    assert.strictEqual(isr.length, 3);
  });
});

test('ReplicationStateManager - Failure Handling', async (t) => {
  await t.test('records replica failure', () => {
    const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, config);
    state.initialize([0, 1, 2]);

    const failed = state.recordReplicaFailure(1);
    assert.strictEqual(failed, true);

    const replica = state.getReplica(1);
    assert.strictEqual(replica.state, 'FAILED');
  });

  await t.test('triggers reelection on leader failure', () => {
    const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, config);
    state.initialize([0, 1, 2]);

    const originalLeader = state.getLeader();

    // Record failure on leader
    state.recordReplicaFailure(0);

    const newLeader = state.getLeader();
    assert(newLeader !== null);
    assert.notStrictEqual(newLeader.leaderId, originalLeader?.leaderId);
  });
});

test('ReplicationStateManager - Snapshots and Metrics', async (t) => {
  await t.test('provides replication state snapshot', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    const snapshot = state.getSnapshot();

    assert.strictEqual(snapshot.partitionId, 0);
    assert.strictEqual(snapshot.topicId, 'topic-1');
    assert.strictEqual(snapshot.replicaCount, 3);
    assert.strictEqual(snapshot.isr.replicas.size, 3);
  });

  await t.test('provides replication metrics', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    state.updateReplicaProgress(0, 100);
    state.updateReplicaProgress(1, 100);
    state.updateReplicaProgress(2, 100);

    const metrics = state.getMetrics();

    assert.strictEqual(metrics.replicaCount, 3);
    assert.strictEqual(metrics.isrSize, 3);
    assert.strictEqual(metrics.highWatermark, 100);
  });
});

test('ReplicationStateManager - Callbacks', async (t) => {
  await t.test('fires leader change callback', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    let eventFired = false;
    let event;

    state.onLeaderElection((e) => {
      eventFired = true;
      event = e;
    });

    state.reelect('RECOVERY');

    assert.strictEqual(eventFired, true);
    assert(event !== undefined);
    assert.strictEqual(event!.reason, 'RECOVERY');
  });

  await t.test('fires high watermark advance callback', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    let hwAdvanced = false;
    let newHW = -1;

    state.onHWAdvance((hw) => {
      hwAdvanced = true;
      newHW = hw;
    });

    state.updateReplicaProgress(0, 100);
    state.updateReplicaProgress(1, 100);
    state.updateReplicaProgress(2, 100);

    assert.strictEqual(hwAdvanced, true);
    assert.strictEqual(newHW, 100);
  });

  await t.test('fires replica failure callback', () => {
    const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, config);
    state.initialize([0, 1, 2]);

    let failureRecorded = false;
    let failedReplicaId = -1;

    state.onReplicaFailed((id) => {
      failureRecorded = true;
      failedReplicaId = id;
    });

    state.recordReplicaFailure(1);

    assert.strictEqual(failureRecorded, true);
    assert.strictEqual(failedReplicaId, 1);
  });
});

test('ReplicationStateManager - Complex Scenarios', async (t) => {
  await t.test('handles multi-step replication', () => {
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    // Step 1: Some replicas catch up
    state.updateReplicaProgress(0, 50);
    state.updateReplicaProgress(1, 50);
    assert.strictEqual(state.getHighWatermark(), 0); // Replica 2 still at 0

    // Step 2: All replicas catch up
    state.updateReplicaProgress(2, 50);
    assert.strictEqual(state.getHighWatermark(), 50);

    // Step 3: Leader advances
    state.updateReplicaProgress(0, 100);
    state.updateReplicaProgress(1, 100);
    state.updateReplicaProgress(2, 100);
    assert.strictEqual(state.getHighWatermark(), 100);
  });

  await t.test('handles leader failure and recovery', () => {
    const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
    const state = new ReplicationStateManager('topic-1', 'test-topic', 0, config);
    state.initialize([0, 1, 2]);

    const originalLeader = state.getLeader()!.leaderId;

    // Leader fails
    state.recordReplicaFailure(originalLeader);

    const newLeader = state.getLeader()!.leaderId;
    assert.notStrictEqual(newLeader, originalLeader);

    // New leader operates normally
    state.updateReplicaProgress(newLeader, 100);
    // Other replicas catch up
    for (const id of [0, 1, 2]) {
      if (id !== newLeader) {
        state.updateReplicaProgress(id, 100);
      }
    }

    assert(state.getHighWatermark() > 0);
  });
});

test('ReplicationStateManager - Partition Info', async (t) => {
  await t.test('provides partition information', () => {
    const state = new ReplicationStateManager('topic-123', 'my-topic', 5, DEFAULT_REPLICATION_CONFIG);
    state.initialize([0, 1, 2]);

    const info = state.getPartitionInfo();
    assert.strictEqual(info.topicId, 'topic-123');
    assert.strictEqual(info.topicName, 'my-topic');
    assert.strictEqual(info.partitionId, 5);
    assert(info.uptime >= 0);
  });
});
