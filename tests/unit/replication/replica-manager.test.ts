/**
 * Tests for ReplicaManager
 *
 * Phase 9: Advanced Replication & Recovery
 */

import { describe, it, expect } from 'vitest';
import { ReplicaManager } from '../../../src/replication/replica-manager';
import { ReplicaIdentity } from '../../../src/replication/replication-protocol';

describe('ReplicaManager', () => {
  let manager: ReplicaManager;

  beforeEach(() => {
    manager = new ReplicaManager('test-topic', 0);
  });

  describe('registerReplica', () => {
    it('should register replica', () => {
      const replica: ReplicaIdentity = {
        brokerId: 1,
        host: 'localhost',
        port: 9092,
      };

      manager.registerReplica(1, replica);
      expect(manager.getReplicaCount()).toBe(1);
    });

    it('should register multiple replicas', () => {
      const replicas: ReplicaIdentity[] = [
        { brokerId: 1, host: 'localhost', port: 9092 },
        { brokerId: 2, host: 'localhost', port: 9093 },
        { brokerId: 3, host: 'localhost', port: 9094 },
      ];

      replicas.forEach((r, i) => manager.registerReplica(i + 1, r));
      expect(manager.getReplicaCount()).toBe(3);
    });

    it('should reject invalid replica', () => {
      const invalid = { brokerId: -1, host: '', port: -1 };
      expect(() => manager.registerReplica(1, invalid as any)).toThrow();
    });
  });

  describe('progress tracking', () => {
    beforeEach(() => {
      manager.registerReplica(1, { brokerId: 1, host: 'localhost', port: 9092 });
      manager.registerReplica(2, { brokerId: 2, host: 'localhost', port: 9093 });
    });

    it('should update replica progress', () => {
      manager.updateReplicaProgress(1, 100, 200);
      const progress = manager.getReplicaProgress(1);

      expect(progress?.logEndOffset).toBe(100);
      expect(progress?.lag).toBe(100);
    });

    it('should track replica state', () => {
      manager.updateReplicaProgress(1, 199, 200);
      const progress = manager.getReplicaProgress(1);

      expect(progress?.state).toBe('LAGGING');
    });

    it('should mark healthy when no lag', () => {
      manager.updateReplicaProgress(1, 100, 100);
      const progress = manager.getReplicaProgress(1);

      expect(progress?.state).toBe('HEALTHY');
    });
  });

  describe('ISR calculation', () => {
    beforeEach(() => {
      manager.registerReplica(1, { brokerId: 1, host: 'localhost', port: 9092 });
      manager.registerReplica(2, { brokerId: 2, host: 'localhost', port: 9093 });
      manager.registerReplica(3, { brokerId: 3, host: 'localhost', port: 9094 });
    });

    it('should calculate ISR with leader', () => {
      manager.updateReplicaProgress(1, 100, 100);
      manager.updateReplicaProgress(2, 100, 100);
      manager.updateReplicaProgress(3, 90, 100);

      const isr = manager.calculateISR(1);
      expect(isr.includes(1)).toBe(true);
      expect(isr.includes(2)).toBe(true);
    });

    it('should include healthy replicas', () => {
      manager.updateReplicaProgress(1, 100, 100);
      manager.updateReplicaProgress(2, 95, 100);

      const isr = manager.calculateISR(1);
      expect(isr.includes(2)).toBe(true);
    });

    it('should exclude unhealthy replicas', () => {
      manager.updateReplicaProgress(1, 100, 100);
      manager.updateReplicaProgress(2, 0, 100);

      const isr = manager.calculateISR(1);
      expect(isr.includes(2)).toBe(false);
    });
  });

  describe('epoch management', () => {
    it('should advance epoch', () => {
      expect(manager.getCurrentEpoch()).toBe(0);
      manager.advanceEpoch(1, 0);
      expect(manager.getCurrentEpoch()).toBe(1);
    });

    it('should track epoch history', () => {
      manager.advanceEpoch(1, 0);
      manager.advanceEpoch(2, 100);

      const history = manager.getEpochHistory();
      expect(history.length).toBe(2);
      expect(history[0].leaderId).toBe(1);
      expect(history[1].leaderId).toBe(2);
    });
  });

  describe('lag calculation', () => {
    beforeEach(() => {
      manager.registerReplica(1, { brokerId: 1, host: 'localhost', port: 9092 });
      manager.registerReplica(2, { brokerId: 2, host: 'localhost', port: 9093 });
      manager.registerReplica(3, { brokerId: 3, host: 'localhost', port: 9094 });
    });

    it('should calculate average lag', () => {
      manager.updateReplicaProgress(1, 100, 100);
      manager.updateReplicaProgress(2, 50, 100);
      manager.updateReplicaProgress(3, 75, 100);

      const avgLag = manager.getAverageLag();
      expect(avgLag).toBe(25); // (0 + 50 + 25) / 3 = 25
    });

    it('should calculate max lag', () => {
      manager.updateReplicaProgress(1, 100, 100);
      manager.updateReplicaProgress(2, 50, 100);

      const maxLag = manager.getMaxLag();
      expect(maxLag).toBe(50);
    });
  });

  describe('stale detection', () => {
    beforeEach(() => {
      manager.registerReplica(1, { brokerId: 1, host: 'localhost', port: 9092 });
      manager.registerReplica(2, { brokerId: 2, host: 'localhost', port: 9093 });
    });

    it('should detect stale replicas', async () => {
      manager.updateReplicaProgress(1, 100, 100);
      
      await new Promise((resolve) => setTimeout(resolve, 50));
      
      const stale = manager.getStaleReplicas(10);
      expect(stale.includes(2)).toBe(true); // Replica 2 never updated
    });
  });
});
