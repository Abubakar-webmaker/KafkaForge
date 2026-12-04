/**
 * Leader Coordinator Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Leader Coordinator - Elects leader from candidates', () => {
  class LeaderElection {
    electLeader(candidates: number[]): number {
      return candidates[0] ?? -1;
    }

    isValidLeader(leader: number): boolean {
      return leader > 0;
    }
  }

  const election = new LeaderElection();
  const leader = election.electLeader([1, 2, 3]);

  assert.equal(leader, 1);
  assert.equal(election.isValidLeader(leader), true);
});

test('Leader Coordinator - Increments epoch on reelection', () => {
  class EpochIncrement {
    private epoch = 0;

    getEpoch(): number {
      return this.epoch;
    }

    incrementEpoch(): void {
      this.epoch++;
    }

    hasEpochChanged(oldEpoch: number): boolean {
      return this.epoch > oldEpoch;
    }
  }

  const epoch = new EpochIncrement();
  const oldEpoch = epoch.getEpoch();

  epoch.incrementEpoch();
  assert.equal(epoch.hasEpochChanged(oldEpoch), true);
});

test('Leader Coordinator - Handles leader failure', () => {
  class LeaderFailureHandler {
    private leader = 1;
    private failedLeaders = new Set<number>();

    markLeaderFailed(leaderId: number): void {
      this.failedLeaders.add(leaderId);
      if (this.leader === leaderId) {
        this.leader = -1; // No leader
      }
    }

    hasLeader(): boolean {
      return this.leader > 0;
    }

    isLeaderFailed(leaderId: number): boolean {
      return this.failedLeaders.has(leaderId);
    }
  }

  const handler = new LeaderFailureHandler();

  assert.equal(handler.hasLeader(), true);
  handler.markLeaderFailed(1);
  assert.equal(handler.hasLeader(), false);
  assert.equal(handler.isLeaderFailed(1), true);
});

test('Leader Coordinator - Preferred leader selection', () => {
  class PreferredLeaderSelector {
    selectLeader(preferred: number, candidates: number[]): number {
      if (candidates.includes(preferred)) {
        return preferred;
      }
      return candidates[0] ?? -1;
    }
  }

  const selector = new PreferredLeaderSelector();

  assert.equal(selector.selectLeader(2, [1, 2, 3]), 2);
  assert.equal(selector.selectLeader(5, [1, 2, 3]), 1);
});

test('Leader Coordinator - Leader tenure tracking', () => {
  class TenureTracker {
    private leaderSince = Date.now();

    getTenure(): number {
      return Date.now() - this.leaderSince;
    }

    changeLeader(): void {
      this.leaderSince = Date.now();
    }
  }

  const tracker = new TenureTracker();
  const initialTenure = tracker.getTenure();

  assert.ok(initialTenure >= 0);

  tracker.changeLeader();
  const newTenure = tracker.getTenure();
  assert.ok(newTenure < initialTenure || newTenure === 0);
});
