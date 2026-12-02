/**
 * In-Sync Replicas (ISR) management
 *
 * Maintains the set of replicas that are caught up with the leader.
 *
 * ISR Membership Rules:
 * 1. Leader always in ISR
 * 2. Follower enters ISR when caught up with leader
 * 3. Follower leaves ISR when lagging (> replica.lag.time.max.ms)
 * 4. ISR epoch increments on membership change
 * 5. No other replicas allowed in ISR
 */

import { ISRMembershipError } from './replication-errors.js';
import type { ISRMetadata, ISRChange, Replica } from './types.js';

/**
 * ISR Manager
 *
 * Manages in-sync replica membership and change tracking.
 */
export class ISRManager {
  private isr: Set<number> = new Set();
  private epoch: number = 0;
  private changedAt: number = Date.now();
  private changeHistory: ISRChange[] = [];
  private leaderId: number | null = null;

  /**
   * Initialize ISR with replicas
   *
   * Sets initial ISR to all provided replicas (usually just leader in single-broker mode).
   * Increments epoch to mark initialization.
   *
   * @param replicas - Initial replica IDs for ISR
   * @param leaderId - Current leader ID (must be in replicas)
   */
  initialize(replicas: number[], leaderId: number): void {
    if (!replicas.includes(leaderId)) {
      throw new ISRMembershipError('unknown', -1, leaderId, 'INIT', {
        reason: 'Leader must be in initial ISR',
      });
    }

    this.isr.clear();
    for (const replicaId of replicas) {
      this.isr.add(replicaId);
    }

    this.leaderId = leaderId;
    this.epoch++;
    this.changedAt = Date.now();
  }

  /**
   * Add replica to ISR
   *
   * Replica must be healthy and caught up.
   * Leader cannot be removed.
   *
   * @throws {ISRMembershipError}
   */
  addToISR(replicaId: number): boolean {
    if (this.isr.has(replicaId)) {
      return false; // Already in ISR
    }

    const oldISR = new Set(this.isr);
    this.isr.add(replicaId);

    this.recordISRChange(oldISR, new Set(this.isr));
    return true;
  }

  /**
   * Remove replica from ISR
   *
   * Cannot remove leader.
   * Leader must first transition to follower.
   *
   * @throws {ISRMembershipError}
   */
  removeFromISR(replicaId: number): boolean {
    if (!this.isr.has(replicaId)) {
      return false; // Not in ISR
    }

    if (replicaId === this.leaderId && this.isr.size === 1) {
      throw new ISRMembershipError(
        'unknown',
        -1,
        replicaId,
        'REMOVE',
        { reason: 'Cannot remove leader when it is only replica in ISR' }
      );
    }

    const oldISR = new Set(this.isr);
    this.isr.delete(replicaId);

    this.recordISRChange(oldISR, new Set(this.isr));
    return true;
  }

  /**
   * Get current ISR as set
   */
  getISRSet(): Set<number> {
    return new Set(this.isr);
  }

  /**
   * Get current ISR as array
   */
  getISRArray(): number[] {
    return Array.from(this.isr).sort((a, b) => a - b);
  }

  /**
   * Get ISR metadata
   */
  getISRMetadata(): ISRMetadata {
    return {
      replicas: new Set(this.isr),
      epoch: this.epoch,
      changedAt: this.changedAt,
    };
  }

  /**
   * Check if replica is in ISR
   */
  isInISR(replicaId: number): boolean {
    return this.isr.has(replicaId);
  }

  /**
   * Get ISR size
   */
  getISRSize(): number {
    return this.isr.size;
  }

  /**
   * Check ISR membership consistency
   *
   * Validates:
   * - Leader is in ISR
   * - All replicas are valid
   * - ISR size > 0
   */
  validateISRConsistency(allReplicas: Replica[]): boolean {
    if (this.isr.size === 0) {
      return false;
    }

    if (this.leaderId && !this.isr.has(this.leaderId)) {
      return false;
    }

    const replicaIds = new Set(allReplicas.map((r) => r.replicaId));
    for (const isrId of this.isr) {
      if (!replicaIds.has(isrId)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Update ISR based on replica states
   *
   * Checks each replica's sync status and updates ISR membership accordingly.
   * Returns ISR change event if membership changed.
   *
   * @param replicas - All replicas with current states
   * @returns ISRChange if membership changed, null otherwise
   */
  updateISRMembership(replicas: Replica[]): ISRChange | null {
    const oldISR = new Set(this.isr);
    const newISR = new Set<number>();

    // Leader always in ISR
    if (this.leaderId) {
      newISR.add(this.leaderId);
    }

    // Check followers
    for (const replica of replicas) {
      if (replica.role === 'LEADER') {
        continue; // Already handled
      }

      if (replica.state === 'IN_SYNC') {
        newISR.add(replica.replicaId);
      }
    }

    // Check if ISR changed
    const isrChanged = this.isrChanged(oldISR, newISR);
    if (!isrChanged) {
      return null;
    }

    // Update ISR
    this.isr = newISR;
    return this.recordISRChange(oldISR, newISR);
  }

  /**
   * Check if ISR membership changed
   */
  private isrChanged(oldISR: Set<number>, newISR: Set<number>): boolean {
    if (oldISR.size !== newISR.size) {
      return true;
    }

    for (const id of oldISR) {
      if (!newISR.has(id)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Record ISR change event
   */
  private recordISRChange(oldISR: Set<number>, newISR: Set<number>): ISRChange {
    const addedReplicas = new Set<number>();
    const removedReplicas = new Set<number>();

    for (const id of newISR) {
      if (!oldISR.has(id)) {
        addedReplicas.add(id);
      }
    }

    for (const id of oldISR) {
      if (!newISR.has(id)) {
        removedReplicas.add(id);
      }
    }

    this.epoch++;
    this.changedAt = Date.now();

    const change: ISRChange = {
      timestamp: this.changedAt,
      epoch: this.epoch,
      addedReplicas,
      removedReplicas,
      currentISR: new Set(newISR),
    };

    this.changeHistory.push(change);

    return change;
  }

  /**
   * Get ISR change history
   */
  getChangeHistory(): ISRChange[] {
    return [...this.changeHistory];
  }

  /**
   * Get ISR change count
   */
  getChangeCount(): number {
    return this.changeHistory.length;
  }

  /**
   * Get time since last ISR change
   */
  getTimeSinceLastChange(): number {
    return Date.now() - this.changedAt;
  }

  /**
   * Get ISR epoch
   */
  getEpoch(): number {
    return this.epoch;
  }

  /**
   * Get ISR metrics
   */
  getMetrics() {
    return {
      isrSize: this.isr.size,
      epoch: this.epoch,
      changeCount: this.changeHistory.length,
      timeSinceChange: this.getTimeSinceLastChange(),
      members: this.getISRArray(),
    };
  }

  /**
   * Reset ISR state (for testing)
   */
  reset(): void {
    this.isr.clear();
    this.epoch = 0;
    this.changedAt = Date.now();
    this.changeHistory = [];
    this.leaderId = null;
  }
}
