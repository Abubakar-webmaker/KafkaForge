/**
 * Replica management
 *
 * Responsible for:
 * - Tracking replica state and progress
 * - Managing replica lifecycle (ASSIGNED → CATCHING_UP → IN_SYNC)
 * - Recording replica failures and recovery
 * - Validating replica assignments
 */

import {
  InvalidReplicaAssignmentError,
  ReplicaNotFoundError,
} from './replication-errors.js';
import type {
  Replica,
  ReplicaRole,
  ReplicaOperationalState,
  ReplicaProgress,
  ReplicationConfig,
} from './types.js';

/**
 * Replica Manager
 *
 * Manages the lifecycle and state of replicas in a partition.
 */
export class ReplicaManager {
  private replicas: Map<number, Replica> = new Map();
  private config: ReplicationConfig;

  constructor(config: ReplicationConfig) {
    this.config = config;
  }

  /**
   * Initialize replicas from assignment
   *
   * Creates replica entries with ASSIGNED state.
   * Leader replica starts with role LEADER, others as FOLLOWER.
   *
   * @param replicaIds - Array of replica IDs (broker IDs)
   * @param leaderId - ID of designated leader
   * @throws {InvalidReplicaAssignmentError}
   */
  initializeReplicas(replicaIds: number[], leaderId: number): void {
    if (!Array.isArray(replicaIds) || replicaIds.length === 0) {
      throw new InvalidReplicaAssignmentError(replicaIds, 'Must have at least one replica');
    }

    if (!replicaIds.includes(leaderId)) {
      throw new InvalidReplicaAssignmentError(replicaIds, 'Leader must be in replica list');
    }

    // Check for duplicates
    const uniqueIds = new Set(replicaIds);
    if (uniqueIds.size !== replicaIds.length) {
      throw new InvalidReplicaAssignmentError(replicaIds, 'Duplicate replica IDs');
    }

    // Clear existing
    this.replicas.clear();

    // Initialize each replica
    const startOffset = 0;
    for (const replicaId of replicaIds) {
      const role: ReplicaRole = replicaId === leaderId ? 'LEADER' : 'FOLLOWER';
      const state: ReplicaOperationalState = role === 'LEADER' ? 'IN_SYNC' : 'ASSIGNED';

      this.replicas.set(replicaId, {
        replicaId,
        role,
        state,
        startOffset,
        logEndOffset: startOffset,
        lastSyncTime: role === 'LEADER' ? Date.now() : undefined,
        failureCount: 0,
        recoveryAttempts: 0,
      } as Replica);
    }
  }

  /**
   * Get replica by ID
   *
   * @throws {ReplicaNotFoundError}
   */
  getReplica(replicaId: number): Replica {
    const replica = this.replicas.get(replicaId);
    if (!replica) {
      throw new ReplicaNotFoundError(replicaId);
    }
    return replica;
  }

  /**
   * Get all replicas
   */
  getAllReplicas(): Replica[] {
    return Array.from(this.replicas.values());
  }

  /**
   * Get replicas in specific state
   */
  getReplicasByState(state: ReplicaOperationalState): Replica[] {
    return Array.from(this.replicas.values()).filter((r) => r.state === state);
  }

  /**
   * Get replicas by role
   */
  getReplicasByRole(role: ReplicaRole): Replica[] {
    return Array.from(this.replicas.values()).filter((r) => r.role === role);
  }

  /**
   * Update replica state
   *
   * Validates state transitions:
   * - ASSIGNED → CATCHING_UP (after first contact)
   * - CATCHING_UP → IN_SYNC (when caught up)
   * - IN_SYNC → CATCHING_UP (when lagging)
   * - ANY → FAILED (on max failures)
   * - FAILED → RECOVERING (recovery attempt)
   * - RECOVERING → IN_SYNC (recovery successful)
   */
  updateReplicaState(replicaId: number, newState: ReplicaOperationalState): void {
    const replica = this.getReplica(replicaId);
    const oldState = replica.state;

    // Validate transition
    this.validateStateTransition(oldState, newState);

    replica.state = newState;

    // Update timestamps
    if (newState === 'IN_SYNC') {
      replica.lastSyncTime = Date.now();
      replica.failureCount = 0; // Reset failures on successful sync
    } else if (newState === 'CATCHING_UP') {
      replica.lastFetchTime = Date.now();
    } else if (newState === 'RECOVERING') {
      replica.recoveryAttempts++;
    }
  }

