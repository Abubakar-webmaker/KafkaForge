/**
 * Replica Recovery Tests
 *
 * Tests recovery process for failed replicas
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Replica Recovery - Failed replica enters recovery state', () => {
  class ReplicaRecovery {
    private state = 'IN_SYNC';

    markFailed() {
      this.state = 'FAILED';
    }

    enterRecovery() {
      if (this.state === 'FAILED') {
        this.state = 'RECOVERING';
      }
    }

    getState() {
      return this.state;
    }
  }

  const replica = new ReplicaRecovery();
  replica.markFailed();
  assert.equal(replica.getState(), 'FAILED');

  replica.enterRecovery();
  assert.equal(replica.getState(), 'RECOVERING');
});

test('Replica Recovery - Fetches missing entries during recovery', () => {
  class RecoveryFetcher {
    private log = new Map<number, any>();
    private leaderLEO = 0;

    addLogEntry(offset: number, data: any) {
      this.log.set(offset, data);
      this.leaderLEO = Math.max(this.leaderLEO, offset);
    }

    getMissingOffsets(replicaLEO: number): number[] {
      const missing = [];
      for (let i = replicaLEO + 1; i <= this.leaderLEO; i++) {
        missing.push(i);
      }
      return missing;
    }
  }

  const fetcher = new RecoveryFetcher();

  for (let i = 0; i < 100; i++) {
    fetcher.addLogEntry(i, { data: `msg-${i}` });
  }

  const missing = fetcher.getMissingOffsets(50);
  assert.equal(missing.length, 49); // 51-99
  assert.equal(missing[0], 51);
});

test('Replica Recovery - Catches up to leader', () => {
  class RecoveryProgress {
    private replicaOffset = 0;
    private leaderOffset = 100;

    advanceReplica(count: number) {
      this.replicaOffset += count;
    }

    isCaughtUp(): boolean {
      return this.replicaOffset >= this.leaderOffset;
    }

    getRemainingOffsets(): number {
      return Math.max(0, this.leaderOffset - this.replicaOffset);
    }
  }

  const progress = new RecoveryProgress();

  assert.equal(progress.isCaughtUp(), false);
  assert.equal(progress.getRemainingOffsets(), 100);

  progress.advanceReplica(50);
  assert.equal(progress.isCaughtUp(), false);

  progress.advanceReplica(50);
  assert.equal(progress.isCaughtUp(), true);
});

test('Replica Recovery - Recovered replica rejoins ISR', () => {
  class ISRManager {
    private isr = new Set([1, 3]); // 2 is out
    private recoveredReplicas = new Set<number>();

    markRecovered(replicaId: number) {
      this.recoveredReplicas.add(replicaId);

      if (this.recoveredReplicas.has(replicaId)) {
        this.isr.add(replicaId);
      }
    }

    getISR() {
      return this.isr;
    }
  }

  const manager = new ISRManager();

  assert.equal(manager.getISR().size, 2);
  assert.equal(manager.getISR().has(2), false);

  manager.markRecovered(2);
  assert.equal(manager.getISR().size, 3);
  assert.equal(manager.getISR().has(2), true);
});

test('Replica Recovery - Multiple replicas recover concurrently', async () => {
  class ConcurrentRecovery {
    private recovered = new Set<number>();

    async recoverReplica(replicaId: number): Promise<void> {
      return new Promise((resolve) => {
        setImmediate(() => {
          this.recovered.add(replicaId);
          resolve();
        });
      });
    }

    getRecoveredCount() {
      return this.recovered.size;
    }
  }

  const recovery = new ConcurrentRecovery();

  const promises = [2, 3, 4, 5].map((id) => recovery.recoverReplica(id));

  await Promise.all(promises);

  assert.equal(recovery.getRecoveredCount(), 4);
});

test('Replica Recovery - Backoff on repeated failures', () => {
  class RecoveryBackoff {
    private attempts = 0;
    private baseDelay = 100;

    getNextRetryDelay(): number {
      this.attempts++;
      // Exponential backoff: 100ms, 200ms, 400ms, etc
      return this.baseDelay * Math.pow(2, Math.min(this.attempts - 1, 3));
    }

    getAttempts() {
      return this.attempts;
    }
  }

  const backoff = new RecoveryBackoff();

  const delay1 = backoff.getNextRetryDelay();
  assert.equal(delay1, 100);

  const delay2 = backoff.getNextRetryDelay();
  assert.equal(delay2, 200);

  const delay3 = backoff.getNextRetryDelay();
  assert.equal(delay3, 400);
});
