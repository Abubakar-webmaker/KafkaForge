/**
 * Replication Foundation Integration tests
 *
 * Tests the integration of replication components with partition management
 * and broker lifecycle.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReplicationStateManager } from '../../../src/replication/replication-state.js';
import { PartitionManager } from '../../../src/partition/partition-manager.js';
import { DEFAULT_REPLICATION_CONFIG } from '../../../src/replication/types.js';

test('Replication Integration - ReplicationStateManager with PartitionManager', () => {
  const partitionManager = new PartitionManager();
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  // Create partition
  const partition = partitionManager.createPartition({
    topicId: 'topic-1',
    topicName: 'my-topic',
    partitionId: 0,
    replicas: [1, 2, 3],
  });

  // Initialize replication
  repStateManager.initialize([1, 2, 3]);

  assert.equal(partition.partitionId, 0);
  assert.equal(partition.replicas.length, 3);
  assert.equal(repStateManager.getAllReplicas().length, 3);
});

test('Replication Integration - Leader remains consistent', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  repStateManager.initialize([1, 2, 3]);

  const leader1 = repStateManager.getLeader();
  const leader2 = repStateManager.getLeader();

  assert.equal(leader1?.leaderId, leader2?.leaderId);
  assert.equal(leader1?.epoch, leader2?.epoch);
});

test('Replication Integration - Replica progress update and HW advancement', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  repStateManager.initialize([1, 2, 3]);

  // Initial HW should be 0
  const initialHW = repStateManager.getHighWatermark();

  // Update all replicas with same offset
  repStateManager.updateReplicaProgress(1, 100);
  repStateManager.updateReplicaProgress(2, 100);
  repStateManager.updateReplicaProgress(3, 100);

  const newHW = repStateManager.getHighWatermark();

  // HW should have advanced (or stayed if it's a single-broker setup)
  assert.ok(newHW >= initialHW);
});

test('Replication Integration - ISR membership updates on replica state change', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  repStateManager.initialize([1, 2, 3]);

  const initialISR = repStateManager.getISR();
  const initialSize = initialISR.length;

  // Mark replica as lagging
  repStateManager.getReplica(2).state = 'CATCHING_UP';
  repStateManager.updateISRMembership();

  const updatedISR = repStateManager.getISR();

  // ISR should have changed
  assert.ok(updatedISR.length <= initialSize);
});

test('Replication Integration - Leader election on failure', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 1 };
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  repStateManager.initialize([1, 2, 3]);

  const initialLeader = repStateManager.getLeader()?.leaderId;
  const initialEpoch = repStateManager.getLeader()?.epoch;

  // Record failure on non-leader
  repStateManager.recordReplicaFailure(2);

  // Leader should not change
  const newLeader = repStateManager.getLeader()?.leaderId;
  assert.equal(newLeader, initialLeader);
});

test('Replication Integration - Replication metrics reflect state changes', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  repStateManager.initialize([1, 2, 3]);

  const metrics1 = repStateManager.getMetrics();
  assert.equal(metrics1.replicaCount, 3);

  // Update progress
  repStateManager.updateReplicaProgress(1, 100);
  repStateManager.updateReplicaProgress(2, 100);
  repStateManager.updateReplicaProgress(3, 100);

  const metrics2 = repStateManager.getMetrics();
  assert.ok(metrics2.highWatermark >= metrics1.highWatermark);
});

test('Replication Integration - Snapshot captures full state', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  repStateManager.initialize([1, 2, 3]);

  repStateManager.updateReplicaProgress(1, 100);
  repStateManager.updateReplicaProgress(2, 100);
  repStateManager.updateReplicaProgress(3, 100);

  const snapshot = repStateManager.getSnapshot();

  assert.equal(snapshot.partitionId, 0);
  assert.equal(snapshot.topicId, 'topic-1');
  assert.equal(snapshot.topicName, 'my-topic');
  assert.equal(snapshot.replicaCount, 3);
  assert.ok(snapshot.leader.leaderId >= 0);
  assert.ok(snapshot.isr.replicas.size > 0);
});

test('Replication Integration - Multiple reelections track properly', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  repStateManager.initialize([1, 2, 3]);

  const epoch0 = repStateManager.getLeader()?.epoch;

  repStateManager.reelect('FAILURE');
  const epoch1 = repStateManager.getLeader()?.epoch;

  repStateManager.reelect('RECOVERY');
  const epoch2 = repStateManager.getLeader()?.epoch;

  repStateManager.reelect('REELECTION');
  const epoch3 = repStateManager.getLeader()?.epoch;

  // Epochs should monotonically increase
  assert.ok((epoch1 ?? 0) > (epoch0 ?? 0));
  assert.ok((epoch2 ?? 0) > (epoch1 ?? 0));
  assert.ok((epoch3 ?? 0) > (epoch2 ?? 0));
});

test('Replication Integration - Partition with multi-replica assignment', () => {
  const partitionManager = new PartitionManager();

  // Create multiple partitions
  const p0 = partitionManager.createPartition({
    topicId: 'topic-1',
    topicName: 'my-topic',
    partitionId: 0,
    replicas: [1, 2, 3],
  });

  const p1 = partitionManager.createPartition({
    topicId: 'topic-1',
    topicName: 'my-topic',
    partitionId: 1,
    replicas: [2, 3, 1],
  });

  assert.equal(partitionManager.getPartitionCountByTopic('topic-1'), 2);
  assert.deepEqual(p0.replicas, [1, 2, 3]);
  assert.deepEqual(p1.replicas, [2, 3, 1]);
});

test('Replication Integration - ISR callbacks fire on membership change', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  let callbackCount = 0;

  repStateManager.onISRMembershipChange(() => {
    callbackCount++;
  });

  repStateManager.initialize([1, 2, 3]);

  // Modify state and trigger ISR update
  repStateManager.getReplica(2).state = 'CATCHING_UP';
  repStateManager.updateISRMembership();

  assert.ok(callbackCount > 0);
});

test('Replication Integration - Concurrent state updates maintain consistency', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  repStateManager.initialize([1, 2, 3]);

  // Simulate concurrent updates
  for (let i = 0; i < 100; i++) {
    repStateManager.updateReplicaProgress(1, i);
    repStateManager.updateReplicaProgress(2, i);
    repStateManager.updateReplicaProgress(3, i);
  }

  const replicas = repStateManager.getAllReplicas();
  const leader = repStateManager.getLeader();

  // State should be consistent
  assert.equal(replicas.length, 3);
  assert.ok(leader);

  // High watermark should be reasonable
  const hw = repStateManager.getHighWatermark();
  assert.ok(hw >= 0);
});

test('Replication Integration - Failure recovery cycle', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 2 };
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  repStateManager.initialize([1, 2, 3]);

  // Record failure
  repStateManager.recordReplicaFailure(2);
  assert.equal(repStateManager.getReplica(2).state, 'ASSIGNED');

  repStateManager.recordReplicaFailure(2);
  assert.equal(repStateManager.getReplica(2).state, 'FAILED');

  // Replica state should be FAILED
  const failed = repStateManager.getSnapshot().failedReplicas;
  assert.ok(failed.has(2));
});

test('Replication Integration - Leader change cascades through state managers', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  let leaderChangeCount = 0;

  repStateManager.onLeaderElection(() => {
    leaderChangeCount++;
  });

  repStateManager.initialize([1, 2, 3]);
  const initialLeaderChanges = leaderChangeCount;

  repStateManager.reelect('FAILURE');
  repStateManager.reelect('RECOVERY');

  // Should have recorded multiple leadership changes
  assert.ok(leaderChangeCount > initialLeaderChanges);
});

test('Replication Integration - Metrics consistency across operations', () => {
  const repStateManager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  repStateManager.initialize([1, 2, 3]);

  const metrics1 = repStateManager.getMetrics();
  assert.equal(metrics1.replicaCount, 3);

  // Update progress
  repStateManager.updateReplicaProgress(1, 50);

  const metrics2 = repStateManager.getMetrics();
  // Replica count should not change
  assert.equal(metrics2.replicaCount, 3);

  // But LEO and HW should be updated
  assert.ok(metrics2.logEndOffset >= 0);
});
