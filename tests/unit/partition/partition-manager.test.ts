/**
 * Partition Manager Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PartitionManager } from '../../../src/partition/partition-manager.js';
import {
  InvalidPartitionIdError,
  PartitionNotFoundError,
  InvalidReplicaListError,
} from '../../../src/partition/partition-errors.js';

test('PartitionManager - Create partition', async (t) => {
  await t.test('creates partition with valid parameters', () => {
    const manager = new PartitionManager();
    const metadata = manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test-topic',
      partitionId: 0,
      replicas: [0, 1, 2],
    });

    assert.strictEqual(metadata.topicId, 'topic-1');
    assert.strictEqual(metadata.topicName, 'test-topic');
    assert.strictEqual(metadata.partitionId, 0);
    assert.deepStrictEqual(metadata.replicas, [0, 1, 2]);
    assert.strictEqual(metadata.state, 'ONLINE');
    assert(metadata.leader);
    assert(metadata.isr);
  });

  await t.test('sets initial leader from first replica', () => {
    const manager = new PartitionManager();
    const metadata = manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test-topic',
      partitionId: 0,
      replicas: [5, 1, 2],
    });

    assert.strictEqual(metadata.leader?.leaderId, 5);
  });

  await t.test('sets ISR from replicas', () => {
    const manager = new PartitionManager();
    const metadata = manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test-topic',
      partitionId: 0,
      replicas: [0, 1, 2],
    });

    assert.deepStrictEqual(metadata.isr?.replicas, [0, 1, 2]);
  });
});

test('PartitionManager - Partition ID validation', async (t) => {
  await t.test('rejects negative partition ID', () => {
    const manager = new PartitionManager();
    assert.throws(
      () =>
        manager.createPartition({
          topicId: 'topic-1',
          topicName: 'test',
          partitionId: -1,
          replicas: [0],
        }),
      (err: any) => err instanceof InvalidPartitionIdError
    );
  });

  await t.test('rejects non-integer partition ID', () => {
    const manager = new PartitionManager();
    assert.throws(
      () =>
        manager.createPartition({
          topicId: 'topic-1',
          topicName: 'test',
          partitionId: 1.5,
          replicas: [0],
        }),
      (err: any) => err instanceof InvalidPartitionIdError
    );
  });

  await t.test('accepts valid partition IDs', () => {
    const manager = new PartitionManager();
    for (let i = 0; i < 5; i++) {
      const metadata = manager.createPartition({
        topicId: 'topic-1',
        topicName: 'test',
        partitionId: i,
        replicas: [0],
      });
      assert.strictEqual(metadata.partitionId, i);
    }
  });
});

test('PartitionManager - Replica validation', async (t) => {
  await t.test('rejects empty replica list', () => {
    const manager = new PartitionManager();
    assert.throws(
      () =>
        manager.createPartition({
          topicId: 'topic-1',
          topicName: 'test',
          partitionId: 0,
          replicas: [],
        }),
      (err: any) => err instanceof InvalidReplicaListError
    );
  });

  await t.test('rejects non-array replicas', () => {
    const manager = new PartitionManager();
    assert.throws(
      () =>
        manager.createPartition({
          topicId: 'topic-1',
          topicName: 'test',
          partitionId: 0,
          replicas: null as any,
        }),
      (err: any) => err instanceof InvalidReplicaListError
    );
  });

  await t.test('accepts single replica', () => {
    const manager = new PartitionManager();
    const metadata = manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 0,
      replicas: [0],
    });
    assert.deepStrictEqual(metadata.replicas, [0]);
  });

  await t.test('accepts multiple replicas', () => {
    const manager = new PartitionManager();
    const metadata = manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 0,
      replicas: [0, 1, 2, 3, 4],
    });
    assert.deepStrictEqual(metadata.replicas, [0, 1, 2, 3, 4]);
  });
});

test('PartitionManager - Partition lookup', async (t) => {
  await t.test('finds partition by ID', () => {
    const manager = new PartitionManager();
    manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 0,
      replicas: [0, 1],
    });

    const found = manager.getPartition('topic-1', 0);
    assert.strictEqual(found.partitionId, 0);
    assert.strictEqual(found.topicId, 'topic-1');
  });

  await t.test('throws on unknown partition', () => {
    const manager = new PartitionManager();
    assert.throws(
      () => manager.getPartition('topic-1', 0),
      (err: any) => err instanceof PartitionNotFoundError
    );
  });

  await t.test('distinguishes partitions by ID', () => {
    const manager = new PartitionManager();
    manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 0,
      replicas: [0],
    });
    manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 1,
      replicas: [1],
    });

    const p0 = manager.getPartition('topic-1', 0);
    const p1 = manager.getPartition('topic-1', 1);

    assert.strictEqual(p0.partitionId, 0);
    assert.strictEqual(p1.partitionId, 1);
  });
});

test('PartitionManager - List partitions', async (t) => {
  await t.test('lists partitions for topic', () => {
    const manager = new PartitionManager();
    manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 0,
      replicas: [0],
    });
    manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 1,
      replicas: [1],
    });
    manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 2,
      replicas: [2],
    });

    const partitions = manager.listPartitionsByTopic('topic-1');
    assert.strictEqual(partitions.length, 3);
    assert.strictEqual(partitions[0].partitionId, 0);
    assert.strictEqual(partitions[1].partitionId, 1);
    assert.strictEqual(partitions[2].partitionId, 2);
  });

  await t.test('returns empty list for unknown topic', () => {
    const manager = new PartitionManager();
    const partitions = manager.listPartitionsByTopic('unknown');
    assert.deepStrictEqual(partitions, []);
  });

  await t.test('returns sorted partitions', () => {
    const manager = new PartitionManager();
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 2, replicas: [0] });
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 0, replicas: [0] });
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 1, replicas: [0] });

    const partitions = manager.listPartitionsByTopic('topic-1');
    assert.strictEqual(partitions[0].partitionId, 0);
    assert.strictEqual(partitions[1].partitionId, 1);
    assert.strictEqual(partitions[2].partitionId, 2);
  });
});

test('PartitionManager - Partition count', async (t) => {
  await t.test('returns correct partition count', () => {
    const manager = new PartitionManager();
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 0, replicas: [0] });
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 1, replicas: [1] });
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 2, replicas: [2] });

    const count = manager.getPartitionCountByTopic('topic-1');
    assert.strictEqual(count, 3);
  });

  await t.test('returns zero for unknown topic', () => {
    const manager = new PartitionManager();
    assert.strictEqual(manager.getPartitionCountByTopic('unknown'), 0);
  });
});

test('PartitionManager - Partition existence', async (t) => {
  await t.test('checks partition existence', () => {
    const manager = new PartitionManager();
    assert.strictEqual(manager.partitionExists('topic-1', 0), false);

    manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 0,
      replicas: [0],
    });

    assert.strictEqual(manager.partitionExists('topic-1', 0), true);
    assert.strictEqual(manager.partitionExists('topic-1', 1), false);
  });
});

test('PartitionManager - Delete partition', async (t) => {
  await t.test('deletes partition', () => {
    const manager = new PartitionManager();
    manager.createPartition({
      topicId: 'topic-1',
      topicName: 'test',
      partitionId: 0,
      replicas: [0],
    });

    assert.strictEqual(manager.partitionExists('topic-1', 0), true);
    manager.deletePartition('topic-1', 0);
    assert.strictEqual(manager.partitionExists('topic-1', 0), false);
  });

  await t.test('delete non-existent partition is safe', () => {
    const manager = new PartitionManager();
    // Should not throw
    manager.deletePartition('topic-1', 0);
  });
});

test('PartitionManager - Delete all partitions for topic', async (t) => {
  await t.test('deletes all partitions for topic', () => {
    const manager = new PartitionManager();
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 0, replicas: [0] });
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 1, replicas: [1] });
    manager.createPartition({ topicId: 'topic-2', topicName: 'other', partitionId: 0, replicas: [0] });

    manager.deletePartitionsByTopic('topic-1');

    assert.strictEqual(manager.partitionExists('topic-1', 0), false);
    assert.strictEqual(manager.partitionExists('topic-1', 1), false);
    assert.strictEqual(manager.partitionExists('topic-2', 0), true);
  });
});

test('PartitionManager - Multiple topics', async (t) => {
  await t.test('manages partitions for multiple topics', () => {
    const manager = new PartitionManager();

    manager.createPartition({ topicId: 'topic-1', topicName: 'test1', partitionId: 0, replicas: [0] });
    manager.createPartition({ topicId: 'topic-1', topicName: 'test1', partitionId: 1, replicas: [1] });

    manager.createPartition({ topicId: 'topic-2', topicName: 'test2', partitionId: 0, replicas: [0] });
    manager.createPartition({ topicId: 'topic-2', topicName: 'test2', partitionId: 1, replicas: [1] });
    manager.createPartition({ topicId: 'topic-2', topicName: 'test2', partitionId: 2, replicas: [2] });

    assert.strictEqual(manager.getPartitionCountByTopic('topic-1'), 2);
    assert.strictEqual(manager.getPartitionCountByTopic('topic-2'), 3);
  });
});

test('PartitionManager - Clear', async (t) => {
  await t.test('clears all partitions', () => {
    const manager = new PartitionManager();
    manager.createPartition({ topicId: 'topic-1', topicName: 'test', partitionId: 0, replicas: [0] });
    manager.createPartition({ topicId: 'topic-2', topicName: 'test', partitionId: 0, replicas: [0] });

    manager.clear();

    assert.strictEqual(manager.getPartitionCountByTopic('topic-1'), 0);
    assert.strictEqual(manager.getPartitionCountByTopic('topic-2'), 0);
  });
});
