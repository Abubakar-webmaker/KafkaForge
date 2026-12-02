/**
 * Integration tests for concurrent replication
 *
 * Phase 9: Advanced Replication & Recovery
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ReplicaManager } from '../../../src/replication/replica-manager';
import { LeaderCoordinator } from '../../../src/replication/leader-coordinator';

describe('Concurrent Replication', () => {
  let replicaManager: ReplicaManager;
  let coordinator: LeaderCoordinator;

  beforeEach(() => {
    replicaManager = new ReplicaManager('test-topic', 0);
    coordinator = new LeaderCoordinator(replicaManager, 1, 30000);

    // Large cluster
    for (let i = 1; i <= 10; i++) {
      replicaManager.registerReplica(i, {
        brokerId: i,
        host: `broker-${i}`,
        port: 9090 + i,
      });
    }
  });

  describe('concurrent progress updates', () => {
    it('should handle concurrent replica progress updates', () => {
      coordinator.acquireLeadership(1, 0);

      const updates: Promise<void>[] = [];

      for (let i = 1; i <= 10; i++) {
        updates.push(
          new Promise((resolve) => {
            setTimeout(() => {
              replicaManager.updateReplicaProgress(i, 100 - i, 100);
              resolve();
            }, Math.random() * 10);
          })
        );
      }

      return Promise.all(updates).then(() => {
        const lags = coordinator.getReplicaLags();
        expect(lags.size).toBe(10);
      });
    });

    it('should maintain consistency during concurrent updates', async () => {
      coordinator.acquireLeadership(1, 0);

      // Rapid concurrent updates
      await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          new Promise((resolve) => {
            setImmediate(() => {
              replicaManager.updateReplicaProgress((i % 10) + 1, 100 - (i % 100), 100);
              resolve(undefined);
            });
          })
        )
      );

      const isr = await coordinator.maintainISR(1);
      expect(isr.isr.includes(1)).toBe(true);
    });
  });

  describe('concurrent ISR management', () => {
    beforeEach(() => {
      coordinator.acquireLeadership(1, 0);
      
      for (let i = 1; i <= 10; i++) {
        replicaManager.updateReplicaProgress(i, 95 + (i % 5), 100);
      }
    });

    it('should handle concurrent ISR operations', async () => {
      await coordinator.maintainISR(1);

      const operations = [];

      // Expand operations
      operations.push(
        (async () => {
          try {
            await coordinator.expandISR(1, 5);
          } catch (e) {
            // Ignore
          }
        })()
      );

      // Shrink operations
      operations.push(
        (async () => {
          try {
            await coordinator.shrinkISR(1, 2);
          } catch (e) {
            // Ignore
          }
        })()
      );

      await Promise.all(operations);

      const isr = coordinator.getCurrentISR();
      expect(isr).toBeDefined();
    });
  });

  describe('stress testing', () => {
    it('should handle high-frequency updates', async () => {
      coordinator.acquireLeadership(1, 0);

      let errorCount = 0;

      await Promise.all(
        Array.from({ length: 100 }, (_, i) =>
          new Promise((resolve) => {
            try {
              replicaManager.updateReplicaProgress((i % 10) + 1, Math.random() * 100, 100);
              coordinator.getReplicaLags();
            } catch (e) {
              errorCount++;
            }
            resolve(undefined);
          })
        )
      );

      expect(errorCount).toBe(0);
    });

    it('should track aggregate stats under load', async () => {
      coordinator.acquireLeadership(1, 0);

      for (let batch = 0; batch < 5; batch++) {
        await Promise.all(
          Array.from({ length: 20 }, (_, i) =>
            new Promise((resolve) => {
              replicaManager.updateReplicaProgress((i % 10) + 1, 50 + Math.random() * 50, 100);
              resolve(undefined);
            })
          )
        );

        const details = coordinator.getISRDetails();
        expect(details.lag.size).toBe(10);
      }
    });
  });

  describe('concurrent leadership transitions', () => {
    it('should handle rapid leadership changes', () => {
      for (let epoch = 0; epoch < 10; epoch++) {
        const leaderId = (epoch % 10) + 1;
        coordinator.acquireLeadership(leaderId, epoch);

        expect(coordinator.isLeader(leaderId, epoch)).toBe(true);
      }

      const final = coordinator.getLeadershipState();
      expect(final?.epoch).toBe(9);
    });

    it('should prevent old epochs from becoming leaders', () => {
      coordinator.acquireLeadership(1, 2);
      
      // Try to claim with old epoch
      const valid = coordinator.validateLeadership(1, 1);
      expect(valid).toBe(false);

      // Current epoch should be valid
      expect(coordinator.validateLeadership(1, 2)).toBe(true);
    });
  });

  describe('replica pool operations', () => {
    it('should track all replicas', () => {
      expect(replicaManager.getReplicaCount()).toBe(10);
    });

    it('should get progress for all replicas', () => {
      for (let i = 1; i <= 10; i++) {
        replicaManager.updateReplicaProgress(i, 100 - i, 100);
      }

      const all = replicaManager.getAllProgress();
      expect(all.length).toBe(10);
    });

    it('should detect stale replicas in large cluster', async () => {
      // Update most replicas
      for (let i = 1; i <= 8; i++) {
        replicaManager.updateReplicaProgress(i, 100, 100);
      }

      // 2 replicas never update (stale)
      await new Promise((resolve) => setTimeout(resolve, 100));

      const stale = replicaManager.getStaleReplicas(10);
      expect(stale.includes(9) || stale.includes(10)).toBe(true);
    });
  });
});
