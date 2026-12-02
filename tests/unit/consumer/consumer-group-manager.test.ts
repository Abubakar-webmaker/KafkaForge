/**
 * Consumer Group Manager tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConsumerGroupManager } from '../../../src/consumer/consumer-group-manager.js';
import type { ConsumerMember } from '../../../src/consumer/consumer-group-types.js';

function createTestMember(id: number): ConsumerMember {
  return {
    memberId: `member-${id}`,
    consumerId: `consumer-${id}`,
    state: 'JOINING',
    joinedAt: Date.now(),
    lastHeartbeat: Date.now(),
  };
}

test('GroupManager - Create and get group', () => {
  const manager = new ConsumerGroupManager();
  const group = manager.createOrGetGroup('test-group');

  assert.equal(group.groupId, 'test-group');
  assert.equal(group.state, 'EMPTY');
  assert.equal(group.generation, 0);
});

test('GroupManager - Get nonexistent group returns null', () => {
  const manager = new ConsumerGroupManager();
  const group = manager.getGroup('nonexistent');

  assert.equal(group, null);
});

test('GroupManager - Add member to group', () => {
  const manager = new ConsumerGroupManager();
  const member = createTestMember(1);

  manager.addMember('test-group', member);

  const retrieved = manager.getMember('test-group', member.memberId);
  assert.deepEqual(retrieved, member);
});

test('GroupManager - Remove member from group', () => {
  const manager = new ConsumerGroupManager();
  const member = createTestMember(1);

  manager.addMember('test-group', member);
  manager.removeMember('test-group', member.memberId);

  const retrieved = manager.getMember('test-group', member.memberId);
  assert.equal(retrieved, null);
});

test('GroupManager - Get group members', () => {
  const manager = new ConsumerGroupManager();
  const m1 = createTestMember(1);
  const m2 = createTestMember(2);

  manager.addMember('test-group', m1);
  manager.addMember('test-group', m2);

  const members = manager.getGroupMembers('test-group');
  assert.equal(members.length, 2);
});

test('GroupManager - Update member state', () => {
  const manager = new ConsumerGroupManager();
  const member = createTestMember(1);

  manager.addMember('test-group', member);
  manager.updateMemberState('test-group', member.memberId, 'ACTIVE');

  const retrieved = manager.getMember('test-group', member.memberId);
  assert.equal(retrieved?.state, 'ACTIVE');
});

test('GroupManager - Increment generation', () => {
  const manager = new ConsumerGroupManager();
  const group = manager.createOrGetGroup('test-group');

  assert.equal(group.generation, 0);

  const gen1 = manager.incrementGeneration('test-group');
  assert.equal(gen1, 1);

  const gen2 = manager.incrementGeneration('test-group');
  assert.equal(gen2, 2);
});

test('GroupManager - Set group state', () => {
  const manager = new ConsumerGroupManager();
  manager.createOrGetGroup('test-group');

  manager.setGroupState('test-group', 'STABLE');
  const group = manager.getGroup('test-group');

  assert.equal(group?.state, 'STABLE');
});

test('GroupManager - Check heartbeat timeout', () => {
  const manager = new ConsumerGroupManager();
  const member = createTestMember(1);

  manager.addMember('test-group', member);

  // Should not timeout immediately
  assert.equal(manager.checkHeartbeatTimeout('test-group', member.memberId, 5000), false);

  // Should timeout with 0ms threshold
  assert.equal(manager.checkHeartbeatTimeout('test-group', member.memberId, 0), true);
});

test('GroupManager - Remove timed-out members', () => {
  const manager = new ConsumerGroupManager();
  const m1 = createTestMember(1);
  const m2 = createTestMember(2);

  manager.addMember('test-group', m1);
  manager.addMember('test-group', m2);

  const timedOut = manager.removeTimedOutMembers('test-group', 0);
  assert.equal(timedOut.length, 2);

  const remaining = manager.getGroupMembers('test-group');
  assert.equal(remaining.length, 0);
});

test('GroupManager - Record rebalance', () => {
  const manager = new ConsumerGroupManager();
  manager.createOrGetGroup('test-group');

  manager.recordRebalance('test-group', 'MEMBER_JOINED', ['member-1']);

  const history = manager.getRebalanceHistory('test-group');
  assert.equal(history.length, 1);
  assert.equal(history[0]?.reason, 'MEMBER_JOINED');
});

test('GroupManager - Get rebalance count', () => {
  const manager = new ConsumerGroupManager();
  manager.createOrGetGroup('test-group');

  assert.equal(manager.getRebalanceCount('test-group'), 0);

  manager.recordRebalance('test-group', 'MEMBER_JOINED', ['member-1']);
  assert.equal(manager.getRebalanceCount('test-group'), 1);
});

test('GroupManager - Delete group', () => {
  const manager = new ConsumerGroupManager();
  manager.createOrGetGroup('test-group');

  assert.equal(manager.groupExists('test-group'), true);

  manager.deleteGroup('test-group');
  assert.equal(manager.groupExists('test-group'), false);
});

test('GroupManager - Get all groups', () => {
  const manager = new ConsumerGroupManager();

  manager.createOrGetGroup('group-1');
  manager.createOrGetGroup('group-2');
  manager.createOrGetGroup('group-3');

  const groups = manager.getAllGroups();
  assert.equal(groups.length, 3);
});

test('GroupManager - Get group count', () => {
  const manager = new ConsumerGroupManager();

  manager.createOrGetGroup('group-1');
  manager.createOrGetGroup('group-2');

  assert.equal(manager.getGroupCount(), 2);
});

test('GroupManager - Set member assignment', () => {
  const manager = new ConsumerGroupManager();
  manager.createOrGetGroup('test-group');

  const assignment = {
    memberId: 'member-1',
    partitions: [],
    generation: 0,
  };

  manager.setMemberAssignment('test-group', 'member-1', assignment);

  const retrieved = manager.getMemberAssignment('test-group', 'member-1');
  assert.deepEqual(retrieved, assignment);
});

test('GroupManager - Group state transitions', () => {
  const manager = new ConsumerGroupManager();
  const group = manager.createOrGetGroup('test-group');

  assert.equal(group.state, 'EMPTY');

  manager.setGroupState('test-group', 'PREPARING_REBALANCE');
  assert.equal(manager.getGroup('test-group')?.state, 'PREPARING_REBALANCE');

  manager.setGroupState('test-group', 'COMPLETING_REBALANCE');
  assert.equal(manager.getGroup('test-group')?.state, 'COMPLETING_REBALANCE');

  manager.setGroupState('test-group', 'STABLE');
  assert.equal(manager.getGroup('test-group')?.state, 'STABLE');
});

test('GroupManager - Group metrics', () => {
  const manager = new ConsumerGroupManager();
  const group = manager.createOrGetGroup('test-group');

  manager.addMember('test-group', createTestMember(1));
  manager.addMember('test-group', createTestMember(2));

  const metrics = manager.getGroupMetrics('test-group');
  assert.ok(metrics);
  assert.equal(metrics?.memberCount, 2);
  assert.equal(metrics?.rebalanceCount, 0);
});

test('GroupManager - Multiple rebalances', () => {
  const manager = new ConsumerGroupManager();
  manager.createOrGetGroup('test-group');

  manager.recordRebalance('test-group', 'MEMBER_JOINED', ['m1']);
  manager.recordRebalance('test-group', 'MEMBER_JOINED', ['m2']);
  manager.recordRebalance('test-group', 'MEMBER_LEFT', ['m1']);

  const count = manager.getRebalanceCount('test-group');
  assert.equal(count, 3);
});
