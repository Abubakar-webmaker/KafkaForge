/**
 * Leader Election Manager tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LeaderElectionManager } from '../../../src/replication/leader-election.js';
import { NoValidLeaderError, StaleLeaderError } from '../../../src/replication/replication-errors.js';
import type { Replica } from '../../../src/replication/types.js';

function createMockReplica(replicaId: number): Replica {
  return {
    replicaId,
    role: 'FOLLOWER',
    state: 'IN_SYNC',
    startOffset: 0,
    logEndOffset: 100,
    failureCount: 0,
    recoveryAttempts: 0,
  };
}

test('LeaderElectionManager - Select leader from replicas', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  const leader = manager.selectLeader(replicas);
  assert.equal(leader.replicaId, 1); // First replica
});

test('LeaderElectionManager - Throw error when no replicas available', () => {
  const manager = new LeaderElectionManager();

  assert.throws(
    () => manager.selectLeader([]),
    NoValidLeaderError
  );
});

test('LeaderElectionManager - Perform leader election on startup', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  const leaderEpoch = manager.elect(replicas, 'STARTUP');

  assert.ok(leaderEpoch);
  assert.equal(leaderEpoch.epoch, 0);
  assert.equal(leaderEpoch.leaderId, 1);
  assert.equal(leaderEpoch.term, 1);
  assert.ok(leaderEpoch.electedAt > 0);
});

test('LeaderElectionManager - Increment epoch on each election', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  const election1 = manager.elect(replicas, 'STARTUP');
  assert.equal(election1.epoch, 0);

  const election2 = manager.elect(replicas, 'FAILURE');
  assert.equal(election2.epoch, 1);

  const election3 = manager.elect(replicas, 'RECOVERY');
  assert.equal(election3.epoch, 2);
});

test('LeaderElectionManager - Get current leader', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  assert.equal(manager.getCurrentLeader(), null);

  manager.elect(replicas, 'STARTUP');
  const leader = manager.getCurrentLeader();

  assert.ok(leader);
  assert.equal(leader?.leaderId, 1);
  assert.equal(leader?.epoch, 0);
});

test('LeaderElectionManager - Detect stale leader with older epoch', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  manager.elect(replicas, 'STARTUP');
  const leader = manager.getCurrentLeader();

  // Stale leader with older epoch
  assert.equal(manager.isStaleLeader(1, (leader?.epoch ?? 0) - 1), true);
});

test('LeaderElectionManager - Detect stale leader with different ID same epoch', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  manager.elect(replicas, 'STARTUP');
  const leader = manager.getCurrentLeader();

  // Different leader claiming same epoch
  assert.equal(manager.isStaleLeader(2, leader?.epoch ?? 0), true);
});

test('LeaderElectionManager - Valid leader not stale', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  manager.elect(replicas, 'STARTUP');
  const leader = manager.getCurrentLeader();

  // Current leader with current epoch
  assert.equal(manager.isStaleLeader(leader?.leaderId ?? 1, leader?.epoch ?? 0), false);
});

test('LeaderElectionManager - Validate leader throws on stale', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  manager.elect(replicas, 'STARTUP');

  assert.throws(
    () => manager.validateLeader(2, 0),
    StaleLeaderError
  );
});

test('LeaderElectionManager - Validate current leader succeeds', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  const election = manager.elect(replicas, 'STARTUP');

  const isValid = manager.validateLeader(election.leaderId, election.epoch);
  assert.equal(isValid, true);
});

test('LeaderElectionManager - Get previous leader after reelection', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  manager.elect(replicas, 'STARTUP');
  assert.equal(manager.getPreviousLeader(), null);

  manager.elect(replicas, 'FAILURE');
  assert.equal(manager.getPreviousLeader(), 1); // Previous election's leader
});

test('LeaderElectionManager - Get election history', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  manager.elect(replicas, 'STARTUP');
  manager.elect(replicas, 'FAILURE');
  manager.elect(replicas, 'RECOVERY');

  const history = manager.getElectionHistory();
  assert.equal(history.length, 3);

  assert.equal(history[0]?.reason, 'STARTUP');
  assert.equal(history[1]?.reason, 'FAILURE');
  assert.equal(history[2]?.reason, 'RECOVERY');
});

test('LeaderElectionManager - Get election count', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  assert.equal(manager.getElectionCount(), 0);

  manager.elect(replicas, 'STARTUP');
  assert.equal(manager.getElectionCount(), 1);

  manager.elect(replicas, 'FAILURE');
  assert.equal(manager.getElectionCount(), 2);
});

test('LeaderElectionManager - Get current term increments', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  assert.equal(manager.getCurrentTerm(), 0);

  manager.elect(replicas, 'STARTUP');
  assert.equal(manager.getCurrentTerm(), 1);

  manager.elect(replicas, 'FAILURE');
  assert.equal(manager.getCurrentTerm(), 2);
});

test('LeaderElectionManager - Get time since last election', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  assert.equal(manager.getTimeSinceLastElection(), null);

  manager.elect(replicas, 'STARTUP');
  const timeSince = manager.getTimeSinceLastElection();

  assert.ok(timeSince !== null && timeSince >= 0);
});

test('LeaderElectionManager - Get leader stability metrics', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  manager.elect(replicas, 'STARTUP');
  const metrics = manager.getLeaderStabilityMetrics();

  assert.equal(metrics.currentLeader, 1);
  assert.equal(metrics.currentEpoch, 0);
  assert.equal(metrics.electionCount, 1);
  assert.equal(metrics.currentTerm, 1);
  assert.equal(metrics.hasLeader, true);
});

test('LeaderElectionManager - Record election event with correct metadata', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  const election1 = manager.elect(replicas, 'STARTUP');
  const election2 = manager.elect(replicas, 'FAILURE');

  const history = manager.getElectionHistory();
  const failureEvent = history[1];

  assert.ok(failureEvent);
  assert.equal(failureEvent.reason, 'FAILURE');
  assert.equal(failureEvent.previousLeaderId, 1);
  assert.equal(failureEvent.newLeaderId, 1);
  assert.equal(failureEvent.newEpoch, 1);
});

test('LeaderElectionManager - Reset clears state', () => {
  const manager = new LeaderElectionManager();
  const replicas = [createMockReplica(1), createMockReplica(2), createMockReplica(3)];

  manager.elect(replicas, 'STARTUP');
  manager.elect(replicas, 'FAILURE');
  assert.equal(manager.getElectionCount(), 2);

  manager.reset();
  assert.equal(manager.getElectionCount(), 0);
  assert.equal(manager.getCurrentLeader(), null);
  assert.equal(manager.getCurrentTerm(), 0);
});
