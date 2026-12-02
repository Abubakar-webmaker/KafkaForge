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
    config: ReplicationConfig
  ) {
    this.topicId = topicId;
    this.topicName = topicName;
    this.partitionId = partitionId;

    this.replicaManager = new ReplicaManager(config);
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

    // Initialize replicas (first replica becomes leader initially)
    this.replicaManager.initializeReplicas(replicaIds, leaderId);

    // Initialize ISR with all replicas
    this.isrManager.initialize(replicaIds, leaderId);

    // Initialize high watermark
    this.hwManager.initialize(0);

    // Perform initial leader election
    const replicas = this.replicaManager.getAllReplicas();
    const leaderEpoch = this.leaderElection.elect(replicas, 'STARTUP');

    // Update leader role
    for (const replica of replicas) {
      if (replica.replicaId === leaderEpoch.leaderId) {
        this.replicaManager.updateReplicaState(replica.replicaId, 'IN_SYNC');
      }
    }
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
  getReplica(replicaId: number): Replica {
    return this.replicaManager.getReplica(replicaId);
  }

  /**
   * Get all replicas
   */
  getAllReplicas(): Replica[] {
    return this.replicaManager.getAllReplicas();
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
    this.replicaManager.updateReplicaLogEndOffset(replicaId, offset);

    // Attempt to advance high watermark
    this.advanceHighWatermark();
  }

  /**
   * Advance high watermark based on current replica states
   */
  private advanceHighWatermark(): void {
    const replicas = this.replicaManager.getAllReplicas();
    const isr = this.isrManager.getISRMetadata();

    if (this.hwManager.advanceHighWatermark(replicas, isr)) {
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
    const replicas = this.replicaManager.getAllReplicas();

    const change = this.isrManager.updateISRMembership(replicas);

    if (change) {
      this.onISRChange.forEach((cb) => cb(change));
      this.advanceHighWatermark();
    }

    return change;
  }

  /**
   * Record replica failure
   *
   * @returns true if replica was marked FAILED
   */
  recordReplicaFailure(replicaId: number): boolean {
    const replica = this.replicaManager.getReplica(replicaId);

    this.replicaManager.recordReplicaFailure(replicaId);

    if (replica.state === 'FAILED') {
      this.onReplicaFailure.forEach((cb) => cb(replicaId));

      // If leader failed, trigger election
      if (replica.role === 'LEADER') {
        this.reelect('FAILURE');
      }

      return true;
    }

    return false;
  }

  /**
   * Trigger leader reelection
   */
  reelect(reason: 'FAILURE' | 'RECOVERY' | 'REELECTION'): void {
    const replicas = this.replicaManager.getAllReplicas();
    const leaderEpoch = this.leaderElection.elect(replicas, reason);

    this.failoverCount++;

    // Update replica roles and states
    for (const replica of replicas) {
      if (replica.replicaId === leaderEpoch.leaderId) {
        // New leader
        const oldRole = replica.role;
        replica.role = 'LEADER';

        if (oldRole === 'FOLLOWER') {
          this.replicaManager.updateReplicaState(replica.replicaId, 'IN_SYNC');
        }
      } else if (replica.role === 'LEADER') {
        // Old leader demoted
        replica.role = 'FOLLOWER';
        this.replicaManager.updateReplicaState(replica.replicaId, 'CATCHING_UP');
      }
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

    return {
      partitionId: this.partitionId,
      topicId: this.topicId,
      topicName: this.topicName,
      replicas: new Map(
        this.replicaManager.getAllReplicas().map((r) => [r.replicaId, r])
      ),
      replicaCount: this.replicaManager.getReplicaCount(),
      leader: leader || {
        epoch: -1,
        leaderId: -1,
        electedAt: 0,
        term: -1,
      },
      previousLeader: this.leaderElection.getPreviousLeader(),
      isr: this.isrManager.getISRMetadata(),
      highWatermark: this.hwManager.getState(),
      failedReplicas: new Set(this.replicaManager.getFailedReplicas().map((r) => r.replicaId)),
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
      failedReplicaCount: this.replicaManager.getFailedReplicas().length,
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
