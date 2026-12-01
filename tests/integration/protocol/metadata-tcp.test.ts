/**
 * Metadata API TCP Integration Tests
 *
 * Tests Metadata API request/response over TCP using the actual protocol
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, Server } from 'node:net';
import { BinaryWriter } from '../../../src/protocol/writer.js';
import { BinaryReader } from '../../../src/protocol/reader.js';
import {
  encodeRequestHeader,
  encodeFrame,
  tryDecodeFrame,
  decodeRequestHeader,
} from '../../../src/protocol/frame.js';
import {
  decodeMetadataRequest,
  encodeMetadataResponse,
  buildMetadataResponse,
} from '../../../src/protocol/metadata.js';
import { ApiKey } from '../../../src/protocol/api-keys.js';
import { TopicManager } from '../../../src/topic/topic-manager.js';
import { PartitionManager } from '../../../src/partition/partition-manager.js';

/**
 * Helper: Create metadata request frame
 */
function createMetadataRequestFrame(
  correlationId: number,
  clientId: string | null,
  topics: string[] | null
): Buffer {
  const requestWriter = new BinaryWriter(256);

  if (topics === null) {
    requestWriter.writeInt32(-1); // All topics
  } else {
    requestWriter.writeInt32(topics.length);
    for (const topic of topics) {
      requestWriter.writeString(topic);
    }
  }

  const requestBody = requestWriter.getBuffer();

  // Create full request with header
  const header = encodeRequestHeader({
    apiKey: ApiKey.METADATA,
    apiVersion: 0,
    correlationId,
    clientId,
  });

  const fullRequest = Buffer.concat([header, requestBody]);
  return encodeFrame(fullRequest);
}

