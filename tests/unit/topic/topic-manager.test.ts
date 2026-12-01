/**
 * Topic Manager Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TopicManager } from '../../../src/topic/topic-manager.js';
import {
  InvalidTopicNameError,
  TopicAlreadyExistsError,
  TopicNotFoundError,
  InvalidPartitionCountError,
  InvalidReplicationFactorError,
} from '../../../src/topic/topic-errors.js';

test('TopicManager - Create topic', async (t) => {
  await t.test('creates topic with valid parameters', () => {
    const manager = new TopicManager();
    const metadata = manager.createTopic({
      name: 'test-topic',
      partitionCount: 3,
      replicationFactor: 2,
    });

    assert.strictEqual(metadata.name, 'test-topic');
    assert.strictEqual(metadata.partitionCount, 3);
    assert.strictEqual(metadata.replicationFactor, 2);
    assert.strictEqual(metadata.state, 'ACTIVE');
    assert(metadata.topicId);
    assert(metadata.createdAt > 0);
  });

  await t.test('creates topic with custom config', () => {
    const manager = new TopicManager();
    const config = {
      retentionMs: 86400000,
      compressionType: 'snappy' as const,
    };
    const metadata = manager.createTopic({
      name: 'config-topic',
      partitionCount: 1,
      replicationFactor: 1,
      config,
    });

    assert.deepStrictEqual(metadata.config, config);
  });

  await t.test('generates unique topic IDs', () => {
    const manager = new TopicManager();
    const topic1 = manager.createTopic({
      name: 'topic1',
      partitionCount: 1,
      replicationFactor: 1,
    });
    const topic2 = manager.createTopic({
      name: 'topic2',
      partitionCount: 1,
      replicationFactor: 1,
    });

    assert.notStrictEqual(topic1.topicId, topic2.topicId);
  });
});

test('TopicManager - Topic name validation', async (t) => {
  await t.test('rejects empty name', () => {
    const manager = new TopicManager();
    assert.throws(
      () =>
        manager.createTopic({
          name: '',
          partitionCount: 1,
          replicationFactor: 1,
        }),
      (err: any) => err instanceof InvalidTopicNameError
    );
  });

  await t.test('rejects names with invalid characters', () => {
    const manager = new TopicManager();
    assert.throws(
      () =>
        manager.createTopic({
          name: 'invalid@topic',
          partitionCount: 1,
          replicationFactor: 1,
        }),
      (err: any) => err instanceof InvalidTopicNameError
    );
  });

  await t.test('rejects names exceeding max length', () => {
    const manager = new TopicManager();
    const longName = 'a'.repeat(250);
    assert.throws(
      () =>
        manager.createTopic({
          name: longName,
          partitionCount: 1,
          replicationFactor: 1,
        }),
      (err: any) => err instanceof InvalidTopicNameError
    );
  });

  await t.test('accepts valid topic names', () => {
    const manager = new TopicManager();
    const validNames = ['test', 'test-topic', 'test_topic', 'test.topic', 'test123'];

    for (const name of validNames) {
      const metadata = manager.createTopic({
        name,
        partitionCount: 1,
        replicationFactor: 1,
      });
      assert.strictEqual(metadata.name, name);
    }
  });

  await t.test('rejects reserved names', () => {
    const manager = new TopicManager();
    assert.throws(
      () =>
        manager.createTopic({
          name: '__consumer_offsets',
          partitionCount: 1,
          replicationFactor: 1,
        }),
      (err: any) => err instanceof InvalidTopicNameError
    );
  });
});

test('TopicManager - Partition validation', async (t) => {
  await t.test('rejects invalid partition count', () => {
    const manager = new TopicManager();
    assert.throws(
      () =>
        manager.createTopic({
          name: 'test',
          partitionCount: 0,
          replicationFactor: 1,
        }),
      (err: any) => err instanceof InvalidPartitionCountError
    );
  });

  await t.test('rejects invalid replication factor', () => {
    const manager = new TopicManager();
    assert.throws(
      () =>
        manager.createTopic({
          name: 'test',
          partitionCount: 1,
          replicationFactor: -1,
        }),
      (err: any) => err instanceof InvalidReplicationFactorError
    );
  });

  await t.test('accepts valid partition counts', () => {
    const manager = new TopicManager();
    for (let i = 1; i <= 10; i++) {
      const metadata = manager.createTopic({
        name: `test${i}`,
        partitionCount: i,
        replicationFactor: 1,
      });
      assert.strictEqual(metadata.partitionCount, i);
    }
  });
});

test('TopicManager - Duplicate topics', async (t) => {
  await t.test('rejects duplicate topic names', () => {
    const manager = new TopicManager();
    manager.createTopic({
      name: 'duplicate',
      partitionCount: 1,
      replicationFactor: 1,
    });

    assert.throws(
      () =>
        manager.createTopic({
          name: 'duplicate',
          partitionCount: 1,
          replicationFactor: 1,
        }),
      (err: any) => err instanceof TopicAlreadyExistsError
    );
  });

  await t.test('case-insensitive duplicate check', () => {
    const manager = new TopicManager();
    manager.createTopic({
      name: 'CaseTopic',
      partitionCount: 1,
      replicationFactor: 1,
    });

    assert.throws(
      () =>
        manager.createTopic({
          name: 'casetopic',
          partitionCount: 1,
          replicationFactor: 1,
        }),
      (err: any) => err instanceof TopicAlreadyExistsError
    );
  });
});

test('TopicManager - Topic lookup', async (t) => {
  await t.test('finds topic by name', () => {
    const manager = new TopicManager();
    const created = manager.createTopic({
      name: 'lookup-test',
      partitionCount: 2,
      replicationFactor: 1,
    });

    const found = manager.getTopic('lookup-test');
    assert.strictEqual(found.topicId, created.topicId);
    assert.strictEqual(found.name, 'lookup-test');
  });

  await t.test('case-insensitive topic lookup', () => {
    const manager = new TopicManager();
    const created = manager.createTopic({
      name: 'CaseTest',
      partitionCount: 1,
      replicationFactor: 1,
    });

    const found = manager.getTopic('casetest');
    assert.strictEqual(found.topicId, created.topicId);
  });

  await t.test('throws on unknown topic', () => {
    const manager = new TopicManager();
    assert.throws(
      () => manager.getTopic('unknown'),
      (err: any) => err instanceof TopicNotFoundError
    );
  });

  await t.test('finds topic by ID', () => {
    const manager = new TopicManager();
    const created = manager.createTopic({
      name: 'id-lookup',
      partitionCount: 1,
      replicationFactor: 1,
    });

    const found = manager.getTopicById(created.topicId);
    assert.strictEqual(found.name, 'id-lookup');
  });

  await t.test('throws on unknown topic ID', () => {
    const manager = new TopicManager();
    assert.throws(
      () => manager.getTopicById('unknown-id'),
      (err: any) => err instanceof TopicNotFoundError
    );
  });
});

test('TopicManager - Topic existence', async (t) => {
  await t.test('checks topic existence', () => {
    const manager = new TopicManager();
    assert.strictEqual(manager.topicExists('nonexistent'), false);

    manager.createTopic({
      name: 'exists',
      partitionCount: 1,
      replicationFactor: 1,
    });

    assert.strictEqual(manager.topicExists('exists'), true);
  });

  await t.test('case-insensitive existence check', () => {
    const manager = new TopicManager();
    manager.createTopic({
      name: 'ExistTest',
      partitionCount: 1,
      replicationFactor: 1,
    });

    assert.strictEqual(manager.topicExists('existtest'), true);
  });
});

test('TopicManager - Delete topic', async (t) => {
  await t.test('deletes existing topic', () => {
    const manager = new TopicManager();
    manager.createTopic({
      name: 'to-delete',
      partitionCount: 1,
      replicationFactor: 1,
    });

    assert.strictEqual(manager.topicExists('to-delete'), true);
    manager.deleteTopic('to-delete');
    assert.strictEqual(manager.topicExists('to-delete'), false);
  });

  await t.test('throws on deleting unknown topic', () => {
    const manager = new TopicManager();
    assert.throws(
      () => manager.deleteTopic('unknown'),
      (err: any) => err instanceof TopicNotFoundError
    );
  });

  await t.test('case-insensitive delete', () => {
    const manager = new TopicManager();
    manager.createTopic({
      name: 'DeleteCase',
      partitionCount: 1,
      replicationFactor: 1,
    });

    manager.deleteTopic('deletecase');
    assert.strictEqual(manager.topicExists('DeleteCase'), false);
  });
});

test('TopicManager - List topics', async (t) => {
  await t.test('lists all topics', () => {
    const manager = new TopicManager();
    manager.createTopic({ name: 'topic1', partitionCount: 1, replicationFactor: 1 });
    manager.createTopic({ name: 'topic2', partitionCount: 2, replicationFactor: 1 });
    manager.createTopic({ name: 'topic3', partitionCount: 3, replicationFactor: 1 });

    const topics = manager.listTopics();
    assert.strictEqual(topics.length, 3);
    assert(topics.some((t) => t.name === 'topic1'));
    assert(topics.some((t) => t.name === 'topic2'));
    assert(topics.some((t) => t.name === 'topic3'));
  });

  await t.test('returns empty list when no topics', () => {
    const manager = new TopicManager();
    assert.deepStrictEqual(manager.listTopics(), []);
  });

  await t.test('excludes deleted topics from list', () => {
    const manager = new TopicManager();
    manager.createTopic({ name: 'active', partitionCount: 1, replicationFactor: 1 });
    manager.createTopic({ name: 'deleted', partitionCount: 1, replicationFactor: 1 });

    manager.deleteTopic('deleted');
    const topics = manager.listTopics();

    assert.strictEqual(topics.length, 1);
    assert.strictEqual(topics[0].name, 'active');
  });
});

test('TopicManager - Topic count', async (t) => {
  await t.test('returns correct topic count', () => {
    const manager = new TopicManager();
    assert.strictEqual(manager.getTopicCount(), 0);

    manager.createTopic({ name: 'topic1', partitionCount: 1, replicationFactor: 1 });
    assert.strictEqual(manager.getTopicCount(), 1);

    manager.createTopic({ name: 'topic2', partitionCount: 1, replicationFactor: 1 });
    assert.strictEqual(manager.getTopicCount(), 2);

    manager.deleteTopic('topic1');
    assert.strictEqual(manager.getTopicCount(), 1);
  });
});

test('TopicManager - Concurrent operations', async (t) => {
  await t.test('handles multiple creates safely', async () => {
    const manager = new TopicManager();
    const promises = [];

    for (let i = 0; i < 10; i++) {
      promises.push(
        Promise.resolve().then(() => {
          try {
            return manager.createTopic({
              name: `concurrent-${i}`,
              partitionCount: 1,
              replicationFactor: 1,
            });
          } catch {
            return null;
          }
        })
      );
    }

    const results = await Promise.all(promises);
    const successful = results.filter((r) => r !== null);
    assert.strictEqual(successful.length, 10);
    assert.strictEqual(manager.getTopicCount(), 10);
  });
});

test('TopicManager - Clear', async (t) => {
  await t.test('clears all topics', () => {
    const manager = new TopicManager();
    manager.createTopic({ name: 'topic1', partitionCount: 1, replicationFactor: 1 });
    manager.createTopic({ name: 'topic2', partitionCount: 1, replicationFactor: 1 });

    assert.strictEqual(manager.getTopicCount(), 2);
    manager.clear();
    assert.strictEqual(manager.getTopicCount(), 0);
  });
});
