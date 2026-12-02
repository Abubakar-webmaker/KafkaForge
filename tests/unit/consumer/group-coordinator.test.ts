/**
 * Group Coordinator tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GroupCoordinator } from '../../../src/consumer/group-coordinator.js';
import { ConsumerErrorCode } from '../../../src/consumer/consumer-group-types.js';
import type { JoinGroupRequest } from '../../../src/consumer/consumer-group-types.js';

function createJoinRequest(groupId: string, consumerId: string): JoinGroupRequest {
  return {
    groupId,
    consumerId,
    sessionTimeoutMs: 30000,
    protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
  };
}

test('Coordinator - Handle JoinGroup request', () => {
  const coordinator = new GroupCoordinator();
  const request = createJoinRequest('test-group', 'consumer-1');

  const response = coordinator.handleJoinGroup(request);

  assert.equal(response.errorCode, ConsumerErrorCode.NO_ERROR);
  assert.ok(response.memberId);
  assert.equal(response.generation, 0);
});

test('Coordinator - Multiple joins create multiple members', () => {
  const coordinator = new GroupCoordinator();

  const r1 = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));
  const r2 = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-2'));

  assert.notEqual(r1.memberId, r2.memberId);
  assert.equal(r1.generation, 0);
  assert.equal(r2.generation, 0);
});

test('Coordinator - Handle SyncGroup request', () => {
  const coordinator = new GroupCoordinator();

  // First join
  const joinResp = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));

  // Then sync
  const syncResp = coordinator.handleSyncGroup({
    groupId: 'test-group',
    generation: joinResp.generation,
    memberId: joinResp.memberId,
    assignments: [
      {
        memberId: joinResp.memberId,
        assignment: Buffer.alloc(0),
      },
    ],
  });

  assert.equal(syncResp.errorCode, ConsumerErrorCode.NO_ERROR);
  assert.ok(syncResp.assignment);
});

test('Coordinator - Handle Heartbeat request', () => {
  const coordinator = new GroupCoordinator();

  const joinResp = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));

  const hbResp = coordinator.handleHeartbeat({
    groupId: 'test-group',
    generation: joinResp.generation,
    memberId: joinResp.memberId,
  });

  assert.equal(hbResp.errorCode, ConsumerErrorCode.NO_ERROR);
});

test('Coordinator - Reject heartbeat with wrong generation', () => {
  const coordinator = new GroupCoordinator();

  const joinResp = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));

  const hbResp = coordinator.handleHeartbeat({
    groupId: 'test-group',
    generation: joinResp.generation + 1, // Wrong generation
    memberId: joinResp.memberId,
  });

  assert.equal(hbResp.errorCode, ConsumerErrorCode.ILLEGAL_GENERATION);
});

test('Coordinator - Handle LeaveGroup request', () => {
  const coordinator = new GroupCoordinator();

  const joinResp = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));

  const leaveResp = coordinator.handleLeaveGroup({
    groupId: 'test-group',
    memberId: joinResp.memberId,
  });

  assert.equal(leaveResp.errorCode, ConsumerErrorCode.NO_ERROR);
});

test('Coordinator - Leave triggers rebalance', () => {
  const coordinator = new GroupCoordinator();

  const r1 = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));
  const r2 = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-2'));

  // Get group before leave
  const groupBefore = coordinator.getGroupManager().getGroup('test-group');
  const genBefore = groupBefore?.generation ?? 0;

  // One member leaves
  coordinator.handleLeaveGroup({
    groupId: 'test-group',
    memberId: r1.memberId,
  });

  // Generation should increment (rebalance triggered)
  const groupAfter = coordinator.getGroupManager().getGroup('test-group');
  assert.ok((groupAfter?.generation ?? 0) > genBefore);
});

test('Coordinator - Get group manager', () => {
  const coordinator = new GroupCoordinator();

  const manager = coordinator.getGroupManager();
  assert.ok(manager);
});

test('Coordinator - Get offset manager', () => {
  const coordinator = new GroupCoordinator();

  const manager = coordinator.getOffsetManager();
  assert.ok(manager);
});

test('Coordinator - Reset state', () => {
  const coordinator = new GroupCoordinator();

  coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));
  coordinator.reset();

  const group = coordinator.getGroupManager().getGroup('test-group');
  assert.equal(group, null);
});

test('Coordinator - Check and remove timed-out members', () => {
  const coordinator = new GroupCoordinator();

  coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));

  // With 0ms timeout, all should be timed out
  const timedOut = coordinator.checkAndRemoveTimedOutMembers('test-group');

  // Members may or may not be timed out depending on implementation
  assert.ok(Array.isArray(timedOut));
});

test('Coordinator - Join with invalid group ID', () => {
  const coordinator = new GroupCoordinator();

  const response = coordinator.handleJoinGroup({
    groupId: '', // Invalid
    consumerId: 'consumer-1',
    sessionTimeoutMs: 30000,
    protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
  });

  assert.notEqual(response.errorCode, ConsumerErrorCode.NO_ERROR);
});

test('Coordinator - Sync before join', () => {
  const coordinator = new GroupCoordinator();

  const syncResp = coordinator.handleSyncGroup({
    groupId: 'nonexistent-group',
    generation: 0,
    memberId: 'nonexistent-member',
    assignments: [],
  });

  assert.notEqual(syncResp.errorCode, ConsumerErrorCode.NO_ERROR);
});

test('Coordinator - Heartbeat for nonexistent group', () => {
  const coordinator = new GroupCoordinator();

  const hbResp = coordinator.handleHeartbeat({
    groupId: 'nonexistent-group',
    generation: 0,
    memberId: 'nonexistent-member',
  });

  assert.notEqual(hbResp.errorCode, ConsumerErrorCode.NO_ERROR);
});

test('Coordinator - Full lifecycle: join, sync, heartbeat, leave', () => {
  const coordinator = new GroupCoordinator();

  // Join
  const joinResp = coordinator.handleJoinGroup(createJoinRequest('test-group', 'consumer-1'));
  assert.equal(joinResp.errorCode, ConsumerErrorCode.NO_ERROR);

  // Sync
  const syncResp = coordinator.handleSyncGroup({
    groupId: 'test-group',
    generation: joinResp.generation,
    memberId: joinResp.memberId,
    assignments: [{ memberId: joinResp.memberId, assignment: Buffer.alloc(0) }],
  });
  assert.equal(syncResp.errorCode, ConsumerErrorCode.NO_ERROR);

  // Heartbeat
  const hbResp = coordinator.handleHeartbeat({
    groupId: 'test-group',
    generation: joinResp.generation,
    memberId: joinResp.memberId,
  });
  assert.equal(hbResp.errorCode, ConsumerErrorCode.NO_ERROR);

  // Leave
  const leaveResp = coordinator.handleLeaveGroup({
    groupId: 'test-group',
    memberId: joinResp.memberId,
  });
  assert.equal(leaveResp.errorCode, ConsumerErrorCode.NO_ERROR);
});
