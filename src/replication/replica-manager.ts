/**
 * Replica Manager - Manage replica state and progress
 *
 * Phase 9: Advanced Replication & Recovery
 */

import type {
  ReplicaIdentity,
  ReplicaProgress,
  LeaderEpoch,
  ISRState,
} from './replication-protocol.js';
import {
  ReplicationError,
  REPLICATION_ERROR_CODES,
  validateReplicaIdentity,
  validateISRState,
} from './replication-protocol.js';

/**
 * ReplicaManager - Track replicas and their progress
 */
export class ReplicaManager {
  private replicas: Map<number, ReplicaIdentity>;
  private progress: Map<number, ReplicaProgress>;
  private leaderEpochs: LeaderEpoch[];
  private currentEpoch: number;
  private topicName: string;
  private partitionId: number;
  private isrState: ISRState | null;

  constructor(topicName: string, partitionId: number) {
    this.topicName = topicName;
    this.partitionId = partitionId;
    this.replicas = new Map();
    this.progress = new Map();
    this.leaderEpochs = [];
    this.currentEpoch = 0;
    this.isrState = null;
  }

  /**
   * Register karo replica
   */
  registerReplica(replicaId: number, identity: ReplicaIdentity): void {
    if (!validateReplicaIdentity(identity)) {
      throw new ReplicationError('Invalid replica identity', REPLICATION_ERROR_CODES.INVALID_REPLICA, { identity });
    }

    this.replicas.set(replicaId, identity);

    // Initialize progress
    if (!this.progress.has(replicaId)) {
      this.progress.set(replicaId, {
        replicaId,
        logEndOffset: 0,
        lastFetchTime: 0,
        lag: 0,
        state: 'HEALTHY',
        leaderEpoch: this.currentEpoch,
      });
    }
  }

  /**
   * Update replica progress
   */
  updateReplicaProgress(replicaId: number, logEndOffset: number, leaderOffset: number): void {
    if (!this.replicas.has(replicaId)) {
      throw new ReplicationError('Replica not found', REPLICATION_ERROR_CODES.NOT_REPLICA, { replicaId });
    }

    const prog = this.progress.get(replicaId);
    if (prog) {
      prog.logEndOffset = logEndOffset;
      prog.lag = leaderOffset - logEndOffset;
      prog.lastFetchTime = Date.now();
      prog.leaderEpoch = this.currentEpoch;

      // Update state based on lag
      if (prog.lag === 0) {
        prog.state = 'HEALTHY';
      } else if (prog.lag < 100) {
        prog.state = 'LAGGING';
      } else {
        prog.state = 'OUT_OF_SYNC';
      }
    }
  }

  /**
   * Check replica is healthy
   */
  isReplicaHealthy(replicaId: number, maxLagMs: number = 30000): boolean {
    if (!this.replicas.has(replicaId)) return false;

    const prog = this.progress.get(replicaId);
    if (!prog) return false;

    const timeSinceLastFetch = Date.now() - prog.lastFetchTime;
    return prog.state === 'HEALTHY' && timeSinceLastFetch < maxLagMs;
  }

  /**
   * Get replica progress
   */
  getReplicaProgress(replicaId: number): ReplicaProgress | null {
    return this.progress.get(replicaId) || null;
  }

  /**
   * Get all replica progress
   */
  getAllProgress(): ReplicaProgress[] {
    return Array.from(this.progress.values());
  }

  /**
   * Advance karo leader epoch
   */
  advanceEpoch(leaderId: number, startOffset: number): void {
    const newEpoch = this.currentEpoch + 1;

    this.leaderEpochs.push({
      epoch: newEpoch,
      leaderId,
      startOffset,
      createdAt: Date.now(),
    });

    this.currentEpoch = newEpoch;
  }

  /**
   * Get current epoch
   */
  getCurrentEpoch(): number {
    return this.currentEpoch;
  }

  /**
   * Get leader epoch history
   */
  getEpochHistory(): LeaderEpoch[] {
    return [...this.leaderEpochs];
  }

  /**
   * Calculate ISR karo
   */
  calculateISR(leaderId: number, maxLagMs: number = 30000): number[] {
    const isr: number[] = [leaderId]; // Leader is always in ISR

    for (const [replicaId, _replica] of this.replicas) {
      if (replicaId === leaderId) continue;

      if (this.isReplicaHealthy(replicaId, maxLagMs)) {
        isr.push(replicaId);
      }
    }

    return isr;
  }

  /**
   * Update ISR state
   */
  updateISRState(leaderId: number, maxLagMs: number = 30000): ISRState {
    const isr = this.calculateISR(leaderId, maxLagMs);
    const replicas = Array.from(this.replicas.keys());

    this.isrState = {
      topicName: this.topicName,
      partitionId: this.partitionId,
      leader: leaderId,
      replicas,
      isr,
      leaderEpoch: this.currentEpoch,
      lastUpdatedAt: Date.now(),
    };

    if (!validateISRState(this.isrState)) {
      throw new ReplicationError('Invalid ISR state', REPLICATION_ERROR_CODES.INCONSISTENT_STATE, {
        isrState: this.isrState,
      });
    }

    return this.isrState;
  }

  /**
   * Get ISR state
   */
  getISRState(): ISRState | null {
    return this.isrState;
  }

  /**
   * Check replica is in ISR
   */
  isInISR(replicaId: number): boolean {
    if (!this.isrState) return false;
    return this.isrState.isr.includes(replicaId);
  }

  /**
   * Get replica count
   */
  getReplicaCount(): number {
    return this.replicas.size;
  }

  /**
   * Get all replicas
   */
  getAllReplicas(): ReplicaIdentity[] {
    return Array.from(this.replicas.values());
  }

  /**
   * Get replica by ID
   */
  getReplica(replicaId: number): ReplicaIdentity | null {
    return this.replicas.get(replicaId) || null;
  }

  /**
   * Calculate average lag
   */
  getAverageLag(): number {
    const progresses = Array.from(this.progress.values());
    if (progresses.length === 0) return 0;

    const totalLag = progresses.reduce((sum, p) => sum + p.lag, 0);
    return Math.round(totalLag / progresses.length);
  }

  /**
   * Calculate max lag
   */
  getMaxLag(): number {
    const progresses = Array.from(this.progress.values());
    if (progresses.length === 0) return 0;

    return Math.max(...progresses.map((p) => p.lag));
  }

  /**
   * Detect stale replicas
   */
  getStaleReplicas(maxLagMs: number = 30000): number[] {
    const stale: number[] = [];

    for (const [replicaId, prog] of this.progress) {
      const timeSinceLastFetch = Date.now() - prog.lastFetchTime;
      if (timeSinceLastFetch > maxLagMs) {
        stale.push(replicaId);
      }
    }

    return stale;
  }
}
