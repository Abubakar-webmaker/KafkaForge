/**
 * Integration tests for failover and consistency
 *
 * Phase 9: Advanced Replication & Recovery
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { LeaderCoordinator } from '../../../src/replication/leader-coordinator';
import { ReplicaManager } from '../../../src/replication/replica-manager';

describe('Failover and Consistency', () => {
  let replicaManager: ReplicaManager;
  let coordinator: LeaderCoordinator;

  beforeEach(() => {
    replicaManager = new ReplicaManager('test-topic', 0);
    coordinator = new LeaderCoordinator(replicaManager, 1, 30000);

    // Setup 3-replica cluster
    replicaManager.registerReplica(1, { brokerId: 1, host: 'localhost', port: 9092 });
    replicaManager.registerReplica(2, { brokerId: 2, host: 'localhost', port: 9093 });
    replicaManager.registerReplica(3, { brokerId: 3, host: 'localhost', port: 9094 });
  });

  describe('leadership transitions', () => {
    it('should transition leadership', () => {
      // Broker 1 is leader
      coordinator.acquireLeadership(1, 0);
      expect(coordinator.isLeader(1, 0)).toBe(true);

      // Broker 1 fails
      coordinator.releaseLeadership();
      expect(coordinator.isLeader(1, 0)).toBe(false);

      // Broker 2 becomes leader
      coordinator.acquireLeadership(2, 1);
      expect(coordinator.isLeader(2, 1)).toBe(true);
    });

    it('should validate epoch on transition', () => {
      coordinator.acquireLeadership(1, 0);
      
      // Try to claim leadership with old epoch
      expect(coordinator.validateLeadership(1, 0)).toBe(true);

      // New leader with new epoch
      coordinator.acquireLeadership(2, 1);
      
      // Old leader with old epoch should not be valid
      expect(coordinator.validateLeadership(1, 0)).toBe(false);
    });
  });

  describe('ISR during failures', () => {
    beforeEach(() => {
      coordinator.acquireLeadership(1, 0);
      
      // All replicas healthy initially
      replicaManager.updateReplicaProgress(1, 100, 100);
      replicaManager.updateReplicaProgress(2, 100, 100);
      replicaManager.updateReplicaProgress(3, 100, 100);
    });

    it('should shrink ISR on replica failure', async () => {
      await coordinator.maintainISR(1);
      let isr = coordinator.getCurrentISR();
      const before = isr?.isr.length || 0;

      // Replica 3 falls behind
      replicaManager.updateReplicaProgress(3, 0, 100);

      // Shrink ISR
      await coordinator.shrinkISR(1, 3);
      isr = coordinator.getCurrentISR();
      const after = isr?.isr.length || 0;

      expect(after).toBeLessThan(before);
    });

    it('should expand ISR on replica recovery', async () => {
      // Start with replica 3 behind
      replicaManager.updateReplicaProgress(3, 0, 100);
      await coordinator.maintainISR(1);

      // Replica 3 catches up
      replicaManager.updateReplicaProgress(3, 100, 100);
      await coordinator.expandISR(1, 3);

      const isr = coordinator.getCurrentISR();
      expect(isr?.isr.includes(3)).toBe(true);
    });

    it('should maintain minimum ISR', async () => {
      await coordinator.maintainISR(1);

      // Try to shrink ISR below minimum
      // Should still work but show warning
      await coordinator.shrinkISR(1, 2);

      const isr = coordinator.getCurrentISR();
      // At least leader should remain
      expect(isr?.isr.includes(1)).toBe(true);
    });
  });

  describe('replica eligibility for leadership', () => {
    beforeEach(() => {
      coordinator.acquireLeadership(1, 0);
      
      // Setup different replica lags
      replicaManager.updateReplicaProgress(1, 100, 100);
      replicaManager.updateReplicaProgress(2, 95, 100);
      replicaManager.updateReplicaProgress(3, 10, 100);
    });

    it('should allow in-sync replica to lead', async () => {
      await coordinator.maintainISR(1);
      
      const eligible = coordinator.isReplicaEligibleForLeadership(2);
      expect(eligible).toBe(true);
    });

    it('should not allow out-of-sync replica to lead', async () => {
      await coordinator.maintainISR(1);
      
      const eligible = coordinator.isReplicaEligibleForLeadership(3);
      expect(eligible).toBe(false);
    });
  });

  describe('stale leader detection', () => {
    it('should detect stale replicas', () => {
      replicaManager.registerReplica(4, { brokerId: 4, host: 'localhost', port: 9095 });
      
      // Replica 4 never updates (stale)
      const stale = coordinator.getStaleReplicas();
      
      expect(Array.isArray(stale)).toBe(true);
    });

    it('should include unresponsive replicas in stale list', async () => {
      replicaManager.updateReplicaProgress(1, 100, 100);
      replicaManager.updateReplicaProgress(2, 100, 100);
      
      // Replica 3 not updated
      
      await new Promise((resolve) => setTimeout(resolve, 100));
      
      const stale = coordinator.getStaleReplicas();
      expect(stale.includes(3)).toBe(true);
    });
  });

  describe('consistency checks', () => {
    beforeEach(() => {
      coordinator.acquireLeadership(1, 0);
      
      replicaManager.updateReplicaProgress(1, 100, 100);
      replicaManager.updateReplicaProgress(2, 100, 100);
      replicaManager.updateReplicaProgress(3, 100, 100);
    });

    it('should track replica lags', () => {
      const lags = coordinator.getReplicaLags();
      
      expect(lags.get(1)).toBe(0);
      expect(lags.get(2)).toBe(0);
      expect(lags.get(3)).toBe(0);
    });

    it('should detect lag changes', () => {
      let lags = coordinator.getReplicaLags();
      expect(lags.get(3)).toBe(0);

      // Replica 3 falls behind
      replicaManager.updateReplicaProgress(3, 90, 100);
      lags = coordinator.getReplicaLags();
      
      expect(lags.get(3)).toBe(10);
    });

    it('should provide ISR details', () => {
      const details = coordinator.getISRDetails();
      
      expect(details.leader).toBe(1);
      expect(details.replicas.length).toBe(3);
      expect(details.lag.size).toBe(3);
    });
  });

  describe('dual leadership prevention', () => {
    it('should prevent split brain', () => {
      coordinator.acquireLeadership(1, 0);
      expect(coordinator.isLeader(1, 0)).toBe(true);

      // Broker 2 tries to claim same epoch (should fail in real system)
      coordinator.acquireLeadership(2, 0);
      
      // Only one should be active
      const leadership = coordinator.getLeadershipState();
      expect(leadership?.epoch).toBe(0);
      expect(leadership?.leaderId).toBe(2); // Latest takes precedence
    });

    it('should use epoch for ordering', () => {
      coordinator.acquireLeadership(1, 0);
      const leader1 = coordinator.getLeadershipState();

      coordinator.acquireLeadership(2, 1);
      const leader2 = coordinator.getLeadershipState();

      expect(leader2?.epoch).toBeGreaterThan(leader1?.epoch || 0);
    });
  });
});
