/**
 * Consumer Groups concurrency tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GroupCoordinator } from '../../../src/consumer/group-coordinator.js';
import { OffsetManager } from '../../../src/consumer/offset-manager.js';

test('Concurrency - Multiple concurrent joins', async () => {
  const coordinator = new GroupCoordinator();
  const joinOps = [];

  for (let i = 0; i < 50; i++) {
    joinOps.push(
      Promise.resolve().then(() => {
        return coordinator.handleJoinGroup({
          groupId: 'concurrent-group',
          consumerId: `consumer-${i}`,
          sessionTimeoutMs: 30000,
          protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
        });
      })
    );
  }

  const results = await Promise.all(joinOps);

  assert.equal(results.length, 50);
  assert.ok(results.every(r => r.errorCode === 0));

  const members = coordinator.getGroupManager().getGroupMembers('concurrent-group');
  assert.equal(members.length, 50);
});

test('Concurrency - Multiple concurrent heartbeats', async () => {
  const coordinator = new GroupCoordinator();

  // First join
  const joinResp = coordinator.handleJoinGroup({
    groupId: 'heartbeat-group',
    consumerId: 'consumer-1',
    sessionTimeoutMs: 30000,
    protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
  });

  // Multiple concurrent heartbeats
  const hbOps = [];

  for (let i = 0; i < 100; i++) {
    hbOps.push(
      Promise.resolve().then(() => {
        return coordinator.handleHeartbeat({
          groupId: 'heartbeat-group',
          generation: joinResp.generation,
          memberId: joinResp.memberId,
        });
      })
    );
  }

  const results = await Promise.all(hbOps);

  assert.equal(results.length, 100);
  assert.ok(results.every(r => r.errorCode === 0));
});

test('Concurrency - Concurrent offset commits', async () => {
  const offsetManager = new OffsetManager();

  const commitOps = [];

  for (let i = 0; i < 100; i++) {
    commitOps.push(
      Promise.resolve().then(() => {
        offsetManager.commitOffset({
          groupId: 'offset-group',
          topicId: 'topic-1',
          topicName: 'topic-1',
          partitionId: i % 10, // 10 partitions
          offset: i * 100,
          generation: 0,
          committedAt: Date.now(),
          commitedBy: `member-${i % 5}`,
        });
      })
    );
  }

  await Promise.all(commitOps);

  const offsets = offsetManager.getGroupOffsets('offset-group');
  assert.ok(offsets.length > 0);
});

test('Concurrency - Interleaved joins and syncs', async () => {
  const coordinator = new GroupCoordinator();

  const ops = [];

  for (let i = 0; i < 50; i++) {
    // Join
    ops.push(
      Promise.resolve().then(() => {
        return coordinator.handleJoinGroup({
          groupId: 'interleaved-group',
          consumerId: `consumer-${i}`,
          sessionTimeoutMs: 30000,
          protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
        });
      })
    );

    // Sync (if already joined)
    if (i > 0) {
      ops.push(
        Promise.resolve().then(() => {
          const members = coordinator.getGroupManager().getGroupMembers('interleaved-group');
          if (members.length > 0) {
            return coordinator.handleSyncGroup({
              groupId: 'interleaved-group',
              generation: 0,
              memberId: members[0]!.memberId,
              assignments: [
                { memberId: members[0]!.memberId, assignment: Buffer.alloc(0) },
              ],
            });
          }
        })
      );
    }
  }

  await Promise.all(ops);

  const members = coordinator.getGroupManager().getGroupMembers('interleaved-group');
  assert.ok(members.length > 0);
});

test('Concurrency - Stress test: many groups', async () => {
  const coordinator = new GroupCoordinator();

  const groupOps = [];

  for (let g = 0; g < 20; g++) {
    for (let m = 0; m < 10; m++) {
      groupOps.push(
        Promise.resolve().then(() => {
          return coordinator.handleJoinGroup({
            groupId: `stress-group-${g}`,
            consumerId: `consumer-${m}`,
            sessionTimeoutMs: 30000,
            protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
          });
        })
      );
    }
  }

  await Promise.all(groupOps);

  const groups = coordinator.getGroupManager().getAllGroups();
  assert.ok(groups.length > 0);
});

test('Concurrency - Offset manager stress test', async () => {
  const offsetManager = new OffsetManager();

  const commitOps = [];

  for (let g = 0; g < 10; g++) {
    for (let t = 0; t < 5; t++) {
      for (let p = 0; p < 10; p++) {
        commitOps.push(
          Promise.resolve().then(() => {
            offsetManager.commitOffset({
              groupId: `group-${g}`,
              topicId: `topic-${t}`,
              topicName: `topic-${t}`,
              partitionId: p,
              offset: Math.random() * 1000,
              generation: 0,
              committedAt: Date.now(),
              commitedBy: `member-${Math.floor(Math.random() * 5)}`,
            });
          })
        );
      }
    }
  }

  await Promise.all(commitOps);

  const metrics = offsetManager.getMetrics();
  assert.equal(metrics.groups, 10);
  assert.equal(metrics.topics, 5);
});

test('Concurrency - Multiple rebalances concurrent', async () => {
  const coordinator = new GroupCoordinator();

  // Set up multiple members
  const joinOps = [];

  for (let i = 0; i < 10; i++) {
    joinOps.push(
      Promise.resolve().then(() => {
        return coordinator.handleJoinGroup({
          groupId: 'rebalance-group',
          consumerId: `consumer-${i}`,
          sessionTimeoutMs: 30000,
          protocols: [{ name: 'range', metadata: Buffer.alloc(0) }],
        });
      })
    );
  }

  await Promise.all(joinOps);

  // Perform rebalances concurrently
  const rebalanceOps = [];

  for (let i = 0; i < 5; i++) {
    rebalanceOps.push(
      Promise.resolve().then(() => {
        coordinator.performRebalance('rebalance-group', 'range', [
          { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 10 },
        ]);
      })
    );
  }

  await Promise.all(rebalanceOps);

  const group = coordinator.getGroupManager().getGroup('rebalance-group');
  assert.ok(group);
});
