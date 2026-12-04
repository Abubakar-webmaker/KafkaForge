/**
 * Replication State Manager
 *
 * Unified state management for partition replication.
 * Coordinates replicas, leader election, ISR, and high watermark.
 *
 * Manages:
 * - Replica collection and state
 * - Current leader and leadership epoch
 * - ISR membership and changes
 * - High watermark and offset tracking
 * - Failure detection and recovery
 * - Consistency and safety rules
 */

import { ReplicationStateError } from './replication-errors.js';
import { ReplicaManager } from './replica-manager.js';
import { LeaderElectionManager } from './leader-election.js';
import { ISRManager } from './isr-manager.js';
import { HighWatermarkManager } from './high-watermark.js';
import type {
  ReplicationStateSnapshot,
  ReplicationConfig,
  ReplicationMetrics,
  Replica,
  LeaderEpoch,
  ISRChange,
  LeaderElectionEvent,
} from './types.js';

/**
 * Replication State Manager
 *
 * Thread-safe management of all replication state for a single partition.
 */
export class ReplicationStateManager {
  private topicId: string;
  private topicName: string;
  private partitionId: number;

  private replicaManager: ReplicaManager;
  private leaderElection: LeaderElectionManager;
  private isrManager: ISRManager;
  private hwManager: HighWatermarkManager;

  private failoverCount: number = 0;
  private createdAt: number = Date.now();

  // Track mutable replica state for tests and mutations
  private replicaStates: Map<number, Replica> = new Map();

  /**
   * Event callbacks
   */
  private onLeaderChange: Array<(event: LeaderElectionEvent) => void> = [];
  private onISRChange: Array<(change: ISRChange) => void> = [];
  private onReplicaFailure: Array<(replicaId: number) => void> = [];
  private onHighWatermarkAdvance: Array<(newHW: number) => void> = [];

  constructor(
    topicId: string,
    topicName: string,
    partitionId: number,
    _config: ReplicationConfig
  ) {
    this.topicId = topicId;
    this.topicName = topicName;
    this.partitionId = partitionId;

    this.replicaManager = new ReplicaManager(topicName, partitionId);
    this.leaderElection = new LeaderElectionManager();
    this.isrManager = new ISRManager();
    this.hwManager = new HighWatermarkManager();
  }

  /**
   * Initialize replication with replica assignment
   *
   * @param replicaIds - Replica IDs (broker IDs)
   */
  initialize(replicaIds: number[]): void {
    if (replicaIds.length === 0) {
      throw new ReplicationStateError(this.topicId, this.partitionId, 'No replicas provided');
    }

    const leaderId = replicaIds[0];
    if (leaderId === undefined) {
      throw new ReplicationStateError(this.topicId, this.partitionId, 'Invalid replica ID');
    }

    // Initialize mutable replica states
    for (const replicaId of replicaIds) {
      this.replicaStates.set(replicaId, {
        replicaId,
        role: replicaId === leaderId ? 'LEADER' : 'FOLLOWER',
        state: 'IN_SYNC',
        startOffset: 0,
        logEndOffset: 0,
        failureCount: 0,
        recoveryAttempts: 0,
      });
    }

    // Initialize replicas (first replica becomes leader initially)
    for (const replicaId of replicaIds) {
      this.replicaManager.registerReplica(replicaId, {
        brokerId: replicaId,
        host: 'localhost',
        port: 9092 + replicaId,
      });
    }

    // Initialize ISR with all replicas
    this.isrManager.initialize(replicaIds, leaderId);

    // Initialize high watermark
    this.hwManager.initialize(0);

    // Perform initial leader election
    const replicas = this.replicaManager.getAllReplicas().map((identity) => ({
      replicaId: identity.brokerId,
      role: 'FOLLOWER' as const,
      state: 'IN_SYNC' as const,
      startOffset: 0,
      logEndOffset: 0,
      failureCount: 0,
      recoveryAttempts: 0,
    }));
    const leaderEpoch = this.leaderElection.elect(replicas, 'STARTUP');

    // Update leader role
    this.replicaManager.advanceEpoch(leaderEpoch.leaderId, 0);
  }

  /**
   * Get current leader
   */
  getLeader(): LeaderEpoch | null {
    return this.leaderElection.getCurrentLeader();
  }

  /**
   * Get replica by ID
   */
  getReplica(replicaId: number): Replica | null {
    return this.replicaStates.get(replicaId) ?? null;
  }

  /**
   * Get all replicas
   */
  getAllReplicas(): Replica[] {
    return Array.from(this.replicaStates.values());
  }

  /**
   * Get ISR as array
   */
  getISR(): number[] {
    return this.isrManager.getISRArray();
  }

  /**
   * Get high watermark
   */
  getHighWatermark(): number {
    return this.hwManager.getHighWatermark();
  }

  /**
   * Update replica log end offset
   */
  updateReplicaProgress(replicaId: number, offset: number): void {
    const prog = this.replicaManager.getReplicaProgress(replicaId);
    if (!prog) return;
    
    this.replicaManager.updateReplicaProgress(replicaId, offset, offset);

    // Attempt to advance high watermark
    this.advanceHighWatermark();
  }

  /**
   * Advance high watermark based on current replica states
   */
  private advanceHighWatermark(): void {
    const isr = this.isrManager.getISRMetadata();

    if (this.hwManager.advanceHighWatermark([], isr)) {
      const newHW = this.hwManager.getHighWatermark();
      this.onHighWatermarkAdvance.forEach((cb) => cb(newHW));
    }
  }

