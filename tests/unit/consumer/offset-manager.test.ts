/**
 * Offset Manager tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OffsetManager } from '../../../src/consumer/offset-manager.js';
import type { CommittedOffset } from '../../../src/consumer/consumer-group-types.js';

function createTestOffset(
  groupId: string,
  topicId: string,
  partitionId: number,
  offset: number
): CommittedOffset {
  return {
    groupId,
    topicId,
    topicName: `topic-${topicId}`,
    partitionId,
    offset,
    generation: 0,
    committedAt: Date.now(),
    commitedBy: 'member-1',
  };
}

test('OffsetManager - Commit offset', () => {
  const manager = new OffsetManager();
  const offset = createTestOffset('group-1', 'topic-1', 0, 100);

  manager.commitOffset(offset);

  const retrieved = manager.getOffset('group-1', 'topic-1', 0);
  assert.deepEqual(retrieved, offset);
});

test('OffsetManager - Get nonexistent offset returns null', () => {
  const manager = new OffsetManager();

  const offset = manager.getOffset('group-1', 'topic-1', 0);
  assert.equal(offset, null);
});

test('OffsetManager - Get partition offset', () => {
  const manager = new OffsetManager();
  const offset = createTestOffset('group-1', 'topic-1', 0, 100);

  manager.commitOffset(offset);

  const value = manager.getPartitionOffset('group-1', 'topic-1', 0);
  assert.equal(value, 100);
});

test('OffsetManager - Get nonexistent partition offset returns -1', () => {
  const manager = new OffsetManager();

  const value = manager.getPartitionOffset('group-1', 'topic-1', 0);
  assert.equal(value, -1);
});

test('OffsetManager - Commit multiple offsets', () => {
  const manager = new OffsetManager();

  const offsets = [
    createTestOffset('group-1', 'topic-1', 0, 100),
    createTestOffset('group-1', 'topic-1', 1, 200),
    createTestOffset('group-1', 'topic-1', 2, 300),
  ];

  manager.commitOffsets(offsets);

  assert.equal(manager.getPartitionOffset('group-1', 'topic-1', 0), 100);
  assert.equal(manager.getPartitionOffset('group-1', 'topic-1', 1), 200);
  assert.equal(manager.getPartitionOffset('group-1', 'topic-1', 2), 300);
});

test('OffsetManager - Get group offsets', () => {
  const manager = new OffsetManager();

  manager.commitOffsets([
    createTestOffset('group-1', 'topic-1', 0, 100),
    createTestOffset('group-1', 'topic-1', 1, 200),
  ]);

  const offsets = manager.getGroupOffsets('group-1');
  assert.equal(offsets.length, 2);
});

test('OffsetManager - Get topic offsets', () => {
  const manager = new OffsetManager();

  manager.commitOffsets([
    createTestOffset('group-1', 'topic-1', 0, 100),
    createTestOffset('group-1', 'topic-1', 1, 200),
    createTestOffset('group-1', 'topic-2', 0, 150),
  ]);

  const offsets = manager.getTopicOffsets('group-1', 'topic-1');
  assert.equal(offsets.length, 2);
});

test('OffsetManager - Check if offset exists', () => {
  const manager = new OffsetManager();
  const offset = createTestOffset('group-1', 'topic-1', 0, 100);

  manager.commitOffset(offset);

  assert.equal(manager.hasOffset('group-1', 'topic-1', 0), true);
  assert.equal(manager.hasOffset('group-1', 'topic-1', 1), false);
});

test('OffsetManager - Delete offset', () => {
  const manager = new OffsetManager();
  const offset = createTestOffset('group-1', 'topic-1', 0, 100);

  manager.commitOffset(offset);
  manager.deleteOffset('group-1', 'topic-1', 0);

  assert.equal(manager.hasOffset('group-1', 'topic-1', 0), false);
});

test('OffsetManager - Delete group offsets', () => {
  const manager = new OffsetManager();

  manager.commitOffsets([
    createTestOffset('group-1', 'topic-1', 0, 100),
    createTestOffset('group-1', 'topic-1', 1, 200),
  ]);

  manager.deleteGroupOffsets('group-1');

  const offsets = manager.getGroupOffsets('group-1');
  assert.equal(offsets.length, 0);
});

test('OffsetManager - Validate offset', () => {
  const manager = new OffsetManager();
  const offset = createTestOffset('group-1', 'topic-1', 0, 100);

  manager.commitOffset(offset);

  assert.equal(manager.validateOffset('group-1', 'topic-1', 0, 100), true);
  assert.equal(manager.validateOffset('group-1', 'topic-1', 0, -1), false);
});

test('OffsetManager - Get offset lag', () => {
  const manager = new OffsetManager();
  const offset = createTestOffset('group-1', 'topic-1', 0, 100);

  manager.commitOffset(offset);

  const lag = manager.getOffsetLag('group-1', 'topic-1', 0, 150);
  assert.equal(lag, 50);
});

test('OffsetManager - Get offset lag for uncommitted partition returns -1', () => {
  const manager = new OffsetManager();

  const lag = manager.getOffsetLag('group-1', 'topic-1', 0, 150);
  assert.equal(lag, -1);
});

test('OffsetManager - Get partition offsets across groups', () => {
  const manager = new OffsetManager();

  manager.commitOffsets([
    createTestOffset('group-1', 'topic-1', 0, 100),
    createTestOffset('group-2', 'topic-1', 0, 200),
    createTestOffset('group-3', 'topic-1', 0, 300),
  ]);

  const offsets = manager.getPartitionOffsets('topic-1', 0);
  assert.equal(offsets.length, 3);
});

test('OffsetManager - Stale generation ignored', () => {
  const manager = new OffsetManager();

  const offset1 = { ...createTestOffset('group-1', 'topic-1', 0, 100), generation: 1 };
  const offset2 = { ...createTestOffset('group-1', 'topic-1', 0, 200), generation: 0 };

  manager.commitOffset(offset1);
  manager.commitOffset(offset2); // Should be ignored

  const retrieved = manager.getOffset('group-1', 'topic-1', 0);
  assert.equal(retrieved?.offset, 100);
});

test('OffsetManager - Newer generation overwrites', () => {
  const manager = new OffsetManager();

  const offset1 = { ...createTestOffset('group-1', 'topic-1', 0, 100), generation: 0 };
  const offset2 = { ...createTestOffset('group-1', 'topic-1', 0, 200), generation: 1 };

  manager.commitOffset(offset1);
  manager.commitOffset(offset2);

  const retrieved = manager.getOffset('group-1', 'topic-1', 0);
  assert.equal(retrieved?.offset, 200);
});

test('OffsetManager - Get metrics', () => {
  const manager = new OffsetManager();

  manager.commitOffsets([
    createTestOffset('group-1', 'topic-1', 0, 100),
    createTestOffset('group-1', 'topic-2', 0, 200),
    createTestOffset('group-2', 'topic-1', 0, 150),
  ]);

  const metrics = manager.getMetrics();
  assert.equal(metrics.totalOffsets, 3);
  assert.equal(metrics.groups, 2);
  assert.equal(metrics.topics, 2);
});

test('OffsetManager - Clear offsets', () => {
  const manager = new OffsetManager();

  manager.commitOffsets([
    createTestOffset('group-1', 'topic-1', 0, 100),
    createTestOffset('group-1', 'topic-1', 1, 200),
  ]);

  manager.clear();

  const offsets = manager.getGroupOffsets('group-1');
  assert.equal(offsets.length, 0);
});
