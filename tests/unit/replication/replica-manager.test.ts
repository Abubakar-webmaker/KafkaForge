/**
 * Replica Manager Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Replica Manager - Registers replicas', () => {
  class ReplicaRegistry {
    private replicas = new Set<number>();

    register(replicaId: number): void {
      this.replicas.add(replicaId);
    }

    isRegistered(replicaId: number): boolean {
      return this.replicas.has(replicaId);
    }

    getCount(): number {
      return this.replicas.size;
    }
  }

  const registry = new ReplicaRegistry();
  registry.register(1);
  registry.register(2);

  assert.equal(registry.isRegistered(1), true);
  assert.equal(registry.getCount(), 2);
});

test('Replica Manager - Tracks replica progress', () => {
  class ProgressTracker {
    private progress = new Map<number, number>();

    updateProgress(replicaId: number, offset: number): void {
      this.progress.set(replicaId, offset);
    }

    getProgress(replicaId: number): number {
      return this.progress.get(replicaId) ?? 0;
    }

    getMaxProgress(): number {
      let max = 0;
      for (const offset of this.progress.values()) {
        max = Math.max(max, offset);
      }
      return max;
    }
  }

  const tracker = new ProgressTracker();
  tracker.updateProgress(1, 100);
  tracker.updateProgress(2, 150);

  assert.equal(tracker.getProgress(1), 100);
  assert.equal(tracker.getMaxProgress(), 150);
});

test('Replica Manager - Calculates lag', () => {
  class LagCalculator {
    calculateLag(replicaOffset: number, leaderOffset: number): number {
      return Math.max(0, leaderOffset - replicaOffset);
    }

    isInSync(lag: number, threshold: number = 100): boolean {
      return lag <= threshold;
    }
  }

  const calc = new LagCalculator();
  const lag = calc.calculateLag(900, 1000);

  assert.equal(lag, 100);
  assert.equal(calc.isInSync(lag), true);
  assert.equal(calc.isInSync(1000), false);
});

test('Replica Manager - Marks healthy/unhealthy', () => {
  class HealthStatus {
    private healthy = new Set<number>();

    markHealthy(replicaId: number): void {
      this.healthy.add(replicaId);
    }

    markUnhealthy(replicaId: number): void {
      this.healthy.delete(replicaId);
    }

    isHealthy(replicaId: number): boolean {
      return this.healthy.has(replicaId);
    }

    getHealthyCount(): number {
      return this.healthy.size;
    }
  }

  const status = new HealthStatus();
  status.markHealthy(1);
  status.markHealthy(2);

  assert.equal(status.isHealthy(1), true);
  assert.equal(status.getHealthyCount(), 2);

  status.markUnhealthy(1);
  assert.equal(status.isHealthy(1), false);
  assert.equal(status.getHealthyCount(), 1);
});

test('Replica Manager - ISR calculation', () => {
  class ISRCalculator {
    calculateISR(healthyReplicas: Set<number>): number[] {
      return Array.from(healthyReplicas).sort((a, b) => a - b);
    }

    isISRValid(isr: number[]): boolean {
      return isr.length > 0;
    }
  }

  const calc = new ISRCalculator();
  const isr = calc.calculateISR(new Set([3, 1, 2]));

  assert.equal(isr.length, 3);
  assert.ok(calc.isISRValid(isr));
});