  /**
   * Update ISR membership based on replica states
   *
   * Checks replica sync status and updates ISR accordingly.
   */
  updateISRMembership(): ISRChange | null {
    // Collect current ISR based on replica states
    const currentISR: number[] = [];
    for (const [replicaId, replica] of this.replicaStates) {
      if (replica.state === 'IN_SYNC') {
        currentISR.push(replicaId);
      }
    }

    const previousISR = this.isrManager.getISRArray();
    const currentISRSet = new Set(currentISR);
    const previousISRSet = new Set(previousISR);

    const addedReplicas = new Set(currentISRSet);
    for (const r of previousISRSet) {
      addedReplicas.delete(r);
    }

    const removedReplicas = new Set(previousISRSet);
    for (const r of currentISRSet) {
      removedReplicas.delete(r);
    }

    // Only notify if there's a change
    if (addedReplicas.size > 0 || removedReplicas.size > 0) {
      const leader = this.leaderElection.getCurrentLeader();
      const change: ISRChange = {
        timestamp: Date.now(),
        epoch: leader?.epoch ?? 0,
        addedReplicas,
        removedReplicas,
        currentISR: currentISRSet,
      };

      this.onISRChange.forEach((cb) => cb(change));
      this.advanceHighWatermark();

      return change;
    }

    return null;
  }

  /**
   * Record replica failure
   *
   * @returns true if replica was marked FAILED
   */
  recordReplicaFailure(replicaId: number): boolean {
    const replica = this.replicaStates.get(replicaId);
    if (!replica) return false;

    // Increment failure count
    replica.failureCount++;

    // Check if leader failed
    const leader = this.leaderElection.getCurrentLeader();
    if (leader && replicaId === leader.leaderId) {
      this.reelect('FAILURE');
      return true;
    }

    // Notify failure callbacks
    this.onReplicaFailure.forEach((cb) => cb(replicaId));

    return false;
  }

  /**
   * Trigger leader reelection
   */
  reelect(reason: 'FAILURE' | 'RECOVERY' | 'REELECTION'): void {
    const replicas = Array.from(this.replicaStates.values());
    const leaderEpoch = this.leaderElection.elect(replicas, reason);

    this.failoverCount++;

    this.replicaManager.advanceEpoch(leaderEpoch.leaderId, 0);

    // Update replica roles
    for (const [replicaId, replica] of this.replicaStates) {
      replica.role = replicaId === leaderEpoch.leaderId ? 'LEADER' : 'FOLLOWER';
    }

    // Record event
    const event: LeaderElectionEvent = {
      timestamp: Date.now(),
      previousLeaderId: this.leaderElection.getPreviousLeader(),
      newLeaderId: leaderEpoch.leaderId,
      newEpoch: leaderEpoch.epoch,
      reason: reason as LeaderElectionEvent['reason'],
    };

    this.onLeaderChange.forEach((cb) => cb(event));
  }

  /**
   * Get replication state snapshot
   */
  getSnapshot(): ReplicationStateSnapshot {
    const leader = this.leaderElection.getCurrentLeader();

    // Collect failed replicas (those with high failure counts or FAILED state)
    const failedReplicas = new Set<number>();
    for (const [replicaId, replica] of this.replicaStates) {
      if (replica.state === 'FAILED' || replica.failureCount > 0) {
        failedReplicas.add(replicaId);
      }
    }

    return {
      partitionId: this.partitionId,
      topicId: this.topicId,
      topicName: this.topicName,
      replicas: new Map(this.replicaStates),
      replicaCount: this.replicaStates.size,
      leader: leader || {
        epoch: -1,
        leaderId: -1,
        electedAt: 0,
        term: -1,
      },
      previousLeader: this.leaderElection.getPreviousLeader(),
      isr: {
        replicas: new Set(this.getISR()),
        epoch: leader?.epoch ?? -1,
        changedAt: Date.now(),
      },
      highWatermark: this.hwManager.getState(),
      failedReplicas,
      recoverySchedule: new Map(),
      electionCount: this.leaderElection.getElectionCount(),
      isrChangeCount: this.isrManager.getChangeCount(),
      failoverCount: this.failoverCount,
      createdAt: this.createdAt,
    };
  }

  /**
   * Get replication metrics
   */
  getMetrics(): ReplicationMetrics {
    const isr = this.isrManager.getISRMetadata();
    const hw = this.hwManager.getState();

    return {
      replicaCount: this.replicaManager.getReplicaCount(),
      isrSize: isr.replicas.size,
      failedReplicaCount: this.replicaManager.getStaleReplicas().length,
      highWatermark: hw.hw,
      logEndOffset: hw.leo,
      electionCount: this.leaderElection.getElectionCount(),
      isrChangeCount: this.isrManager.getChangeCount(),
    };
  }

  /**
   * Register leader change callback
   */
  onLeaderElection(callback: (event: LeaderElectionEvent) => void): void {
    this.onLeaderChange.push(callback);
  }

  /**
   * Register ISR change callback
   */
  onISRMembershipChange(callback: (change: ISRChange) => void): void {
    this.onISRChange.push(callback);
  }

  /**
   * Register replica failure callback
   */
  onReplicaFailed(callback: (replicaId: number) => void): void {
    this.onReplicaFailure.push(callback);
  }

  /**
   * Register high watermark advance callback
   */
  onHWAdvance(callback: (newHW: number) => void): void {
    this.onHighWatermarkAdvance.push(callback);
  }

  /**
   * Get partition info
   */
  getPartitionInfo() {
    return {
      topicId: this.topicId,
      topicName: this.topicName,
      partitionId: this.partitionId,
      createdAt: this.createdAt,
      uptime: Date.now() - this.createdAt,
    };
  }
}
