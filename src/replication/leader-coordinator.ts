/**
 * Leader Coordinator - Manage ISR and leadership
 *
 * Phase 9: Advanced Replication & Recovery
 */

import type {
  ISRState,
} from './replication-protocol.js';
import {
  ReplicationError,
  REPLICATION_ERROR_CODES,
} from './replication-protocol.js';
import { ReplicaManager } from './replica-manager.js';

/**
 * Leadership state
 */
export interface LeadershipState {
  leaderId: number;
  epoch: number;
  startedAt: number;
  status: 'ACTIVE' | 'TRANSITIONING' | 'LOST';
}

/**
 * LeaderCoordinator - Coordinate ISR and leadership
 */
export class LeaderCoordinator {
  private replicaManager: ReplicaManager;
  private leadershipState: LeadershipState | null;
  private isrHistory: ISRState[];
  private minISRSize: number;
  private maxLagMs: number;

  constructor(replicaManager: ReplicaManager, minISRSize: number = 1, maxLagMs: number = 30000) {
    this.replicaManager = replicaManager;
    this.leadershipState = null;
    this.isrHistory = [];
    this.minISRSize = minISRSize;
    this.maxLagMs = maxLagMs;
  }

  /**
   * Acquire leadership
   */
  acquireLeadership(leaderId: number, epoch: number): void {
    this.leadershipState = {
      leaderId,
      epoch,
      startedAt: Date.now(),
      status: 'ACTIVE',
    };
  }

  /**
   * Release leadership
   */
  releaseLeadership(): void {
    if (this.leadershipState) {
      this.leadershipState.status = 'LOST';
    }
  }

  /**
   * Check if leader
   */
  isLeader(brokerId: number, epoch: number): boolean {
    if (!this.leadershipState) return false;
    return this.leadershipState.leaderId === brokerId && this.leadershipState.epoch === epoch;
  }

  /**
   * Get current leadership state
   */
  getLeadershipState(): LeadershipState | null {
    return this.leadershipState;
  }

  /**
   * Maintain ISR - check and update
   */
  async maintainISR(leaderId: number): Promise<ISRState> {
    if (!this.leadershipState || this.leadershipState.leaderId !== leaderId) {
      throw new ReplicationError('Not leader', REPLICATION_ERROR_CODES.NOT_LEADER);
    }

    // Calculate new ISR
    const newISR = this.replicaManager.calculateISR(leaderId, this.maxLagMs);

    // Get current ISR
    const currentISR = this.replicaManager.updateISRState(leaderId, this.maxLagMs);

    // Check if ISR changed
    const isrChanged =
      newISR.length !== currentISR.isr.length ||
      !newISR.every((r) => currentISR.isr.includes(r));

    if (isrChanged) {
      this.isrHistory.push(currentISR);
    }

    return currentISR;
  }

  /**
   * Expand ISR - add replica back
   */
  async expandISR(leaderId: number, replicaId: number): Promise<ISRState> {
    if (!this.leadershipState || this.leadershipState.leaderId !== leaderId) {
      throw new ReplicationError('Not leader', REPLICATION_ERROR_CODES.NOT_LEADER);
    }

    const currentISR = this.replicaManager.getISRState();
    if (!currentISR) {
      throw new ReplicationError('No ISR state', REPLICATION_ERROR_CODES.INCONSISTENT_STATE);
    }

    // Check if replica is healthy
    if (!this.replicaManager.isReplicaHealthy(replicaId, this.maxLagMs)) {
      throw new ReplicationError('Replica not healthy', REPLICATION_ERROR_CODES.UNKNOWN_ERROR);
    }

    // Add to ISR if not already there
    if (!currentISR.isr.includes(replicaId)) {
      currentISR.isr.push(replicaId);
      currentISR.lastUpdatedAt = Date.now();
      this.isrHistory.push(currentISR);
    }

    return currentISR;
  }

  /**
   * Shrink ISR - remove replica
   */
  async shrinkISR(leaderId: number, replicaId: number): Promise<ISRState> {
    if (!this.leadershipState || this.leadershipState.leaderId !== leaderId) {
      throw new ReplicationError('Not leader', REPLICATION_ERROR_CODES.NOT_LEADER);
    }

    const currentISR = this.replicaManager.getISRState();
    if (!currentISR) {
      throw new ReplicationError('No ISR state', REPLICATION_ERROR_CODES.INCONSISTENT_STATE);
    }

    // Can't remove leader from ISR
    if (replicaId === leaderId) {
      throw new ReplicationError('Cannot remove leader from ISR', REPLICATION_ERROR_CODES.UNKNOWN_ERROR);
    }

    // Remove from ISR if present
    const index = currentISR.isr.indexOf(replicaId);
    if (index > -1) {
      currentISR.isr.splice(index, 1);
      currentISR.lastUpdatedAt = Date.now();
      this.isrHistory.push(currentISR);
    }

    // Check minimum ISR size (at least leader + 1 other if possible)
    if (currentISR.isr.length < this.minISRSize && currentISR.isr.length < currentISR.replicas.length) {
      // Warning: ISR below minimum
      console.warn(`ISR size ${currentISR.isr.length} below minimum ${this.minISRSize}`);
    }

    return currentISR;
  }

  /**
   * Validate leadership
   */
  validateLeadership(leaderId: number, epoch: number): boolean {
    if (!this.leadershipState) return false;

    // Check if leadership still valid
    if (this.leadershipState.leaderId !== leaderId) return false;
    if (this.leadershipState.epoch !== epoch) return false;
    if (this.leadershipState.status !== 'ACTIVE') return false;

    return true;
  }

  /**
   * Get ISR history
   */
  getISRHistory(): ISRState[] {
    return [...this.isrHistory];
  }

  /**
   * Get current ISR state
   */
  getCurrentISR(): ISRState | null {
    return this.replicaManager.getISRState();
  }

  /**
   * Check replica eligibility for leadership
   */
  isReplicaEligibleForLeadership(replicaId: number): boolean {
    // Replica must be in ISR
    return this.replicaManager.isInISR(replicaId);
  }

  /**
   * Detect stale replicas
   */
  getStaleReplicas(): number[] {
    return this.replicaManager.getStaleReplicas(this.maxLagMs);
  }

  /**
   * Get replica lags
   */
  getReplicaLags(): Map<number, number> {
    const lags = new Map<number, number>();

    for (const progress of this.replicaManager.getAllProgress()) {
      lags.set(progress.replicaId, progress.lag);
    }

    return lags;
  }

  /**
   * Get ISR details
   */
  getISRDetails(): {
    leader: number | null;
    isr: number[];
    replicas: number[];
    lag: Map<number, number>;
  } {
    const currentISR = this.replicaManager.getISRState();

    return {
      leader: currentISR?.leader || null,
      isr: currentISR?.isr || [],
      replicas: currentISR?.replicas || [],
      lag: this.getReplicaLags(),
    };
  }
}
