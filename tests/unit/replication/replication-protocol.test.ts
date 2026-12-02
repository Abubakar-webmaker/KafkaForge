/**
 * Tests for replication protocol types and validation
 *
 * Phase 9: Advanced Replication & Recovery
 */

import { describe, it, expect } from 'vitest';
import {
  ReplicationRequest,
  ReplicationResponse,
  ReplicaIdentity,
  ISRState,
  validateReplicationRequest,
  validateReplicationResponse,
  validateReplicaIdentity,
  validateISRState,
  ReplicationError,
  REPLICATION_ERROR_CODES,
} from '../../../src/replication/replication-protocol';

describe('Replication Protocol', () => {
  describe('validateReplicationRequest', () => {
    it('should validate FETCH request', () => {
      const request: ReplicationRequest = {
        type: 'FETCH',
        correlationId: 1,
        replicaId: 1,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: 1024 * 1024,
        timestamp: Date.now(),
      };
      expect(validateReplicationRequest(request)).toBe(true);
    });

    it('should validate APPEND request', () => {
      const request: ReplicationRequest = {
        type: 'APPEND',
        correlationId: 2,
        replicaId: 1,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: 1024 * 1024,
        timestamp: Date.now(),
      };
      expect(validateReplicationRequest(request)).toBe(true);
    });

    it('should validate TRUNCATE request', () => {
      const request: ReplicationRequest = {
        type: 'TRUNCATE',
        correlationId: 3,
        replicaId: 1,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 100,
        maxBytes: 0,
        timestamp: Date.now(),
      };
      expect(validateReplicationRequest(request)).toBe(true);
    });

    it('should validate SYNC_OFFSET request', () => {
      const request: ReplicationRequest = {
        type: 'SYNC_OFFSET',
        correlationId: 4,
        replicaId: 1,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 50,
        maxBytes: 0,
        timestamp: Date.now(),
      };
      expect(validateReplicationRequest(request)).toBe(true);
    });

    it('should reject invalid type', () => {
      const request = {
        type: 'INVALID' as any,
        correlationId: 1,
        replicaId: 1,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: 1024,
        timestamp: Date.now(),
      };
      expect(validateReplicationRequest(request)).toBe(false);
    });

    it('should reject negative correlationId', () => {
      const request = {
        type: 'FETCH' as const,
        correlationId: -1,
        replicaId: 1,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: 1024,
        timestamp: Date.now(),
      };
      expect(validateReplicationRequest(request)).toBe(false);
    });

    it('should reject negative maxBytes', () => {
      const request = {
        type: 'FETCH' as const,
        correlationId: 1,
        replicaId: 1,
        leaderEpoch: 0,
        topicName: 'test-topic',
        partitionId: 0,
        fromOffset: 0,
        maxBytes: -1,
        timestamp: Date.now(),
      };
      expect(validateReplicationRequest(request)).toBe(false);
    });

    it('should reject null request', () => {
      expect(validateReplicationRequest(null as any)).toBe(false);
    });
  });

  describe('validateReplicationResponse', () => {
    it('should validate SUCCESS response', () => {
      const response: ReplicationResponse = {
        correlationId: 1,
        status: 'SUCCESS',
        leaderEpoch: 0,
        highWatermark: 100,
        endOffset: 150,
        timestamp: Date.now(),
      };
      expect(validateReplicationResponse(response)).toBe(true);
    });

    it('should validate FAILURE response', () => {
      const response: ReplicationResponse = {
        correlationId: 2,
        status: 'FAILURE',
        leaderEpoch: 0,
        highWatermark: 0,
        endOffset: 0,
        timestamp: Date.now(),
        error: 'Some error',
      };
      expect(validateReplicationResponse(response)).toBe(true);
    });

    it('should validate NOT_LEADER response', () => {
      const response: ReplicationResponse = {
        correlationId: 3,
        status: 'NOT_LEADER',
        leaderEpoch: 0,
        highWatermark: 0,
        endOffset: 0,
        timestamp: Date.now(),
      };
      expect(validateReplicationResponse(response)).toBe(true);
    });

    it('should validate STALE_EPOCH response', () => {
      const response: ReplicationResponse = {
        correlationId: 4,
        status: 'STALE_EPOCH',
        leaderEpoch: 1,
        highWatermark: 0,
        endOffset: 0,
        timestamp: Date.now(),
      };
      expect(validateReplicationResponse(response)).toBe(true);
    });

    it('should reject invalid status', () => {
      const response = {
        correlationId: 1,
        status: 'INVALID' as any,
        leaderEpoch: 0,
        highWatermark: 100,
        endOffset: 150,
        timestamp: Date.now(),
      };
      expect(validateReplicationResponse(response)).toBe(false);
    });

    it('should reject negative offsets', () => {
      const response = {
        correlationId: 1,
        status: 'SUCCESS' as const,
        leaderEpoch: 0,
        highWatermark: -1,
        endOffset: 150,
        timestamp: Date.now(),
      };
      expect(validateReplicationResponse(response)).toBe(false);
    });
  });

  describe('validateReplicaIdentity', () => {
    it('should validate replica identity', () => {
      const replica: ReplicaIdentity = {
        brokerId: 1,
        host: 'localhost',
        port: 9092,
      };
      expect(validateReplicaIdentity(replica)).toBe(true);
    });

    it('should validate replica with IP', () => {
      const replica: ReplicaIdentity = {
        brokerId: 2,
        host: '192.168.1.1',
        port: 9093,
      };
      expect(validateReplicaIdentity(replica)).toBe(true);
    });

    it('should reject invalid brokerId', () => {
      const replica = {
        brokerId: -1,
        host: 'localhost',
        port: 9092,
      };
      expect(validateReplicaIdentity(replica)).toBe(false);
    });

    it('should reject invalid port', () => {
      const replica = {
        brokerId: 1,
        host: 'localhost',
        port: 70000,
      };
      expect(validateReplicaIdentity(replica)).toBe(false);
    });

    it('should reject empty host', () => {
      const replica = {
        brokerId: 1,
        host: '',
        port: 9092,
      };
      expect(validateReplicaIdentity(replica)).toBe(false);
    });
  });

  describe('validateISRState', () => {
    it('should validate valid ISR state', () => {
      const isr: ISRState = {
        topicName: 'test-topic',
        partitionId: 0,
        leader: 1,
        replicas: [1, 2, 3],
        isr: [1, 2],
        leaderEpoch: 0,
        lastUpdatedAt: Date.now(),
      };
      expect(validateISRState(isr)).toBe(true);
    });

    it('should reject ISR not subset of replicas', () => {
      const isr = {
        topicName: 'test-topic',
        partitionId: 0,
        leader: 1,
        replicas: [1, 2],
        isr: [1, 2, 3], // 3 not in replicas
        leaderEpoch: 0,
        lastUpdatedAt: Date.now(),
      };
      expect(validateISRState(isr)).toBe(false);
    });

    it('should reject leader not in replicas', () => {
      const isr = {
        topicName: 'test-topic',
        partitionId: 0,
        leader: 5, // Not in replicas
        replicas: [1, 2, 3],
        isr: [1, 2],
        leaderEpoch: 0,
        lastUpdatedAt: Date.now(),
      };
      expect(validateISRState(isr)).toBe(false);
    });

    it('should reject empty topicName', () => {
      const isr = {
        topicName: '',
        partitionId: 0,
        leader: 1,
        replicas: [1, 2, 3],
        isr: [1, 2],
        leaderEpoch: 0,
        lastUpdatedAt: Date.now(),
      };
      expect(validateISRState(isr)).toBe(false);
    });
  });

  describe('ReplicationError', () => {
    it('should create error with message and code', () => {
      const error = new ReplicationError('Test error', REPLICATION_ERROR_CODES.NOT_LEADER);
      expect(error.message).toBe('Test error');
      expect(error.code).toBe(REPLICATION_ERROR_CODES.NOT_LEADER);
      expect(error.name).toBe('ReplicationError');
    });

    it('should create error with context', () => {
      const context = { replicaId: 1, partitionId: 0 };
      const error = new ReplicationError('Replica error', REPLICATION_ERROR_CODES.NOT_REPLICA, context);
      expect(error.context).toEqual(context);
    });

    it('should be instanceof Error', () => {
      const error = new ReplicationError('Test', REPLICATION_ERROR_CODES.UNKNOWN_ERROR);
      expect(error).toBeInstanceOf(Error);
    });
  });

  describe('Error Codes', () => {
    it('should have all required error codes', () => {
      expect(REPLICATION_ERROR_CODES.SUCCESS).toBe(0);
      expect(REPLICATION_ERROR_CODES.NOT_LEADER).toBe(2);
      expect(REPLICATION_ERROR_CODES.STALE_EPOCH).toBe(3);
      expect(REPLICATION_ERROR_CODES.NOT_REPLICA).toBe(4);
      expect(REPLICATION_ERROR_CODES.TIMEOUT).toBe(9);
    });
  });
});
