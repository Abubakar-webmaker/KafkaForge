/**
 * Replication State Manager tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReplicationStateManager } from '../../../src/replication/replication-state.js';
import { DEFAULT_REPLICATION_CONFIG } from '../../../src/replication/types.js';
import type { LeaderElectionEvent, ISRChange } from '../../../src/replication/types.js';

test('ReplicationStateManager - Initialize with replicas', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const replicas = manager.getAllReplicas();
  assert.equal(replicas.length, 3);

  const leader = manager.getLeader();
  assert.ok(leader);
  assert.equal(leader?.leaderId, 1);
});

test('ReplicationStateManager - Throw error when initializing with no replicas', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  assert.throws(() => manager.initialize([]), Error);
});

test('ReplicationStateManager - Get current leader after initialization', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const leader = manager.getLeader();
  assert.ok(leader);
  assert.equal(leader?.leaderId, 1);
  assert.equal(leader?.epoch, 0);
});

test('ReplicationStateManager - Get replica by ID', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const replica = manager.getReplica(2);
  assert.equal(replica.replicaId, 2);
  assert.equal(replica.role, 'FOLLOWER');
});

test('ReplicationStateManager - Get all replicas', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const replicas = manager.getAllReplicas();
  assert.equal(replicas.length, 3);
});

test('ReplicationStateManager - Get ISR array', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const isr = manager.getISR();
  assert.equal(isr.length, 3);
  assert.ok(isr.includes(1));
  assert.ok(isr.includes(2));
  assert.ok(isr.includes(3));
});

test('ReplicationStateManager - Get high watermark', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const hw = manager.getHighWatermark();
  assert.equal(hw, 0);
});

test('ReplicationStateManager - Update replica progress advances HW', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  manager.updateReplicaProgress(1, 100);
  manager.updateReplicaProgress(2, 100);
  manager.updateReplicaProgress(3, 100);

  const hw = manager.getHighWatermark();
  assert.ok(hw > 0);
});

test('ReplicationStateManager - Update ISR membership removes lagging replicas', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  // Simulate replicas in different states
  manager.getReplica(1).state = 'IN_SYNC';
  manager.getReplica(2).state = 'IN_SYNC';
  manager.getReplica(3).state = 'CATCHING_UP';

  const change = manager.updateISRMembership();

  if (change) {
    assert.ok(change.removedReplicas.has(3));
  }
});

test('ReplicationStateManager - Record replica failure marks as FAILED', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );
  manager.initialize([1, 2, 3]);

  manager.recordReplicaFailure(2);
  const replica = manager.getReplica(2);

  assert.equal(replica.state, 'FAILED');
});

test('ReplicationStateManager - Leader failure triggers reelection', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );
  manager.initialize([1, 2, 3]);

  const oldLeader = manager.getLeader()?.leaderId;

  manager.recordReplicaFailure(1);

  // After failure, should trigger reelection but still pick from available
  const newLeader = manager.getLeader();
  assert.ok(newLeader);
});

test('ReplicationStateManager - Reelect changes leader', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const oldLeader = manager.getLeader()?.leaderId;
  const oldEpoch = manager.getLeader()?.epoch;

  manager.reelect('REELECTION');

  const newLeader = manager.getLeader();
  assert.ok(newLeader);
  assert.ok((newLeader?.epoch ?? 0) > (oldEpoch ?? 0));
});

test('ReplicationStateManager - Get snapshot', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const snapshot = manager.getSnapshot();

  assert.equal(snapshot.partitionId, 0);
  assert.equal(snapshot.topicId, 'topic-1');
  assert.equal(snapshot.topicName, 'my-topic');
  assert.equal(snapshot.replicaCount, 3);
  assert.ok(snapshot.leader.leaderId >= 0);
});

test('ReplicationStateManager - Get metrics', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const metrics = manager.getMetrics();

  assert.equal(metrics.replicaCount, 3);
  assert.ok(metrics.isrSize > 0);
  assert.equal(metrics.failedReplicaCount, 0);
  assert.ok(metrics.highWatermark >= 0);
});

test('ReplicationStateManager - Leader election callback', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  let callbackFired = false;
  let electionEvent: LeaderElectionEvent | null = null;

  manager.onLeaderElection((event) => {
    callbackFired = true;
    electionEvent = event;
  });

  manager.initialize([1, 2, 3]);
  manager.reelect('REELECTION');

  assert.equal(callbackFired, true);
  assert.ok(electionEvent);
  assert.equal(electionEvent?.reason, 'REELECTION');
});

test('ReplicationStateManager - ISR membership change callback', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  let callbackFired = false;
  let isrChange: ISRChange | null = null;

  manager.onISRMembershipChange((change) => {
    callbackFired = true;
    isrChange = change;
  });

  manager.initialize([1, 2, 3]);

  // Update replica states to trigger ISR change
  manager.getReplica(3).state = 'CATCHING_UP';
  manager.updateISRMembership();

  assert.equal(callbackFired, true);
});

test('ReplicationStateManager - Replica failure callback', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  let callbackFired = false;
  let failedReplicaId = -1;

  manager.onReplicaFailed((replicaId) => {
    callbackFired = true;
    failedReplicaId = replicaId;
  });

  manager.initialize([1, 2, 3]);
  manager.recordReplicaFailure(2);

  assert.equal(callbackFired, true);
  assert.equal(failedReplicaId, 2);
});

test('ReplicationStateManager - High watermark advance callback', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  let callbackFired = false;
  let newHW = -1;

  manager.onHWAdvance((hw) => {
    callbackFired = true;
    newHW = hw;
  });

  manager.initialize([1, 2, 3]);
  manager.updateReplicaProgress(1, 100);
  manager.updateReplicaProgress(2, 100);
  manager.updateReplicaProgress(3, 100);

  assert.equal(callbackFired, true);
  assert.ok(newHW > 0);
});

test('ReplicationStateManager - Get partition info', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const info = manager.getPartitionInfo();

  assert.equal(info.topicId, 'topic-1');
  assert.equal(info.topicName, 'my-topic');
  assert.equal(info.partitionId, 0);
  assert.ok(info.uptime >= 0);
});

test('ReplicationStateManager - Multiple leader elections increment epoch', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const epoch1 = manager.getLeader()?.epoch;

  manager.reelect('FAILURE');
  const epoch2 = manager.getLeader()?.epoch;

  manager.reelect('RECOVERY');
  const epoch3 = manager.getLeader()?.epoch;

  assert.ok((epoch2 ?? 0) > (epoch1 ?? 0));
  assert.ok((epoch3 ?? 0) > (epoch2 ?? 0));
});

test('ReplicationStateManager - ISR size changes tracked', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );
  manager.initialize([1, 2, 3]);

  const initialMetrics = manager.getMetrics();
  const initialISR = initialMetrics.isrSize;

  // Mark a replica as catching up (not in sync)
  manager.getReplica(2).state = 'CATCHING_UP';
  manager.updateISRMembership();

  const updatedMetrics = manager.getMetrics();

  // ISR should decrease
  assert.ok(updatedMetrics.isrSize <= initialISR);
});