  /**
   * Validate replica state transition
   */
  private validateStateTransition(oldState: ReplicaOperationalState, newState: ReplicaOperationalState): void {
    const validTransitions: Record<ReplicaOperationalState, ReplicaOperationalState[]> = {
      ASSIGNED: ['CATCHING_UP', 'IN_SYNC', 'FAILED'],
      CATCHING_UP: ['IN_SYNC', 'CATCHING_UP', 'FAILED'],
      IN_SYNC: ['CATCHING_UP', 'FAILED'],
      FAILED: ['RECOVERING', 'ASSIGNED'],
      RECOVERING: ['IN_SYNC', 'CATCHING_UP', 'FAILED'],
    };

    const allowed = validTransitions[oldState] || [];
    if (!allowed.includes(newState)) {
      throw new Error(`Invalid state transition: ${oldState} → ${newState}`);
    }
  }

  /**
   * Update replica log end offset
   */
  updateReplicaLogEndOffset(replicaId: number, offset: number): void {
    const replica = this.getReplica(replicaId);
    replica.logEndOffset = offset;
  }

  /**
   * Record replica progress
   */
  recordReplicaProgress(progress: ReplicaProgress): void {
    const replica = this.getReplica(progress.replicaId);
    this.updateReplicaLogEndOffset(progress.replicaId, progress.offset);
    replica.lastFetchTime = progress.timestamp;
  }

  /**
   * Record replica failure
   */
  recordReplicaFailure(replicaId: number): void {
    const replica = this.getReplica(replicaId);
    replica.failureCount++;

    if (replica.failureCount >= this.config.maxFailureAttempts) {
      this.updateReplicaState(replicaId, 'FAILED');
    }
  }

  /**
   * Reset replica failures
   */
  resetReplicaFailures(replicaId: number): void {
    const replica = this.getReplica(replicaId);
    replica.failureCount = 0;
  }

  /**
   * Check if replica is in sync (caught up with leader)
   */
  isReplicaInSync(replicaId: number, leaderLogEndOffset: number): boolean {
    const replica = this.getReplica(replicaId);

    // Leader always in sync
    if (replica.role === 'LEADER') {
      return true;
    }

    // Check offset lag
    const lag = leaderLogEndOffset - replica.logEndOffset;
    if (lag > 0) {
      return false;
    }

    // Check time since last fetch
    if (!replica.lastFetchTime) {
      return false;
    }

    const timeSinceLastFetch = Date.now() - replica.lastFetchTime;
    if (timeSinceLastFetch > this.config.replicaLagTimeMaxMs) {
      return false;
    }

    return true;
  }

  /**
   * Get replica count
   */
  getReplicaCount(): number {
    return this.replicas.size;
  }

  /**
   * Check if replica exists
   */
  replicaExists(replicaId: number): boolean {
    return this.replicas.has(replicaId);
  }

  /**
   * Get failed replicas
   */
  getFailedReplicas(): Replica[] {
    return this.getReplicasByState('FAILED');
  }

  /**
   * Get in-sync replicas
   */
  getInSyncReplicas(): Replica[] {
    return this.getReplicasByState('IN_SYNC');
  }

  /**
   * Get replica metrics
   */
  getMetrics() {
    const replicas = this.getAllReplicas();
    return {
      totalReplicas: replicas.length,
      leaders: replicas.filter((r) => r.role === 'LEADER').length,
      followers: replicas.filter((r) => r.role === 'FOLLOWER').length,
      inSync: replicas.filter((r) => r.state === 'IN_SYNC').length,
      catchingUp: replicas.filter((r) => r.state === 'CATCHING_UP').length,
      failed: replicas.filter((r) => r.state === 'FAILED').length,
      assigned: replicas.filter((r) => r.state === 'ASSIGNED').length,
    };
  }
}
