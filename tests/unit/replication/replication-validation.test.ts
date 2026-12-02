/**
 * Replication Validation and Edge Cases tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReplicationStateManager } from '../../../src/replication/replication-state.js';
import { ReplicaManager } from '../../../src/replication/replica-manager.js';
import { LeaderElectionManager } from '../../../src/replication/leader-election.js';
import { ISRManager } from '../../../src/replication/isr-manager.js';
import { HighWatermarkManager } from '../../../src/replication/high-watermark.js';
import {
  InvalidReplicaAssignmentError,
  ReplicationStateError,
  ISRMembershipError,
  OffsetValidationError,
} from '../../../src/replication/replication-errors.js';
import { DEFAULT_REPLICATION_CONFIG } from '../../../src/replication/types.js';

// ===== Replica Manager Validation =====

test('ReplicaManager Validation - Single replica assignment', () => {
  const manager = new ReplicaManager(DEFAULT_REPLICATION_CONFIG);
  manager.initializeReplicas([1], 1);

  const replicas = manager.getAllReplicas();
  assert.equal(replicas.length, 1);
  assert.equal(replicas[0]?.role, 'LEADER');
});

test('ReplicaManager Validation - Large replica list', () => {
  const manager = new ReplicaManager(DEFAULT_REPLICATION_CONFIG);
  const replicas = Array.from({ length: 100 }, (_, i) => i + 1);

  manager.initializeReplicas(replicas, 1);

  assert.equal(manager.getReplicaCount(), 100);
});

test('ReplicaManager Validation - Reject non-integer replica IDs', () => {
  const manager = new ReplicaManager(DEFAULT_REPLICATION_CONFIG);

  // Note: TypeScript prevents this at compile time, but we test the runtime safety
  assert.throws(
    () => manager.initializeReplicas([1, 2.5, 3] as any, 1),
    Error
  );
});

test('ReplicaManager Validation - State transitions are enforced', () => {
  const manager = new ReplicaManager(DEFAULT_REPLICATION_CONFIG);
  manager.initializeReplicas([1, 2, 3], 1);

  // Valid transitions
  manager.updateReplicaState(2, 'CATCHING_UP');
  manager.updateReplicaState(2, 'IN_SYNC');

  // Invalid transition
  assert.throws(() => {
    manager.updateReplicaState(1, 'ASSIGNED');
  }, Error);
});

test('ReplicaManager Validation - Offset lag detection', () => {
  const manager = new ReplicaManager(DEFAULT_REPLICATION_CONFIG);
  manager.initializeReplicas([1, 2, 3], 1);

  manager.updateReplicaState(2, 'CATCHING_UP');
  manager.updateReplicaLogEndOffset(2, 50);

  // Not caught up with leader at 100
  assert.equal(manager.isReplicaInSync(2, 100), false);

  // Caught up
  manager.updateReplicaLogEndOffset(2, 100);
  assert.equal(manager.isReplicaInSync(2, 100), true);
});

// ===== Leader Election Validation =====

test('LeaderElectionManager Validation - Empty replica list rejected', () => {
  const manager = new LeaderElectionManager();

  assert.throws(() => manager.selectLeader([]), Error);
});

test('LeaderElectionManager Validation - Stale leader detection multiple epochs', () => {
  const manager = new LeaderElectionManager();
  const replicas = [{ replicaId: 1, role: 'LEADER' as const, state: 'IN_SYNC' as const, startOffset: 0, logEndOffset: 100, failureCount: 0, recoveryAttempts: 0 }];

  manager.elect(replicas, 'STARTUP');
  manager.elect(replicas, 'FAILURE');
  manager.elect(replicas, 'RECOVERY');

  // Old epoch is stale
  assert.equal(manager.isStaleLeader(1, 0), true);
  // Current epoch is valid
  assert.equal(manager.isStaleLeader(1, 2), false);
});

test('LeaderElectionManager Validation - Leader validation with different IDs', () => {
  const manager = new LeaderElectionManager();
  const replicas = [
    { replicaId: 1, role: 'LEADER' as const, state: 'IN_SYNC' as const, startOffset: 0, logEndOffset: 100, failureCount: 0, recoveryAttempts: 0 },
    { replicaId: 2, role: 'FOLLOWER' as const, state: 'IN_SYNC' as const, startOffset: 0, logEndOffset: 100, failureCount: 0, recoveryAttempts: 0 },
  ];

  manager.elect(replicas, 'STARTUP');

  // Different leader same epoch is stale
  assert.equal(manager.isStaleLeader(2, 0), true);
});

// ===== ISR Manager Validation =====

test('ISRManager Validation - Leader must be in ISR', () => {
  const manager = new ISRManager();

  assert.throws(
    () => manager.initialize([1, 2, 3], 999),
    ISRMembershipError
  );
});

test('ISRManager Validation - Cannot shrink ISR to empty', () => {
  const manager = new ISRManager();
  manager.initialize([1], 1);

  assert.throws(
    () => manager.removeFromISR(1),
    ISRMembershipError
  );
});

test('ISRManager Validation - ISR epoch increments correctly', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const epoch1 = manager.getEpoch();

  manager.addToISR(4);
  const epoch2 = manager.getEpoch();

  manager.removeFromISR(4);
  const epoch3 = manager.getEpoch();

  assert.equal(epoch2, epoch1 + 1);
  assert.equal(epoch3, epoch2 + 1);
});

test('ISRManager Validation - Consistency check with replica list', () => {
  const manager = new ISRManager();
  manager.initialize([1, 2, 3], 1);

  const replica1 = { replicaId: 1, role: 'LEADER' as const, state: 'IN_SYNC' as const, startOffset: 0, logEndOffset: 100, failureCount: 0, recoveryAttempts: 0 };
  const replica2 = { replicaId: 2, role: 'FOLLOWER' as const, state: 'IN_SYNC' as const, startOffset: 0, logEndOffset: 100, failureCount: 0, recoveryAttempts: 0 };
  const replica3 = { replicaId: 3, role: 'FOLLOWER' as const, state: 'IN_SYNC' as const, startOffset: 0, logEndOffset: 100, failureCount: 0, recoveryAttempts: 0 };

  const isConsistent = manager.validateISRConsistency([replica1, replica2, replica3]);
  assert.equal(isConsistent, true);
});

// ===== High Watermark Validation =====

test('HighWatermarkManager Validation - LEO monotonically increasing', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  manager.updateLEO(50);
  manager.updateLEO(100);
  manager.updateLEO(150);

  assert.equal(manager.getLogEndOffset(), 150);

  // Cannot decrease
  assert.throws(() => manager.updateLEO(100), OffsetValidationError);
});

test('HighWatermarkManager Validation - HW never exceeds LEO', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);
  manager.updateLEO(50);

  const replica1 = { replicaId: 1, role: 'LEADER' as const, state: 'IN_SYNC' as const, startOffset: 0, logEndOffset: 100, failureCount: 0, recoveryAttempts: 0 };
  const replica2 = { replicaId: 2, role: 'FOLLOWER' as const, state: 'IN_SYNC' as const, startOffset: 0, logEndOffset: 100, failureCount: 0, recoveryAttempts: 0 };

  const isr = {
    replicas: new Set([1, 2]),
    epoch: 1,
    changedAt: Date.now(),
  };

  manager.advanceHighWatermark([replica1, replica2], isr);

  // HW should not exceed LEO (50)
  assert.ok(manager.getHighWatermark() <= 50);
});

test('HighWatermarkManager Validation - Offset validation range', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(50);

  // Within range
  assert.equal(manager.validateConsumerOffset(25), true);
  assert.equal(manager.validateConsumerOffset(50), true);

  // Outside range
  assert.equal(manager.validateConsumerOffset(100), false);

  // Negative
  assert.throws(() => manager.validateConsumerOffset(-1), OffsetValidationError);
});

test('HighWatermarkManager Validation - Force set must maintain HW <= LEO', () => {
  const manager = new HighWatermarkManager();
  manager.initialize(0);

  // Valid
  manager.forceSetOffsets(50, 100);
  assert.equal(manager.getHighWatermark(), 50);

  // Invalid
  assert.throws(() => manager.forceSetOffsets(150, 100), OffsetValidationError);
});

// ===== Replication State Validation =====

test('ReplicationStateManager Validation - Cannot initialize without replicas', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  assert.throws(() => manager.initialize([]), Error);
});

test('ReplicationStateManager Validation - Replica state consistency', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  const replicas = manager.getAllReplicas();
  const leader = manager.getLeader();

  // All replicas should have valid state
  for (const replica of replicas) {
    assert.ok(['ASSIGNED', 'CATCHING_UP', 'IN_SYNC', 'FAILED', 'RECOVERING'].includes(replica.state));
  }

  // Leader should exist
  assert.ok(leader);
  assert.ok(replicas.some((r) => r.replicaId === leader.leaderId));
});

test('ReplicationStateManager Validation - ISR always contains leader', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  const leader = manager.getLeader();
  const isr = manager.getISR();

  assert.ok(isr.includes(leader?.leaderId ?? 1));
});

test('ReplicationStateManager Validation - Failure tracking', () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 3 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3]);

  // Record failures
  for (let i = 0; i < 2; i++) {
    manager.recordReplicaFailure(2);
    assert.ok(manager.getReplica(2).state !== 'FAILED');
  }

  manager.recordReplicaFailure(2);
  assert.equal(manager.getReplica(2).state, 'FAILED');
});

test('ReplicationStateManager Validation - Reelection increments epoch', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  const epochs: number[] = [];

  for (let i = 0; i < 5; i++) {
    epochs.push(manager.getLeader()?.epoch ?? -1);
    manager.reelect('REELECTION');
  }

  // Check monotonic increase
  for (let i = 1; i < epochs.length; i++) {
    assert.ok(epochs[i] > epochs[i - 1]);
  }
});

// ===== Edge Cases =====

test('Edge Case - Single broker ISR', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1]); // Single replica

  const isr = manager.getISR();
  assert.equal(isr.length, 1);
  assert.equal(isr[0], 1);
});

test('Edge Case - Replica with zero offsets', () => {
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

test('Edge Case - Very high replica count', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  const replicas = Array.from({ length: 50 }, (_, i) => i + 1);
  manager.initialize(replicas);

  assert.equal(manager.getAllReplicas().length, 50);
});

test('Edge Case - Rapid state transitions', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  // Rapid transitions
  for (let i = 0; i < 10; i++) {
    manager.getReplica(2).state = 'CATCHING_UP';
    manager.getReplica(2).state = 'IN_SYNC';
  }

  assert.equal(manager.getReplica(2).state, 'IN_SYNC');
});

test('Edge Case - ISR shrinking and growing', () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  for (let i = 0; i < 5; i++) {
    // Shrink ISR
    manager.getReplica(2).state = 'CATCHING_UP';
    manager.updateISRMembership();

    // Grow ISR
    manager.getReplica(2).state = 'IN_SYNC';
    manager.updateISRMembership();
  }

  const finalISR = manager.getISR();
  assert.ok(finalISR.length > 0);
});
