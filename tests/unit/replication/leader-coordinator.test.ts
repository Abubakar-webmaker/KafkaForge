/**
 * Tests for LeaderCoordinator
 *
 * Phase 9: Advanced Replication & Recovery
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { LeaderCoordinator } from '../../../src/replication/leader-coordinator';
import { ReplicaManager } from '../../../src/replication/replica-manager';

describe('LeaderCoordinator', () => {
  let replicaManager: ReplicaManager;
  let coordinator: LeaderCoordinator;

  beforeEach(() => {
    replicaManager = new ReplicaManager('test-topic', 0);
    coordinator = new LeaderCoordinator(replicaManager, 1, 30000);

    // Register replicas
    replicaManager.registerReplica(1, { brokerId: 1, host: 'localhost', port: 9092 });
    replicaManager.registerReplica(2, { brokerId: 2, host: 'localhost', port: 9093 });
    replicaManager.registerReplica(3, { brokerId: 3, host: 'localhost', port: 9094 });
  });

  describe('leadership', () => {
    it('should acquire leadership', () => {
      coordinator.acquireLeadership(1, 0);
      expect(coordinator.isLeader(1, 0)).toBe(true);
    });

    it('should validate leadership', () => {
      coordinator.acquireLeadership(1, 0);
      expect(coordinator.validateLeadership(1, 0)).toBe(true);
    });

    it('should reject wrong leader', () => {
      coordinator.acquireLeadership(1, 0);
      expect(coordinator.isLeader(2, 0)).toBe(false);
    });

    it('should reject wrong epoch', () => {
      coordinator.acquireLeadership(1, 0);
      expect(coordinator.isLeader(1, 1)).toBe(false);
    });

    it('should release leadership', () => {
      coordinator.acquireLeadership(1, 0);
      coordinator.releaseLeadership();
      expect(coordinator.validateLeadership(1, 0)).toBe(false);
    });
  });

  describe('ISR management', () => {
    beforeEach(() => {
      coordinator.acquireLeadership(1, 0);
      
      // Set up replica progress
      replicaManager.updateReplicaProgress(1, 100, 100);
      replicaManager.updateReplicaProgress(2, 95, 100);
      replicaManager.updateReplicaProgress(3, 50, 100);
    });

    it('should maintain ISR', async () => {
      const isr = await coordinator.maintainISR(1);
      expect(isr.isr.includes(1)).toBe(true);
      expect(isr.isr.includes(2)).toBe(true);
    });

    it('should expand ISR', async () => {
      const isr = await coordinator.maintainISR(1);
      const before = isr.isr.length;

      // Make replica 3 healthy
      replicaManager.updateReplicaProgress(3, 95, 100);
      await coordinator.expandISR(1, 3);

      const after = coordinator.getCurrentISR();
      expect(after?.isr.length).toBeGreaterThanOrEqual(before);
    });

    it('should shrink ISR', async () => {
      await coordinator.maintainISR(1);
      const before = coordinator.getCurrentISR();

      await coordinator.shrinkISR(1, 2);

      const after = coordinator.getCurrentISR();
      expect(after?.isr.includes(2)).toBe(false);
    });

    it('should not remove leader from ISR', async () => {
      await coordinator.maintainISR(1);
      
      expect(() => coordinator.shrinkISR(1, 1)).rejects.toThrow();
    });
  });

  describe('replica eligibility', () => {
    beforeEach(() => {
      coordinator.acquireLeadership(1, 0);
      
      replicaManager.updateReplicaProgress(1, 100, 100);
      replicaManager.updateReplicaProgress(2, 95, 100);
      replicaManager.advanceEpoch(1, 0);
    });

    it('should check replica eligibility for leadership', async () => {
      await coordinator.maintainISR(1);
      
      const eligible = coordinator.isReplicaEligibleForLeadership(2);
      expect(eligible).toBe(true);
    });

    it('should detect stale replicas', () => {
      const stale = coordinator.getStaleReplicas();
      expect(Array.isArray(stale)).toBe(true);
    });
  });

  describe('replica lags', () => {
    beforeEach(() => {
      coordinator.acquireLeadership(1, 0);
      
      replicaManager.updateReplicaProgress(1, 100, 100);
      replicaManager.updateReplicaProgress(2, 80, 100);
      replicaManager.updateReplicaProgress(3, 60, 100);
    });

    it('should get replica lags', () => {
      const lags = coordinator.getReplicaLags();
      
      expect(lags.get(1)).toBe(0);
      expect(lags.get(2)).toBe(20);
      expect(lags.get(3)).toBe(40);
    });

    it('should get ISR details', () => {
      const details = coordinator.getISRDetails();
      
      expect(details.leader).toBe(1);
      expect(details.replicas.length).toBe(3);
      expect(details.lag.size).toBe(3);
    });
  });

  describe('error handling', () => {
    it('should not maintain ISR without leadership', async () => {
      expect(() => coordinator.maintainISR(1)).rejects.toThrow();
    });

    it('should not expand ISR without leadership', async () => {
      expect(() => coordinator.expandISR(1, 2)).rejects.toThrow();
    });

    it('should not shrink ISR without leadership', async () => {
      expect(() => coordinator.shrinkISR(1, 2)).rejects.toThrow();
    });
  });

  describe('ISR history', () => {
    beforeEach(() => {
      coordinator.acquireLeadership(1, 0);
    });

    it('should track ISR history', async () => {
      replicaManager.updateReplicaProgress(1, 100, 100);
      replicaManager.updateReplicaProgress(2, 95, 100);
      
      await coordinator.maintainISR(1);
      const history = coordinator.getISRHistory();
      
      expect(history.length).toBeGreaterThan(0);
    });
  });
});
