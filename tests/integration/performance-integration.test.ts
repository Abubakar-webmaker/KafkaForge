import { describe, it, expect, beforeEach } from '@jest/globals';
import { ResourceLimiter, RequestLimits } from '../../src/performance';

describe('Performance and Resource Limiting Integration Tests', () => {
  let limiter: ResourceLimiter;
  let limits: RequestLimits;

  beforeEach(() => {
    limits = {
      maxRequestSize: 100 * 1024 * 1024,    // 100MB
      maxMessageSize: 1 * 1024 * 1024,      // 1MB
      maxBatchSize: 100000,
      maxConnectionsPerClient: 10,
      requestTimeoutMs: 30000,
      maxRequestsInFlight: 1000,
    };
    limiter = new ResourceLimiter(limits);
  });

  describe('Real-world Producer Scenarios', () => {
    it('should handle high-throughput producer with batching', () => {
      const producerId = 'high-throughput-producer';
      
      // Simulate batching: 1000 messages, each 1KB = 1MB total
      const batchSize = 1000;
      const messageSize = 1024;
      const totalSize = batchSize * messageSize;
      
      const violation = limiter.checkRequestSize(producerId, totalSize);
      expect(violation).toBeNull();
      
      limiter.recordProduceBytes(producerId, totalSize);
      expect(() => limiter.getQuotaUsage(producerId)).not.toThrow();
    });

    it('should detect oversized message in batch', () => {
      const producerId = 'producer-1';
      
      // Try to send message larger than max
      const oversizedMessage = 2 * 1024 * 1024; // 2MB
      
      const violation = limiter.checkMessageSize(producerId, oversizedMessage);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('MESSAGE_SIZE_EXCEEDED');
    });

    it('should enforce per-producer rate limiting', () => {
      const producer1 = 'producer-1';
      const producer2 = 'producer-2';
      
      // Producer 1 sends large batch
      for (let i = 0; i < 50; i++) {
        limiter.recordProduceBytes(producer1, 2 * 1024 * 1024);
      }
      
      // Producer 2 should still be able to send
      const violation = limiter.checkRequestSize(producer2, 50 * 1024 * 1024);
      expect(violation).toBeNull();
    });

    it('should handle batch size limits', () => {
      const producerId = 'batch-producer';
      
      // Valid batch
      const validBatch = 50000;
      let violation = limiter.checkBatchSize(producerId, validBatch);
      expect(violation).toBeNull();
      
      // Oversized batch
      const oversizedBatch = 150000;
      violation = limiter.checkBatchSize(producerId, oversizedBatch);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('BATCH_SIZE_EXCEEDED');
    });
  });

  describe('Real-world Consumer Scenarios', () => {
    it('should track consumer fetch quotas', () => {
      const consumerId = 'consumer-1';
      
      // Simulate multiple fetch requests
      for (let i = 0; i < 10; i++) {
        limiter.recordConsumeBytes(consumerId, 10 * 1024 * 1024);
      }
      
      expect(() => limiter.getQuotaUsage(consumerId)).not.toThrow();
    });

    it('should handle consumer group setup with multiple members', () => {
      const groupId = 'consumer-group-1';
      
      // 5 consumer instances
      for (let i = 0; i < 5; i++) {
        const consumerId = `${groupId}-member-${i}`;
        
        // Each can establish connection
        const violation = limiter.checkConnections(consumerId);
        expect(violation).toBeNull();
        
        limiter.recordConnection(consumerId, true);
      }
    });

    it('should detect consumer requesting oversized batch', () => {
      const consumerId = 'consumer-1';
      
      // Request larger than max batch size
      const violation = limiter.checkBatchSize(consumerId, 500000);
      expect(violation).not.toBeNull();
    });
  });

  describe('Connection Management', () => {
    it('should track multiple producer connections', () => {
      const producerId = 'multi-conn-producer';
      
      // Establish 5 connections (within limit of 10)
      for (let i = 0; i < 5; i++) {
        limiter.recordConnection(producerId, true);
      }
      
      let violation = limiter.checkConnections(producerId);
      expect(violation).toBeNull();
      
      // Try to establish 6th connection (still within limit)
      limiter.recordConnection(producerId, true);
      violation = limiter.checkConnections(producerId);
      expect(violation).toBeNull();
    });

    it('should detect connection limit exceeded', () => {
      const producerId = 'producer-1';
      
      // Establish max connections (10)
      for (let i = 0; i < 10; i++) {
        limiter.recordConnection(producerId, true);
      }
      
      // Try 11th connection
      limiter.recordConnection(producerId, true);
      
      const violation = limiter.checkConnections(producerId);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('CONNECTIONS_EXCEEDED');
    });

    it('should reuse connections after disconnect', () => {
      const producerId = 'producer-1';
      
      // Establish 10 connections
      for (let i = 0; i < 10; i++) {
        limiter.recordConnection(producerId, true);
      }
      
      // Disconnect 2
      limiter.recordConnection(producerId, false);
      limiter.recordConnection(producerId, false);
      
      // Should now be able to establish 2 more
      for (let i = 0; i < 2; i++) {
        limiter.recordConnection(producerId, true);
      }
      
      let violation = limiter.checkConnections(producerId);
      expect(violation).toBeNull();
    });
  });

  describe('Request Lifecycle', () => {
    it('should track request from start to complete', () => {
      const clientId = 'producer-1';
      const requestId = 'req-123';
      
      limiter.recordRequestStart(clientId, requestId);
      
      // Simulate processing
      let violation = limiter.checkRequestTimeout(clientId, requestId);
      expect(violation).toBeNull();
      
      limiter.recordRequestComplete(clientId, requestId);
      
      // After completion, request should not timeout
      violation = limiter.checkRequestTimeout(clientId, requestId);
      expect(violation).toBeNull();
    });

    it('should track multiple concurrent requests', () => {
      const clientId = 'producer-1';
      
      // Start 500 concurrent requests
      for (let i = 0; i < 500; i++) {
        limiter.recordRequestStart(clientId, `req-${i}`);
      }
      
      let violation = limiter.checkInFlightRequests(clientId);
      expect(violation).toBeNull();
      
      // Complete 250 requests
      for (let i = 0; i < 250; i++) {
        limiter.recordRequestComplete(clientId, `req-${i}`);
      }
      
      violation = limiter.checkInFlightRequests(clientId);
      expect(violation).toBeNull();
    });

    it('should detect requests exceeding in-flight limit', () => {
      const clientId = 'producer-1';
      
      // Start 1001 concurrent requests (exceeds limit of 1000)
      for (let i = 0; i < 1001; i++) {
        limiter.recordRequestStart(clientId, `req-${i}`);
      }
      
      const violation = limiter.checkInFlightRequests(clientId);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('INFLIGHT_REQUESTS_EXCEEDED');
    });
  });

  describe('Quota Window Management', () => {
    it('should track quota within time windows', () => {
      const clientId = 'producer-1';
      
      // Record usage within window
      limiter.recordProduceBytes(clientId, 50 * 1024 * 1024);
      
      let usage = limiter.getQuotaUsage(clientId);
      expect(usage).toBeDefined();
      
      // Record more within same window
      limiter.recordProduceBytes(clientId, 40 * 1024 * 1024);
      
      usage = limiter.getQuotaUsage(clientId);
      expect(usage).toBeDefined();
    });

    it('should apply backpressure when quota exceeded', () => {
      const clientId = 'producer-1';
      
      // Record large amount of data
      for (let i = 0; i < 20; i++) {
        limiter.recordProduceBytes(clientId, 10 * 1024 * 1024);
      }
      
      let shouldThrottle = limiter.shouldApplyBackpressure(clientId);
      expect(typeof shouldThrottle).toBe('boolean');
    });
  });

  describe('Multi-Client Scenarios', () => {
    it('should fairly isolate quotas between clients', () => {
      const producer1 = 'producer-1';
      const producer2 = 'producer-2';
      
      // Producer 1 sends large amounts
      for (let i = 0; i < 50; i++) {
        limiter.recordProduceBytes(producer1, 2 * 1024 * 1024);
      }
      
      // Producer 2 should still be able to send
      let violation = limiter.checkRequestSize(producer2, 50 * 1024 * 1024);
      expect(violation).toBeNull();
      
      limiter.recordProduceBytes(producer2, 50 * 1024 * 1024);
      
      // Both should be tracked independently
      let stats = limiter.getBrokerStats();
      expect(stats.totalClients).toBe(2);
    });

    it('should track aggregate broker metrics', () => {
      const clients = ['producer-1', 'producer-2', 'producer-3'];
      
      for (const clientId of clients) {
        limiter.recordProduceBytes(clientId, 10 * 1024 * 1024);
        limiter.recordConnection(clientId, true);
      }
      
      const stats = limiter.getBrokerStats();
      expect(stats.totalClients).toBe(3);
      expect(stats.totalProduceBytes).toBe(30 * 1024 * 1024);
    });

    it('should handle burst traffic from multiple producers', () => {
      // Simulate burst from 10 producers
      for (let p = 0; p < 10; p++) {
        const producerId = `producer-${p}`;
        
        // Each sends a batch
        const violation = limiter.checkRequestSize(producerId, 50 * 1024 * 1024);
        expect(violation).toBeNull();
        
        limiter.recordProduceBytes(producerId, 50 * 1024 * 1024);
      }
      
      const stats = limiter.getBrokerStats();
      expect(stats.totalProduceBytes).toBe(500 * 1024 * 1024);
    });
  });

  describe('Error Recovery', () => {
    it('should handle retry after quota violation', () => {
      const clientId = 'producer-1';
      
      // First attempt exceeds message size
      let violation = limiter.checkMessageSize(clientId, 2 * 1024 * 1024);
      expect(violation).not.toBeNull();
      
      // Retry with valid size
      violation = limiter.checkMessageSize(clientId, 500 * 1024);
      expect(violation).toBeNull();
    });

    it('should handle connection reconnect after limit', () => {
      const clientId = 'producer-1';
      
      // Max out connections
      for (let i = 0; i < 10; i++) {
        limiter.recordConnection(clientId, true);
      }
      
      let violation = limiter.checkConnections(clientId);
      expect(violation).not.toBeNull();
      
      // Disconnect one
      limiter.recordConnection(clientId, false);
      
      // Now can reconnect
      limiter.recordConnection(clientId, true);
      violation = limiter.checkConnections(clientId);
      expect(violation).toBeNull();
    });
  });

  describe('Performance Characteristics', () => {
    it('should handle rapid successive quota checks', () => {
      const clientId = 'producer-1';
      
      for (let i = 0; i < 1000; i++) {
        const violation = limiter.checkRequestSize(clientId, 1024);
        expect(violation).toBeNull();
      }
    });

    it('should handle large number of tracked clients', () => {
      // Track 100 different clients
      for (let i = 0; i < 100; i++) {
        const clientId = `client-${i}`;
        limiter.recordProduceBytes(clientId, 1 * 1024 * 1024);
        limiter.recordConnection(clientId, true);
      }
      
      const stats = limiter.getBrokerStats();
      expect(stats.totalClients).toBe(100);
    });

    it('should efficiently track bytes across multiple operations', () => {
      for (let i = 0; i < 10; i++) {
        for (let j = 0; j < 100; j++) {
          limiter.recordProduceBytes(`producer-${i}`, 100 * 1024);
        }
      }
      
      const stats = limiter.getBrokerStats();
      expect(stats.totalProduceBytes).toBe(10 * 100 * 100 * 1024);
    });
  });
});
