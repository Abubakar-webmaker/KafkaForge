/**
 * Replication State Tests
 *
 * Tests replication state machine and transitions
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Replication State - Snapshot captures full state', () => {
  class ReplicationSnapshot {
    private replicas = new Map<number, any>();
    private leader = 1;
    private isr = new Set([1, 2, 3]);
    private hw = 100;

    getSnapshot() {
      return {
        replicas: new Map(this.replicas),
        leader: this.leader,
        isr: new Set(this.isr),
        hw: this.hw,
      };
    }
  }

  const manager = new ReplicationSnapshot();
  const snapshot = manager.getSnapshot();

  assert.ok(snapshot.replicas instanceof Map);
  assert.ok(snapshot.isr instanceof Set);
  assert.equal(snapshot.leader, 1);
  assert.equal(snapshot.hw, 100);
});

test('Replication State - ISR callbacks fire on membership change', () => {
  let callbackCalls = 0;

  class ISRNotifier {
    private isr = new Set([1, 2, 3]);
    private listeners: Array<() => void> = [];

    onISRChange(callback: () => void) {
      this.listeners.push(callback);
    }

    updateISR(newISR: Set<number>) {
      if (newISR.size !== this.isr.size) {
        this.isr = newISR;
        this.listeners.forEach((cb) => cb());
      }
    }

    getISR() {
      return this.isr;
    }
  }

  const notifier = new ISRNotifier();

  notifier.onISRChange(() => {
    callbackCalls++;
  });

  notifier.updateISR(new Set([1, 2])); // Changed from 3 replicas to 2
  assert.equal(callbackCalls, 1);

  notifier.updateISR(new Set([1, 2])); // No change
  assert.equal(callbackCalls, 1); // Should not increase

  notifier.updateISR(new Set([1, 2, 3, 4])); // Changed
  assert.equal(callbackCalls, 2);
});

test('Replication State - Failure recovery cycle', () => {
  class FailureRecoveryCycle {
    private state = 'IN_SYNC';
    private failureCount = 0;

    recordFailure() {
      this.failureCount++;
      if (this.failureCount > 2) {
        this.state = 'FAILED';
      }
    }

    recover() {
      this.state = 'IN_SYNC';
      this.failureCount = 0;
    }

    getState() {
      return this.state;
    }
  }

  const cycle = new FailureRecoveryCycle();

  cycle.recordFailure();
  cycle.recordFailure();
  assert.equal(cycle.getState(), 'IN_SYNC');

  cycle.recordFailure();
  assert.equal(cycle.getState(), 'FAILED');

  cycle.recover();
  assert.equal(cycle.getState(), 'IN_SYNC');
});

test('Replication State - Metrics reflect current state', () => {
  class ReplicationMetrics {
    private replicas = 5;
    private isr = 4;
    private failedCount = 1;
    private hw = 1000;

    getMetrics() {
      return {
        replicaCount: this.replicas,
        isrSize: this.isr,
        failedCount: this.failedCount,
        highWatermark: this.hw,
      };
    }

    setFailedCount(count: number) {
      this.failedCount = count;
    }
  }

  const metrics = new ReplicationMetrics();
  const result = metrics.getMetrics();

  assert.equal(result.replicaCount, 5);
  assert.equal(result.isrSize, 4);
  assert.equal(result.failedCount, 1);
});

test('Replication State - State consistency invariants', () => {
  class StateInvariants {
    private leader = 1;
    private isr = new Set([1, 2, 3]);

    // Invariant: Leader must be in ISR
    isLeaderInISR(): boolean {
      return this.isr.has(this.leader);
    }

    // Invariant: ISR cannot be empty
    isISRValid(): boolean {
      return this.isr.size > 0;
    }

    changeLeader(newLeader: number) {
      this.leader = newLeader;
    }

    updateISR(newISR: Set<number>) {
      this.isr = newISR;
    }
  }

  const invariants = new StateInvariants();

  assert.equal(invariants.isLeaderInISR(), true);
  assert.equal(invariants.isISRValid(), true);

  invariants.changeLeader(2);
  assert.equal(invariants.isLeaderInISR(), true);

  invariants.updateISR(new Set([4, 5])); // Leader not in ISR!
  assert.equal(invariants.isLeaderInISR(), false);
});
