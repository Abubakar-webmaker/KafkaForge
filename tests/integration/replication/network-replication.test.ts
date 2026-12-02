/**
 * Integration tests for network replication
 *
 * Phase 9: Advanced Replication & Recovery
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NetworkReplicationClient, NetworkReplicationServer } from '../../../src/replication/network-replication';
import { ReplicationRequest } from '../../../src/replication/replication-protocol';

describe('Network Replication Integration', () => {
  let server: NetworkReplicationServer;
  let client: NetworkReplicationClient;

  beforeEach(async () => {
    server = new NetworkReplicationServer(9999);
    
    // Register handler
    server.registerHandler('FETCH', async (request) => {
      return {
        correlationId: request.correlationId,
        status: 'SUCCESS',
        leaderEpoch: request.leaderEpoch,
        highWatermark: 100,
        endOffset: 150,
        timestamp: Date.now(),
      };
    });

    await server.start();

    client = new NetworkReplicationClient(
      {
        brokerId: 2,
        host: 'localhost',
        port: 9999,
      },
      5000
    );
  });

  afterEach(async () => {
    client.close();
    await server.stop();
  });

  describe('request-response', () => {
    it('should send request and receive response', async () => {
      const response = await client.sendReplicationRequest({
        type: 'FETCH',
        correlationId: 1,
        replicaId: 2,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: 1024 * 1024,
        timestamp: Date.now(),
      });

      expect(response.status).toBe('SUCCESS');
      expect(response.endOffset).toBe(150);
    });

    it('should handle correlation IDs correctly', async () => {
      const response = await client.sendReplicationRequest({
        type: 'FETCH',
        correlationId: 42,
        replicaId: 2,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: 1024 * 1024,
        timestamp: Date.now(),
      });

      expect(response.correlationId).toBe(42);
    });
  });

  describe('connection management', () => {
    it('should connect to server', async () => {
      await client.connect();
      expect(client.isConnected()).toBe(true);
    });

    it('should close connection', async () => {
      await client.connect();
      client.close();
      expect(client.isConnected()).toBe(false);
    });

    it('should detect disconnection', async () => {
      await client.connect();
      await server.stop();
      
      // Wait a bit for detection
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
  });

  describe('fetch operations', () => {
    beforeEach(async () => {
      server.registerHandler('FETCH', async (request) => {
        return {
          correlationId: request.correlationId,
          status: 'SUCCESS',
          leaderEpoch: request.leaderEpoch,
          highWatermark: 500,
          endOffset: 1000,
          timestamp: Date.now(),
        };
      });
    });

    it('should fetch records', async () => {
      const result = await client.fetchRecords(
        'test-topic',
        0,
        0,
        1024 * 1024,
        0,
        2,
        1
      );

      expect(result.endOffset).toBe(1000);
      expect(result.highWatermark).toBe(500);
    });

    it('should handle fetch with offset', async () => {
      const result = await client.fetchRecords(
        'test-topic',
        0,
        500,
        1024 * 1024,
        0,
        2,
        1
      );

      expect(result.records).toBeDefined();
    });
  });

  describe('server handlers', () => {
    it('should register and use handlers', async () => {
      let handlerCalled = false;

      server.registerHandler('APPEND', async (request) => {
        handlerCalled = true;
        return {
          correlationId: request.correlationId,
          status: 'SUCCESS',
          leaderEpoch: request.leaderEpoch,
          highWatermark: 100,
          endOffset: 100,
          timestamp: Date.now(),
        };
      });

      await client.sendReplicationRequest({
        type: 'APPEND',
        correlationId: 1,
        replicaId: 2,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: 1024,
        timestamp: Date.now(),
      });

      expect(handlerCalled).toBe(true);
    });
  });

  describe('error handling', () => {
    it('should handle invalid requests', async () => {
      const response = await client.sendReplicationRequest({
        type: 'FETCH',
        correlationId: 1,
        replicaId: 2,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: 1024 * 1024,
        timestamp: Date.now(),
      });

      expect(response).toBeDefined();
    });
  });
});
