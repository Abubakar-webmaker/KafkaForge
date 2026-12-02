/**
 * Leader election
 *
 * Implements leader selection and epoch management.
 * Prevents stale leaders from modifying partition state.
 *
 * Election Algorithm (single-broker mode):
 * 1. Select first available replica from replica list
 * 2. Increment leader epoch
 * 3. Mark previous leader as FOLLOWER
 * 4. Record election event
 *
 * Multi-broker mode (future):
 * - Quorum-based voting
 * - Majority election
 * - Split-brain prevention
 */

import { NoValidLeaderError, StaleLeaderError } from './replication-errors.js';
import type { Replica, LeaderEpoch, LeaderElectionEvent } from './types.js';

/**
 * Leader Election Manager
 */
export class LeaderElectionManager {
  private currentLeader: LeaderEpoch | null = null;
  private previousLeaderId: number | null = null;
  private electionHistory: LeaderElectionEvent[] = [];
  private currentTerm: number = 0;

  /**
   * Select leader from replica list
   *
   * Returns first healthy replica from the list.
   * In single-broker mode, selects first replica.
   * In multi-broker mode (future), would implement quorum voting.
   *
   * @param replicas - Available replicas
   * @throws {NoValidLeaderError} if no valid leader available
   */
  selectLeader(replicas: Replica[]): Replica {
    if (!replicas || replicas.length === 0) {
      throw new NoValidLeaderError('unknown', -1, 'No replicas available');
    }

    // Single-broker mode: select first replica
    // Multi-broker mode: would select based on quorum voting
    const leader = replicas[0];

    if (!leader) {
      throw new NoValidLeaderError('unknown', -1, 'No valid leader');
    }

    return leader;
  }

  /**
   * Perform leader election
   *
   * Increments epoch and elects new leader.
   * Records election event and updates term.
   *
   * @param replicas - Available replicas
   * @param reason - Election reason (STARTUP, FAILURE, RECOVERY, etc.)
   * @returns New leader epoch
   * @throws {NoValidLeaderError}
   */
  elect(replicas: Replica[], reason: LeaderElectionEvent['reason']): LeaderEpoch {
    const selectedReplica = this.selectLeader(replicas);

    // Increment epoch
    const newEpoch = (this.currentLeader?.epoch ?? -1) + 1;
    this.currentTerm++;

    // Create new leader epoch
    const leaderEpoch: LeaderEpoch = {
      epoch: newEpoch,
      leaderId: selectedReplica.replicaId,
      electedAt: Date.now(),
      term: this.currentTerm,
    };

    // Record election event
    const event: LeaderElectionEvent = {
      timestamp: leaderEpoch.electedAt,
      previousLeaderId: this.currentLeader?.leaderId ?? null,
      newLeaderId: leaderEpoch.leaderId,
      newEpoch: leaderEpoch.epoch,
      reason,
    };

    this.previousLeaderId = this.currentLeader?.leaderId ?? null;
    this.currentLeader = leaderEpoch;
    this.electionHistory.push(event);

    return leaderEpoch;
  }

  /**
   * Get current leader epoch
   */
  getCurrentLeader(): LeaderEpoch | null {
    return this.currentLeader;
  }

  /**
   * Check if a leader is stale
   *
   * A leader is stale if:
   * - Its epoch is less than current epoch
   * - Its ID doesn't match current leader ID but epoch is same
   *
   * @param leaderId - Replica ID claiming to be leader
   * @param leaderEpoch - Epoch claimed by leader
   * @returns true if leader is stale
   */
  isStaleLeader(leaderId: number, leaderEpoch: number): boolean {
    if (!this.currentLeader) {
      return false;
    }

    // Epoch is older
    if (leaderEpoch < this.currentLeader.epoch) {
      return true;
    }

    // Same epoch but different leader ID
    if (leaderEpoch === this.currentLeader.epoch && leaderId !== this.currentLeader.leaderId) {
      return true;
    }

    return false;
  }

  /**
   * Validate leader
   *
   * Returns true if leader is current and valid.
   *
   * @throws {StaleLeaderError} if leader is stale
   */
  validateLeader(leaderId: number, leaderEpoch: number): boolean {
    if (!this.currentLeader) {
      return false;
    }

    if (this.isStaleLeader(leaderId, leaderEpoch)) {
      throw new StaleLeaderError(
        'unknown',
        -1,
        this.currentLeader.epoch,
        leaderEpoch
      );
    }

    return leaderId === this.currentLeader.leaderId && leaderEpoch === this.currentLeader.epoch;
  }

  /**
   * Get previous leader ID
   */
  getPreviousLeader(): number | null {
    return this.previousLeaderId;
  }

  /**
   * Get election history
   */
  getElectionHistory(): LeaderElectionEvent[] {
    return [...this.electionHistory];
  }

  /**
   * Get election count
   */
  getElectionCount(): number {
    return this.electionHistory.length;
  }

  /**
   * Get current term
   */
  getCurrentTerm(): number {
    return this.currentTerm;
  }

  /**
   * Reset election state (for testing)
   */
  reset(): void {
    this.currentLeader = null;
    this.previousLeaderId = null;
    this.electionHistory = [];
    this.currentTerm = 0;
  }

  /**
   * Get time since last election
   */
  getTimeSinceLastElection(): number | null {
    if (!this.currentLeader) {
      return null;
    }
    return Date.now() - this.currentLeader.electedAt;
  }

  /**
   * Get leader stability metrics
   */
  getLeaderStabilityMetrics() {
    return {
      currentLeader: this.currentLeader?.leaderId ?? null,
      currentEpoch: this.currentLeader?.epoch ?? -1,
      electionCount: this.electionHistory.length,
      currentTerm: this.currentTerm,
      timeSinceElection: this.getTimeSinceLastElection(),
      hasLeader: this.currentLeader !== null,
    };
  }
}