test('Metadata API - TCP Integration', async (t) => {
  await t.test('sends metadata request and receives response', async () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    // Create test data
    const topic = topicManager.createTopic({
      name: 'integration-topic',
      partitionCount: 2,
      replicationFactor: 1,
    });

    for (let i = 0; i < 2; i++) {
      partitionManager.createPartition({
        topicId: topic.topicId,
        topicName: 'integration-topic',
        partitionId: i,
        replicas: [0],
      });
    }

    // Create mock server
    const server = new Server();
    let responseBuffer: Buffer | null = null;

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        // Client
        const client = createConnection(server.address() as any, () => {
          // Send metadata request for specific topic
          const frame = createMetadataRequestFrame(42, 'test-client', ['integration-topic']);
          client.write(frame);
        });

        client.on('data', (data) => {
          responseBuffer = data;
          client.destroy();
          server.close();
          resolve();
        });

        client.on('error', (err) => {
          console.error('Client error:', err);
          client.destroy();
          server.close();
          resolve();
        });
      });

      server.on('connection', (socket) => {
        const inputBuffer = Buffer.alloc(65536);
        let inputLen = 0;

        socket.on('data', (chunk) => {
          chunk.copy(inputBuffer, inputLen);
          inputLen += chunk.length;

          // Try to decode frame
          const frameResult = tryDecodeFrame(inputBuffer);
          if (frameResult.isComplete) {
            // Decode request
            const headerResult = decodeRequestHeader(frameResult.frameData);
            const request = decodeMetadataRequest(frameResult.frameData.subarray(headerResult.bodyStartOffset));
            request.correlationId = headerResult.header.correlationId;

            // Build response
            const response = buildMetadataResponse(
              request.correlationId,
              0,
              topicManager,
              partitionManager,
              request.topics
            );

            // Encode response
            const responseBody = encodeMetadataResponse(response);

            // Send framed response
            const framedResponse = encodeFrame(responseBody);
            socket.write(framedResponse);
          }
        });

        socket.on('error', (err) => {
          console.error('Socket error:', err);
        });
      });
    });

    // Verify response
    if (responseBuffer) {
      const frameResult = tryDecodeFrame(responseBuffer);
      assert.strictEqual(frameResult.isComplete, true);

      const responseReader = new BinaryReader(frameResult.frameData);
      const correlationId = responseReader.readInt32();

      assert.strictEqual(correlationId, 42);
    }
  });

  await t.test('handles metadata request for all topics', async () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    // Create multiple topics
    const topics = [];
    for (let i = 0; i < 3; i++) {
      const t = topicManager.createTopic({
        name: `topic-${i}`,
        partitionCount: 1,
        replicationFactor: 1,
      });
      topics.push(t);
      partitionManager.createPartition({
        topicId: t.topicId,
        topicName: `topic-${i}`,
        partitionId: 0,
        replicas: [0],
      });
    }

    const server = new Server();
    let responseBuffer: Buffer | null = null;

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = createConnection(server.address() as any, () => {
          // Request all topics
          const frame = createMetadataRequestFrame(100, 'client', null);
          client.write(frame);
        });

        client.on('data', (data) => {
          responseBuffer = data;
          client.destroy();
          server.close();
          resolve();
        });

        client.on('error', () => {
          client.destroy();
          server.close();
          resolve();
        });
      });

      server.on('connection', (socket) => {
        const inputBuffer = Buffer.alloc(65536);
        let inputLen = 0;

        socket.on('data', (chunk) => {
          chunk.copy(inputBuffer, inputLen);
          inputLen += chunk.length;

          const frameResult = tryDecodeFrame(inputBuffer);
          if (frameResult.isComplete) {
            const headerResult = decodeRequestHeader(frameResult.frameData);
            const request = decodeMetadataRequest(frameResult.frameData.subarray(headerResult.bodyStartOffset));

            const response = buildMetadataResponse(
              headerResult.header.correlationId,
              0,
              topicManager,
              partitionManager,
              request.topics
            );

            const responseBody = encodeMetadataResponse(response);
            const framedResponse = encodeFrame(responseBody);
            socket.write(framedResponse);
          }
        });

        socket.on('error', () => {});
      });
    });

    if (responseBuffer) {
      const frameResult = tryDecodeFrame(responseBuffer);
      assert.strictEqual(frameResult.isComplete, true);

      const reader = new BinaryReader(frameResult.frameData);
      const correlationId = reader.readInt32();
      assert.strictEqual(correlationId, 100);

      // Verify all 3 topics are in response
      const brokerCount = reader.readInt32();
      
      // Skip broker data - each broker has: nodeId (4), host (string), port (4), rack (string)
      for (let i = 0; i < brokerCount; i++) {
        reader.readInt32(); // nodeId
        reader.readString(); // host
        reader.readInt32(); // port
        reader.readString(); // rack
      }
      
      reader.readInt32(); // controllerId

      const topicCount = reader.readInt32();
      assert.strictEqual(topicCount, 3);
    }
  });

  await t.test('preserves correlation ID across request/response', async () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    const correlationIds = [1, 42, 999, 65535];

    for (const correlationId of correlationIds) {
      const server = new Server();
      let receivedCorrelationId: number | null = null;

      await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const client = createConnection(server.address() as any, () => {
            const frame = createMetadataRequestFrame(correlationId, 'client', []);
            client.write(frame);
          });

          client.on('data', (data) => {
            const frameResult = tryDecodeFrame(data);
            const reader = new BinaryReader(frameResult.frameData);
            receivedCorrelationId = reader.readInt32();

            client.destroy();
            server.close();
            resolve();
          });

          client.on('error', () => {
            client.destroy();
            server.close();
            resolve();
          });
        });

        server.on('connection', (socket) => {
          const buffer = Buffer.alloc(65536);
          let len = 0;

          socket.on('data', (chunk) => {
            chunk.copy(buffer, len);
            len += chunk.length;

            const frameResult = tryDecodeFrame(buffer);
            if (frameResult.isComplete) {
              const headerResult = decodeRequestHeader(frameResult.frameData);
              const request = decodeMetadataRequest(frameResult.frameData.subarray(headerResult.bodyStartOffset));

              const response = buildMetadataResponse(headerResult.header.correlationId, 0, topicManager, partitionManager, []);
              const responseBody = encodeMetadataResponse(response);
              socket.write(encodeFrame(responseBody));
            }
          });

          socket.on('error', () => {});
        });
      });

      assert.strictEqual(receivedCorrelationId, correlationId);
    }
  });

  await t.test('handles unknown topics with error code', async () => {
    const topicManager = new TopicManager();
    const partitionManager = new PartitionManager();

    const server = new Server();
    let responseBuffer: Buffer | null = null;

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = createConnection(server.address() as any, () => {
          const frame = createMetadataRequestFrame(50, 'client', ['nonexistent-topic']);
          client.write(frame);
        });

        client.on('data', (data) => {
          responseBuffer = data;
          client.destroy();
          server.close();
          resolve();
        });

        client.on('error', () => {
          client.destroy();
          server.close();
          resolve();
        });
      });

      server.on('connection', (socket) => {
        const buffer = Buffer.alloc(65536);
        let len = 0;

        socket.on('data', (chunk) => {
          chunk.copy(buffer, len);
          len += chunk.length;

          const frameResult = tryDecodeFrame(buffer);
          if (frameResult.isComplete) {
            const headerResult = decodeRequestHeader(frameResult.frameData);
            const request = decodeMetadataRequest(frameResult.frameData.subarray(headerResult.bodyStartOffset));

            const response = buildMetadataResponse(
              headerResult.header.correlationId,
              0,
              topicManager,
              partitionManager,
              request.topics
            );

            const responseBody = encodeMetadataResponse(response);
            socket.write(encodeFrame(responseBody));
          }
        });

        socket.on('error', () => {});
      });
    });

    if (responseBuffer) {
      const frameResult = tryDecodeFrame(responseBuffer);
      assert.strictEqual(frameResult.isComplete, true);

      const reader = new BinaryReader(frameResult.frameData);
      reader.readInt32(); // Skip correlation ID
      
      const brokerCount = reader.readInt32();
      for (let i = 0; i < brokerCount; i++) {
        reader.readInt32(); // nodeId
        reader.readString(); // host
        reader.readInt32(); // port
        reader.readString(); // rack
      }
      
      reader.readInt32(); // Skip controller ID

      const topicCount = reader.readInt32();
      assert.strictEqual(topicCount, 1);

      const errorCode = reader.readInt16();
      assert.strictEqual(errorCode, 3); // UNKNOWN_TOPIC_OR_PART
    }
  });
});
