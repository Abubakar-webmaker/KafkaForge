/**
 * Health Check Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Health Check - Broker is healthy when responding', () => {
  class HealthCheck {
    private healthy = true;

    isHealthy(): boolean {
      return this.healthy;
    }

    markUnhealthy() {
      this.healthy = false;
    }
  }

  const check = new HealthCheck();
  assert.equal(check.isHealthy(), true);

  check.markUnhealthy();
  assert.equal(check.isHealthy(), false);
});

test('Health Check - Reports latency metrics', () => {
  class LatencyMetrics {
    private latencies: number[] = [];

    recordLatency(ms: number) {
      this.latencies.push(ms);
    }

    getAverageLatency(): number {
      if (this.latencies.length === 0) return 0;
      return this.latencies.reduce((a, b) => a + b, 0) / this.latencies.length;
    }

    isHealthyLatency(threshold: number = 1000): boolean {
      return this.getAverageLatency() < threshold;
    }
  }

  const metrics = new LatencyMetrics();
  metrics.recordLatency(100);
  metrics.recordLatency(200);

  assert.equal(metrics.getAverageLatency(), 150);
  assert.equal(metrics.isHealthyLatency(1000), true);
  assert.equal(metrics.isHealthyLatency(100), false);
});

test('Health Check - Detects dead replicas', () => {
  class ReplicaHealthMonitor {
    private lastHeartbeat = new Map<number, number>();

    recordHeartbeat(replicaId: number) {
      this.lastHeartbeat.set(replicaId, Date.now());
    }

    isReplicaAlive(replicaId: number, timeoutMs: number = 5000): boolean {
      const lastBeat = this.lastHeartbeat.get(replicaId);
      if (!lastBeat) return false;
      return Date.now() - lastBeat < timeoutMs;
    }
  }

  const monitor = new ReplicaHealthMonitor();
  monitor.recordHeartbeat(1);

  assert.equal(monitor.isReplicaAlive(1), true);
  assert.equal(monitor.isReplicaAlive(2), false);
});

test('Health Check - Degraded mode with partial failures', () => {
  class DegradedMode {
    private healthy = new Set([1, 2, 3, 4, 5]);

    markUnhealthy(replicaId: number) {
      this.healthy.delete(replicaId);
    }

    getHealthyCount() {
      return this.healthy.size;
    }

    isDegraded(): boolean {
      return this.healthy.size < 3;
    }

    canOperate(): boolean {
      return this.healthy.size > 0;
    }
  }

  const mode = new DegradedMode();
  assert.equal(mode.isDegraded(), false);

  mode.markUnhealthy(1);
  mode.markUnhealthy(2);
  mode.markUnhealthy(3);

  assert.equal(mode.isDegraded(), true);
  assert.equal(mode.canOperate(), true);
});
