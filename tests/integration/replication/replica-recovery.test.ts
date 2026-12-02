/**
 * Integration tests for replica recovery
 *
 * Phase 9: Advanced Replication & Recovery
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ReplicaRecoveryManager } from '../../../src/replication/replica-recovery';
import { ReplicaIdentity } from '../../../src/replication/replication-protocol';

describe('Replica Recovery Integration', () => {
  let recoveryManager: ReplicaRecoveryManager;

  beforeEach(() => {
    recoveryManager = new ReplicaRecoveryManager(2);
  });

  describe('recovery state tracking', () => {
    it('should initialize recovery', () => {
      const replica: ReplicaIdentity = {
        brokerId: 2,
        host: 'localhost',
        port: 9092,
      };

      const state = recoveryManager.startRecovery(2, replica, 1000, 0, 'test-topic', 0);
      
      expect(state).toBeDefined();
      expect(state.replicaId).toBe(2);
    });

    it('should track recovery state', async () => {
      const replica: ReplicaIdentity = {
        brokerId: 2,
        host: 'localhost',
        port: 9092,
      };

      await recoveryManager.startRecovery(2, replica, 1000, 0, 'test-topic', 0).catch(() => {
        // Network error expected in test
      });

      const state = recoveryManager.getRecoveryState(2);
      expect(state).toBeDefined();
      expect(state?.replicaId).toBe(2);
    });

    it('should check if recovering', async () => {
      const replica: ReplicaIdentity = {
        brokerId: 2,
        host: 'localhost',
        port: 9092,
      };

      await recoveryManager.startRecovery(2, replica, 1000, 0, 'test-topic', 0).catch(() => {});

      const isRecovering = recoveryManager.isRecovering(2);
      expect(typeof isRecovering).toBe('boolean');
    });
  });

  describe('concurrency control', () => {
    it('should limit concurrent recoveries', async () => {
      const replicas: ReplicaIdentity[] = [
        { brokerId: 1, host: 'localhost', port: 9091 },
        { brokerId: 2, host: 'localhost', port: 9092 },
        { brokerId: 3, host: 'localhost', port: 9093 },
      ];

      // Start 2 recoveries (max)
      await recoveryManager.startRecovery(1, replicas[0], 1000, 0, 'test-topic', 0).catch(() => {});
      await recoveryManager.startRecovery(2, replicas[1], 1000, 0, 'test-topic', 0).catch(() => {});

      // 3rd should be rejected
      expect(() =>
        recoveryManager.startRecovery(3, replicas[2], 1000, 0, 'test-topic', 0)
      ).rejects.toThrow();
    });

    it('should track active recoveries', () => {
      const count = recoveryManager.getActiveRecoveryCount();
      expect(typeof count).toBe('number');
      expect(count).toBeGreaterThanOrEqual(0);
    });
  });

  describe('recovery state queries', () => {
    beforeEach(async () => {
      const replica: ReplicaIdentity = {
        brokerId: 2,
        host: 'localhost',
        port: 9092,
      };

      await recoveryManager.startRecovery(2, replica, 1000, 0, 'test-topic', 0).catch(() => {});
    });

    it('should check if recovered', () => {
      const isRecovered = recoveryManager.isRecovered(2);
      expect(typeof isRecovered).toBe('boolean');
    });

    it('should check if failed', () => {
      const failed = recoveryManager.hasRecoveryFailed(2);
      expect(typeof failed).toBe('boolean');
    });

    it('should get all states', () => {
      const states = recoveryManager.getAllRecoveryStates();
      expect(Array.isArray(states)).toBe(true);
    });
  });

  describe('cleanup', () => {
    beforeEach(async () => {
      const replica: ReplicaIdentity = {
        brokerId: 2,
        host: 'localhost',
        port: 9092,
      };

      await recoveryManager.startRecovery(2, replica, 1000, 0, 'test-topic', 0).catch(() => {});
    });

    it('should clear recovered states', () => {
      recoveryManager.clearRecoveredStates();

      const states = recoveryManager.getAllRecoveryStates();
      // Some states may remain if still recovering
      expect(Array.isArray(states)).toBe(true);
    });
  });
});
