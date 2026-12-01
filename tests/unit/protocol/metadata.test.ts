/**
 * Metadata API Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeMetadataRequest,
  encodeMetadataResponse,
  buildMetadataResponse,
} from '../../../src/protocol/metadata.js';
import { BinaryWriter } from '../../../src/protocol/writer.js';
import { TopicManager } from '../../../src/topic/topic-manager.js';
import { PartitionManager } from '../../../src/partition/partition-manager.js';

test('Metadata API - Decode request', async (t) => {
  await t.test('decodes request with all topics', () => {
    const writer = new BinaryWriter(100);
    writer.writeInt32(42); // correlation ID
    writer.writeString('test-client');
    writer.writeInt32(-1); // -1 = all topics

    const buf = writer.getBuffer();
    const request = decodeMetadataRequest(buf);

    assert.strictEqual(request.correlationId, 42);
    assert.strictEqual(request.clientId, 'test-client');
    assert.strictEqual(request.topics, null);
  });

  await t.test('decodes request with specific topics', () => {
    const writer = new BinaryWriter(100);
    writer.writeInt32(123); // correlation ID
    writer.writeString('client-1');
    writer.writeInt32(2); // 2 topics
    writer.writeString('topic1');
    writer.writeString('topic2');

    const buf = writer.getBuffer();
    const request = decodeMetadataRequest(buf);

    assert.strictEqual(request.correlationId, 123);
    assert.strictEqual(request.clientId, 'client-1');
    assert.deepStrictEqual(request.topics, ['topic1', 'topic2']);
  });

  await t.test('decodes request with null clientId', () => {
    const writer = new BinaryWriter(100);
    writer.writeInt32(1);
    writer.writeString(null);
    writer.writeInt32(-1);

    const buf = writer.getBuffer();
    const request = decodeMetadataRequest(buf);

    assert.strictEqual(request.clientId, null);
  });

  await t.test('decodes request with empty topics', () => {
    const writer = new BinaryWriter(100);
    writer.writeInt32(1);
    writer.writeString('client');
    writer.writeInt32(0); // 0 topics

    const buf = writer.getBuffer();
    const request = decodeMetadataRequest(buf);

    assert.deepStrictEqual(request.topics, []);
  });
});

test('Metadata API - Encode response', async (t) => {
  await t.test('encodes response with brokers', () => {
    const response = {
      correlationId: 42,
      brokers: [
        {
          nodeId: 0,
          host: 'localhost',
          port: 9092,
          rack: null,
        },
      ],
      controllerId: 0,
      topics: [],
    };

    const encoded = encodeMetadataResponse(response);
    assert(encoded instanceof Buffer);
    assert(encoded.length > 0);
  });

  await t.test('encodes response with topics', () => {
    const response = {
      correlationId: 1,
      brokers: [{ nodeId: 0, host: 'broker1', port: 9092, rack: null }],
      controllerId: 0,
      topics: [
        {
          errorCode: 0,
          name: 'test-topic',
          isInternal: false,
          partitions: [
            {
              errorCode: 0,
              partitionId: 0,
              leader: 0,
              replicas: [0],
              isr: [0],
            },
          ],
        },
      ],
    };

    const encoded = encodeMetadataResponse(response);
    assert(encoded instanceof Buffer);
    assert(encoded.length > 0);
  });

  await t.test('encodes multiple topics with multiple partitions', () => {
    const response = {
      correlationId: 5,
      brokers: [
        { nodeId: 0, host: 'broker1', port: 9092, rack: null },
        { nodeId: 1, host: 'broker2', port: 9092, rack: null },
      ],
      controllerId: 0,
      topics: [
        {
          errorCode: 0,
          name: 'topic1',
          isInternal: false,
          partitions: [
            { errorCode: 0, partitionId: 0, leader: 0, replicas: [0, 1], isr: [0, 1] },
            { errorCode: 0, partitionId: 1, leader: 1, replicas: [1, 0], isr: [1, 0] },
          ],
        },
        {
          errorCode: 0,
          name: 'topic2',
          isInternal: false,
          partitions: [
            { errorCode: 0, partitionId: 0, leader: 0, replicas: [0], isr: [0] },
          ],
        },
      ],
    };

    const encoded = encodeMetadataResponse(response);
    assert(encoded instanceof Buffer);
    assert(encoded.length > 0);
  });

  await t.test('encodes response with error topics', () => {
    const response = {
      correlationId: 1,
      brokers: [],
      controllerId: 0,
      topics: [
        {
          errorCode: 3, // UNKNOWN_TOPIC_OR_PART
          name: 'unknown-topic',
          isInternal: false,
          partitions: [],
        },
      ],
    };

    const encoded = encodeMetadataResponse(response);
    assert(encoded instanceof Buffer);
    assert(encoded.length > 0);
  });
});

test('Metadata API - Build response', async (t) => {
  await t.test('builds response with no topics', () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    const response = buildMetadataResponse(1, 0, topicManager, partitionManager, null);

    assert.strictEqual(response.correlationId, 1);
    assert.strictEqual(response.controllerId, 0);
    assert(Array.isArray(response.brokers));
    assert.strictEqual(response.topics.length, 0);
  });

  await t.test('builds response with all topics', () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    // Create topics
    const topic1 = topicManager.createTopic({
      name: 'topic1',
      partitionCount: 2,
      replicationFactor: 1,
    });
    topicManager.createTopic({
      name: 'topic2',
      partitionCount: 1,
      replicationFactor: 1,
    });

    // Create partitions
    partitionManager.createPartition({
      topicId: topic1.topicId,
      topicName: 'topic1',
      partitionId: 0,
      replicas: [0],
    });
    partitionManager.createPartition({
      topicId: topic1.topicId,
      topicName: 'topic1',
      partitionId: 1,
      replicas: [0],
    });

    const response = buildMetadataResponse(1, 0, topicManager, partitionManager, null);

    assert.strictEqual(response.topics.length, 2);
    assert(response.topics.some((t) => t.name === 'topic1'));
    assert(response.topics.some((t) => t.name === 'topic2'));
  });

  await t.test('builds response for specific topics', () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    const topic1 = topicManager.createTopic({
      name: 'topic1',
      partitionCount: 1,
      replicationFactor: 1,
    });
    const topic2 = topicManager.createTopic({
      name: 'topic2',
      partitionCount: 1,
      replicationFactor: 1,
    });

    partitionManager.createPartition({
      topicId: topic1.topicId,
      topicName: 'topic1',
      partitionId: 0,
      replicas: [0],
    });

    const response = buildMetadataResponse(1, 0, topicManager, partitionManager, ['topic1']);

    assert.strictEqual(response.topics.length, 1);
    assert.strictEqual(response.topics[0].name, 'topic1');
  });

  await t.test('includes partitions in response', () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    const topic = topicManager.createTopic({
      name: 'partitioned-topic',
      partitionCount: 3,
      replicationFactor: 1,
    });

    for (let i = 0; i < 3; i++) {
      partitionManager.createPartition({
        topicId: topic.topicId,
        topicName: 'partitioned-topic',
        partitionId: i,
        replicas: [0],
      });
    }

    const response = buildMetadataResponse(1, 0, topicManager, partitionManager, ['partitioned-topic']);

    assert.strictEqual(response.topics.length, 1);
    assert.strictEqual(response.topics[0].partitions.length, 3);
    assert.strictEqual(response.topics[0].partitions[0].partitionId, 0);
    assert.strictEqual(response.topics[0].partitions[1].partitionId, 1);
    assert.strictEqual(response.topics[0].partitions[2].partitionId, 2);
  });

  await t.test('handles unknown topics', () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    topicManager.createTopic({
      name: 'known-topic',
      partitionCount: 1,
      replicationFactor: 1,
    });

    const response = buildMetadataResponse(
      1,
      0,
      topicManager,
      partitionManager,
      ['known-topic', 'unknown-topic']
    );

    assert.strictEqual(response.topics.length, 2);
    const knownTopic = response.topics.find((t) => t.name === 'known-topic');
    const unknownTopic = response.topics.find((t) => t.name === 'unknown-topic');

    assert.strictEqual(knownTopic?.errorCode, 0);
    assert.strictEqual(unknownTopic?.errorCode, 3); // UNKNOWN_TOPIC_OR_PART
  });

  await t.test('preserves correlation ID', () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    for (let correlationId of [1, 42, 999, 65535]) {
      const response = buildMetadataResponse(correlationId, 0, topicManager, partitionManager, null);
      assert.strictEqual(response.correlationId, correlationId);
    }
  });

  await t.test('sets broker metadata correctly', () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    const response = buildMetadataResponse(1, 5, topicManager, partitionManager, null);

    assert(response.brokers.length > 0);
    assert.strictEqual(response.brokers[0].nodeId, 5);
    assert.strictEqual(response.controllerId, 5);
  });
});

test('Metadata API - Round-trip', async (t) => {
  await t.test('request/response with real topics', () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    // Create topic and partitions
    const topic = topicManager.createTopic({
      name: 'roundtrip-topic',
      partitionCount: 2,
      replicationFactor: 1,
    });

    for (let i = 0; i < 2; i++) {
      partitionManager.createPartition({
        topicId: topic.topicId,
        topicName: 'roundtrip-topic',
        partitionId: i,
        replicas: [0, 1],
      });
    }

    // Create request
    const writer = new BinaryWriter(100);
    writer.writeInt32(99); // correlation ID
    writer.writeString('test-client');
    writer.writeInt32(1);
    writer.writeString('roundtrip-topic');

    // Decode request
    const request = decodeMetadataRequest(writer.getBuffer());
    assert.strictEqual(request.correlationId, 99);
    assert.deepStrictEqual(request.topics, ['roundtrip-topic']);

    // Build response
    const response = buildMetadataResponse(
      request.correlationId,
      0,
      topicManager,
      partitionManager,
      request.topics
    );

    // Encode response
    const encoded = encodeMetadataResponse(response);
    assert(encoded instanceof Buffer);
    assert.strictEqual(response.correlationId, 99);
    assert.strictEqual(response.topics.length, 1);
    assert.strictEqual(response.topics[0].partitions.length, 2);
  });
});
