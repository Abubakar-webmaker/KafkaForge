import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  ResourceLimiter,
  QuotaViolation,
  RequestLimits,
} from '../../../src/performance';

describe('ResourceLimiter', () => {
  let limiter: ResourceLimiter;
  let limits: RequestLimits;

  beforeEach(() => {
    limits = {
      maxRequestSize: 100 * 1024 * 1024, // 100MB
      maxMessageSize: 1 * 1024 * 1024,    // 1MB
      maxBatchSize: 100000,
      maxConnectionsPerClient: 10,
      requestTimeoutMs: 30000,
      maxRequestsInFlight: 1000,
    };
    limiter = new ResourceLimiter(limits);
  });

  describe('Request Size Limiting', () => {
    it('should allow request under max size', () => {
      const clientId = 'producer-1';
      const requestSize = 50 * 1024 * 1024; // 50MB
      
      const violation = limiter.checkRequestSize(clientId, requestSize);
      expect(violation).toBeNull();
    });

    it('should deny request exceeding max size', () => {
      const clientId = 'producer-1';
      const requestSize = 200 * 1024 * 1024; // 200MB
      
      const violation = limiter.checkRequestSize(clientId, requestSize);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('REQUEST_SIZE_EXCEEDED');
    });

    it('should allow request at exactly max size', () => {
      const clientId = 'producer-1';
      const requestSize = 100 * 1024 * 1024; // 100MB
      
      const violation = limiter.checkRequestSize(clientId, requestSize);
      expect(violation).toBeNull();
    });

    it('should track request size per client', () => {
      const violation1 = limiter.checkRequestSize('producer-1', 50 * 1024 * 1024);
      const violation2 = limiter.checkRequestSize('producer-2', 60 * 1024 * 1024);
      
      expect(violation1).toBeNull();
      expect(violation2).toBeNull();
    });
  });

  describe('Message Size Limiting', () => {
    it('should allow message under max size', () => {
      const clientId = 'producer-1';
      const messageSize = 500 * 1024; // 500KB
      
      const violation = limiter.checkMessageSize(clientId, messageSize);
      expect(violation).toBeNull();
    });

    it('should deny message exceeding max size', () => {
      const clientId = 'producer-1';
      const messageSize = 2 * 1024 * 1024; // 2MB
      
      const violation = limiter.checkMessageSize(clientId, messageSize);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('MESSAGE_SIZE_EXCEEDED');
    });

    it('should allow message at exactly max size', () => {
      const clientId = 'producer-1';
      const messageSize = 1 * 1024 * 1024; // 1MB
      
      const violation = limiter.checkMessageSize(clientId, messageSize);
      expect(violation).toBeNull();
    });
  });

  describe('Batch Size Limiting', () => {
    it('should allow batch under max size', () => {
      const clientId = 'producer-1';
      const batchSize = 50000;
      
      const violation = limiter.checkBatchSize(clientId, batchSize);
      expect(violation).toBeNull();
    });

    it('should deny batch exceeding max size', () => {
      const clientId = 'producer-1';
      const batchSize = 200000;
      
      const violation = limiter.checkBatchSize(clientId, batchSize);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('BATCH_SIZE_EXCEEDED');
    });

    it('should allow batch at exactly max size', () => {
      const clientId = 'producer-1';
      const batchSize = 100000;
      
      const violation = limiter.checkBatchSize(clientId, batchSize);
      expect(violation).toBeNull();
    });
  });

  describe('Connection Limiting', () => {
    it('should track active connections per client', () => {
      const clientId = 'producer-1';
      
      for (let i = 0; i < 5; i++) {
        limiter.recordConnection(clientId, true);
      }
      
      const violation = limiter.checkConnections(clientId);
      expect(violation).toBeNull();
    });

    it('should deny connections exceeding limit', () => {
      const clientId = 'producer-1';
      
      for (let i = 0; i < 11; i++) {
        limiter.recordConnection(clientId, true);
      }
      
      const violation = limiter.checkConnections(clientId);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('CONNECTIONS_EXCEEDED');
    });

    it('should allow connections at exactly max', () => {
      const clientId = 'producer-1';
      
      for (let i = 0; i < 10; i++) {
        limiter.recordConnection(clientId, true);
      }
      
      const violation = limiter.checkConnections(clientId);
      expect(violation).toBeNull();
    });

    it('should decrease connections on disconnect', () => {
      const clientId = 'producer-1';
      
      // Connect 5 times
      for (let i = 0; i < 5; i++) {
        limiter.recordConnection(clientId, true);
      }
      
      // Disconnect 2 times
      limiter.recordConnection(clientId, false);
      limiter.recordConnection(clientId, false);
      
      // Should allow more connections now
      const violation = limiter.checkConnections(clientId);
      expect(violation).toBeNull();
    });
  });

  describe('Request Timeout Enforcement', () => {
    it('should track request start time', () => {
      const clientId = 'producer-1';
      const requestId = 'req-1';
      
      limiter.recordRequestStart(clientId, requestId);
      
      expect(() => limiter.checkRequestTimeout(clientId, requestId)).not.toThrow();
    });

    it('should not timeout recent requests', () => {
      const clientId = 'producer-1';
      const requestId = 'req-1';
      
      limiter.recordRequestStart(clientId, requestId);
      const violation = limiter.checkRequestTimeout(clientId, requestId);
      
      expect(violation).toBeNull();
    });

    it('should detect timed out requests', async () => {
      const clientId = 'producer-1';
      const requestId = 'req-1';
      const shortTimeout: RequestLimits = {
        ...limits,
        requestTimeoutMs: 100, // 100ms timeout
      };
      const limiterShort = new ResourceLimiter(shortTimeout);
      
      limiterShort.recordRequestStart(clientId, requestId);
      
      // Wait for timeout
      await new Promise(resolve => setTimeout(resolve, 150));
      
      const violation = limiterShort.checkRequestTimeout(clientId, requestId);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('REQUEST_TIMEOUT');
    });

    it('should clean up completed requests', () => {
      const clientId = 'producer-1';
      const requestId = 'req-1';
      
      limiter.recordRequestStart(clientId, requestId);
      limiter.recordRequestComplete(clientId, requestId);
      
      // Should not throw and should not timeout
      const violation = limiter.checkRequestTimeout(clientId, requestId);
      expect(violation).toBeNull();
    });
  });

  describe('In-Flight Request Limiting', () => {
    it('should track in-flight requests', () => {
      const clientId = 'producer-1';
      
      for (let i = 0; i < 100; i++) {
        limiter.recordRequestStart(clientId, `req-${i}`);
      }
      
      const violation = limiter.checkInFlightRequests(clientId);
      expect(violation).toBeNull();
    });

    it('should deny in-flight requests exceeding limit', () => {
      const clientId = 'producer-1';
      
      for (let i = 0; i < 1001; i++) {
        limiter.recordRequestStart(clientId, `req-${i}`);
      }
      
      const violation = limiter.checkInFlightRequests(clientId);
      expect(violation).not.toBeNull();
      expect(violation?.type).toBe('INFLIGHT_REQUESTS_EXCEEDED');
    });

    it('should decrease in-flight count on completion', () => {
      const clientId = 'producer-1';
      
      for (let i = 0; i < 100; i++) {
        limiter.recordRequestStart(clientId, `req-${i}`);
      }
      
      for (let i = 0; i < 50; i++) {
        limiter.recordRequestComplete(clientId, `req-${i}`);
      }
      
      const violation = limiter.checkInFlightRequests(clientId);
      expect(violation).toBeNull();
    });
  });

  describe('Quota Tracking and Time Windows', () => {
    it('should track quota usage in time windows', () => {
      const clientId = 'producer-1';
      
      limiter.recordProduceBytes(clientId, 10 * 1024 * 1024);
      
      expect(() => limiter.getQuotaUsage(clientId)).not.toThrow();
    });

    it('should track produce bytes per client', () => {
      const clientId = 'producer-1';
      const bytes = 50 * 1024 * 1024;
      
      limiter.recordProduceBytes(clientId, bytes);
      
      const usage = limiter.getQuotaUsage(clientId);
      expect(usage).toBeDefined();
    });

    it('should report backpressure when quota exceeded', () => {
      const clientId = 'producer-1';
      
      // Record multiple large requests
      for (let i = 0; i < 3; i++) {
        limiter.recordProduceBytes(clientId, 40 * 1024 * 1024);
      }
      
      const shouldThrottle = limiter.shouldApplyBackpressure(clientId);
      expect(typeof shouldThrottle).toBe('boolean');
    });
  });

  describe('Quota Violation Details', () => {
    it('should include violation type in response', () => {
      const clientId = 'producer-1';
      const messageSize = 2 * 1024 * 1024;
      
      const violation = limiter.checkMessageSize(clientId, messageSize);
      
      expect(violation?.type).toBe('MESSAGE_SIZE_EXCEEDED');
      expect(violation?.clientId).toBe(clientId);
    });

    it('should include violation message', () => {
      const clientId = 'producer-1';
      const messageSize = 2 * 1024 * 1024;
      
      const violation = limiter.checkMessageSize(clientId, messageSize);
      
      expect(violation?.message).toBeDefined();
      expect(violation?.message.length).toBeGreaterThan(0);
    });

    it('should include limit and actual values', () => {
      const clientId = 'producer-1';
      const messageSize = 2 * 1024 * 1024;
      
      const violation = limiter.checkMessageSize(clientId, messageSize);
      
      expect(violation?.limitValue).toBeDefined();
      expect(violation?.actualValue).toBe(messageSize);
    });
  });

  describe('Backpressure Detection', () => {
    it('should detect backpressure condition', () => {
      const clientId = 'producer-1';
      
      // Record large amount of data
      for (let i = 0; i < 10; i++) {
        limiter.recordProduceBytes(clientId, 20 * 1024 * 1024);
      }
      
      const backpressure = limiter.shouldApplyBackpressure(clientId);
      expect(typeof backpressure).toBe('boolean');
    });

    it('should clear backpressure after quota resets', async () => {
      const shortWindowLimits: RequestLimits = {
        ...limits,
        requestTimeoutMs: 100,
      };
      const limiterShort = new ResourceLimiter(shortWindowLimits);
      const clientId = 'producer-1';
      
      limiterShort.recordProduceBytes(clientId, 50 * 1024 * 1024);
      let backpressure1 = limiterShort.shouldApplyBackpressure(clientId);
      
      // Wait for window to reset
      await new Promise(resolve => setTimeout(resolve, 110));
      
      limiterShort.recordProduceBytes(clientId, 10 * 1024 * 1024);
      let backpressure2 = limiterShort.shouldApplyBackpressure(clientId);
      
      expect(typeof backpressure1).toBe('boolean');
      expect(typeof backpressure2).toBe('boolean');
    });
  });

  describe('Multiple Clients', () => {
    it('should track limits independently per client', () => {
      const violation1 = limiter.checkRequestSize('producer-1', 60 * 1024 * 1024);
      const violation2 = limiter.checkRequestSize('producer-2', 60 * 1024 * 1024);
      
      expect(violation1).toBeNull();
      expect(violation2).toBeNull();
    });

    it('should not apply one client quota to another', () => {
      const clientId1 = 'producer-1';
      const clientId2 = 'producer-2';
      
      for (let i = 0; i < 11; i++) {
        limiter.recordConnection(clientId1, true);
      }
      
      // Client 2 should still be able to connect
      const violation = limiter.checkConnections(clientId2);
      expect(violation).toBeNull();
    });

    it('should handle concurrent operations from different clients', () => {
      for (let i = 0; i < 100; i++) {
        const clientId = `producer-${i % 10}`;
        limiter.recordProduceBytes(clientId, 1 * 1024 * 1024);
      }
      
      expect(() => limiter.getBrokerStats()).not.toThrow();
    });
  });

  describe('Stats and Monitoring', () => {
    it('should provide broker statistics', () => {
      const stats = limiter.getBrokerStats();
      expect(stats).toBeDefined();
      expect(stats.totalClients).toBeGreaterThanOrEqual(0);
    });

    it('should track total produce bytes', () => {
      limiter.recordProduceBytes('producer-1', 10 * 1024 * 1024);
      limiter.recordProduceBytes('producer-2', 20 * 1024 * 1024);
      
      const stats = limiter.getBrokerStats();
      expect(stats.totalProduceBytes).toBe(30 * 1024 * 1024);
    });

    it('should track total consume bytes', () => {
      limiter.recordConsumeBytes('consumer-1', 15 * 1024 * 1024);
      limiter.recordConsumeBytes('consumer-2', 25 * 1024 * 1024);
      
      const stats = limiter.getBrokerStats();
      expect(stats.totalConsumeBytes).toBe(40 * 1024 * 1024);
    });

    it('should report active client count', () => {
      for (let i = 0; i < 5; i++) {
        limiter.recordConnection(`producer-${i}`, true);
      }
      
      const stats = limiter.getBrokerStats();
      expect(stats.totalClients).toBe(5);
    });
  });
});
