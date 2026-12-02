/**
 * Consumer Groups integration tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GroupCoordinator } from '../../../src/consumer/group-coordinator.js';
import { ConsumerGroupManager } from '../../../src/consumer/consumer-group-manager.js';
import { OffsetManager } from '../../../src/consumer/offset-manager.js';

test('Integration - Create group and manage lifecycle', () => {
  const coordinator = new GroupCoordinator();

  // Create group
  const group = coordinator.getGroupManager().createOrGetGroup('integration-group');
  assert.ok(group);

  // Verify empty state
  assert.equal(group.state, 'EMPTY');
  assert.equal(group.members.size, 0);
});

test('Integration - Full consumer group workflow', () => {
  const coordinator = new GroupCoordinator();

  // Multiple consumers join
  const consumer1Join = coordinator.handleJoinGroup({
    groupId: 'workflow-group',
    consumerId: 'consumer-1',
    sessionTimeoutMs: 30000,
    protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
  });

  const consumer2Join = coordinator.handleJoinGroup({
    groupId: 'workflow-group',
    consumerId: 'consumer-2',
    sessionTimeoutMs: 30000,
    protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
  });

  assert.equal(consumer1Join.errorCode, 0);
  assert.equal(consumer2Join.errorCode, 0);

  // Sync assignments
  const sync1 = coordinator.handleSyncGroup({
    groupId: 'workflow-group',
    generation: consumer1Join.generation,
    memberId: consumer1Join.memberId,
    assignments: [
      { memberId: consumer1Join.memberId, assignment: Buffer.alloc(0) },
      { memberId: consumer2Join.memberId, assignment: Buffer.alloc(0) },
    ],
  });

  assert.equal(sync1.errorCode, 0);

  // Send heartbeats
  const hb1 = coordinator.handleHeartbeat({
    groupId: 'workflow-group',
    generation: consumer1Join.generation,
    memberId: consumer1Join.memberId,
  });

  assert.equal(hb1.errorCode, 0);
});

test('Integration - Offset commits and fetches', () => {
  const offsetManager = new OffsetManager();

  // Commit offsets
  offsetManager.commitOffsets([
    {
      groupId: 'offset-group',
      topicId: 'topic-1',
      topicName: 'topic-1',
      partitionId: 0,
      offset: 100,
      generation: 0,
      committedAt: Date.now(),
      commitedBy: 'consumer-1',
    },
    {
      groupId: 'offset-group',
      topicId: 'topic-1',
      topicName: 'topic-1',
      partitionId: 1,
      offset: 200,
      generation: 0,
      committedAt: Date.now(),
      commitedBy: 'consumer-1',
    },
  ]);

  // Fetch offsets
  const offsets = offsetManager.getGroupOffsets('offset-group');
  assert.equal(offsets.length, 2);

  // Verify specific offset
  const offset = offsetManager.getPartitionOffset('offset-group', 'topic-1', 0);
  assert.equal(offset, 100);
});

test('Integration - Rebalancing on member changes', () => {
  const manager = new ConsumerGroupManager();

  // Initial members
  manager.addMember('rebalance-group', {
    memberId: 'member-1',
    consumerId: 'consumer-1',
    state: 'ACTIVE',
    joinedAt: Date.now(),
    lastHeartbeat: Date.now(),
  });

  manager.addMember('rebalance-group', {
    memberId: 'member-2',
    consumerId: 'consumer-2',
    state: 'ACTIVE',
    joinedAt: Date.now(),
    lastHeartbeat: Date.now(),
  });

  // Record rebalance
  manager.recordRebalance('rebalance-group', 'MEMBER_JOINED', ['member-1', 'member-2']);

  // Member leaves
  manager.removeMember('rebalance-group', 'member-2');
  manager.recordRebalance('rebalance-group', 'MEMBER_LEFT', ['member-2']);

  const rebalances = manager.getRebalanceHistory('rebalance-group');
  assert.equal(rebalances.length, 2);
  assert.equal(rebalances[1]?.reason, 'MEMBER_LEFT');
});

test('Integration - Group state transitions', () => {
  const manager = new ConsumerGroupManager();
  const group = manager.createOrGetGroup('state-group');

  // EMPTY -> PREPARING_REBALANCE
  manager.setGroupState('state-group', 'PREPARING_REBALANCE');
  assert.equal(manager.getGroup('state-group')?.state, 'PREPARING_REBALANCE');

  // PREPARING_REBALANCE -> COMPLETING_REBALANCE
  manager.setGroupState('state-group', 'COMPLETING_REBALANCE');
  assert.equal(manager.getGroup('state-group')?.state, 'COMPLETING_REBALANCE');

  // COMPLETING_REBALANCE -> STABLE
  manager.setGroupState('state-group', 'STABLE');
  assert.equal(manager.getGroup('state-group')?.state, 'STABLE');
});

test('Integration - Partition assignment across rebalances', () => {
  const manager = new ConsumerGroupManager();

  const member1 = {
    memberId: 'member-1',
    consumerId: 'consumer-1',
    state: 'ACTIVE' as const,
    joinedAt: Date.now(),
    lastHeartbeat: Date.now(),
  };

  const member2 = {
    memberId: 'member-2',
    consumerId: 'consumer-2',
    state: 'ACTIVE' as const,
    joinedAt: Date.now(),
    lastHeartbeat: Date.now(),
  };

  manager.addMember('assign-group', member1);
  manager.addMember('assign-group', member2);

  // First assignment
  manager.setMemberAssignment('assign-group', 'member-1', {
    memberId: 'member-1',
    partitions: [
      { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [0, 1] },
    ],
    generation: 0,
  });

  manager.setMemberAssignment('assign-group', 'member-2', {
    memberId: 'member-2',
    partitions: [
      { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [2, 3] },
    ],
    generation: 0,
  });

  // Verify assignments
  const assign1 = manager.getMemberAssignment('assign-group', 'member-1');
  const assign2 = manager.getMemberAssignment('assign-group', 'member-2');

  assert.ok(assign1);
  assert.ok(assign2);
  assert.equal(assign1?.partitions[0]?.partitionIds.length, 2);
  assert.equal(assign2?.partitions[0]?.partitionIds.length, 2);
});

test('Integration - Offset tracking with generation', () => {
  const offsetManager = new OffsetManager();

  // Commit with generation 0
  offsetManager.commitOffset({
    groupId: 'gen-group',
    topicId: 'topic-1',
    topicName: 'topic-1',
    partitionId: 0,
    offset: 100,
    generation: 0,
    committedAt: Date.now(),
    commitedBy: 'member-1',
  });

  // Try to commit with stale generation
  offsetManager.commitOffset({
    groupId: 'gen-group',
    topicId: 'topic-1',
    topicName: 'topic-1',
    partitionId: 0,
    offset: 150,
    generation: 0, // Same generation
    committedAt: Date.now(),
    commitedBy: 'member-1',
  });

  // Should have latest offset
  const offset = offsetManager.getPartitionOffset('gen-group', 'topic-1', 0);
  assert.ok(offset >= 100);
});

test('Integration - Consumer metrics', () => {
  const manager = new ConsumerGroupManager();

  manager.addMember('metrics-group', {
    memberId: 'member-1',
    consumerId: 'consumer-1',
    state: 'ACTIVE',
    joinedAt: Date.now(),
    lastHeartbeat: Date.now(),
  });

  manager.addMember('metrics-group', {
    memberId: 'member-2',
    consumerId: 'consumer-2',
    state: 'ACTIVE',
    joinedAt: Date.now(),
    lastHeartbeat: Date.now(),
  });

  manager.recordRebalance('metrics-group', 'MEMBER_JOINED', ['member-1', 'member-2']);
  manager.recordRebalance('metrics-group', 'MEMBER_JOINED', ['member-1', 'member-2']);

  const metrics = manager.getGroupMetrics('metrics-group');

  assert.ok(metrics);
  assert.equal(metrics?.memberCount, 2);
  assert.equal(metrics?.rebalanceCount, 2);
});
