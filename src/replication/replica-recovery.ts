/**
 * Replica Recovery - Recover replicas after failure
 *
 * Phase 9: Advanced Replication & Recovery
 */

import type {
  ReplicaRecoveryState,
  ReplicationConsistencyCheck,
  ReplicaIdentity,
} from './replication-protocol.js';
import {
  ReplicationError,
  REPLICATION_ERROR_CODES,
} from './replication-protocol.js';
import { NetworkReplicationClient } from './network-replication.js';

/**
 * ReplicaRecoveryManager - Handle replica recovery
 */
export class ReplicaRecoveryManager {
  private recoveryStates: Map<number, ReplicaRecoveryState>;
  private activeRecoveries: Set<number>;
  private maxConcurrentRecoveries: number;

  constructor(maxConcurrentRecoveries: number = 2) {
    this.recoveryStates = new Map();
    this.activeRecoveries = new Set();
    this.maxConcurrentRecoveries = maxConcurrentRecoveries;
  }

  /**
   * Start recovery karo replica ke liye
   */
  async startRecovery(
    replicaId: number,
    replica: ReplicaIdentity,
    leaderLogEndOffset: number,
    leaderEpoch: number,
    topicName: string,
    partitionId: number
  ): Promise<ReplicaRecoveryState> {
    if (this.activeRecoveries.size >= this.maxConcurrentRecoveries) {
      throw new ReplicationError(
        'Max concurrent recoveries reached',
        REPLICATION_ERROR_CODES.UNKNOWN_ERROR
      );
    }

    const recoveryState: ReplicaRecoveryState = {
      replicaId,
      state: 'RECOVERING',
      startedAt: Date.now(),
      bytesRecovered: 0,
      recordsRecovered: 0,
    };

    this.recoveryStates.set(replicaId, recoveryState);
    this.activeRecoveries.add(replicaId);

    try {
      const client = new NetworkReplicationClient(replica);

      try {
        await client.connect();

        // Fetch replica's current state
        const { endOffset, highWatermark: _highWatermark } = await client.fetchRecords(
          topicName,
          partitionId,
          0,
          100 * 1024 * 1024, // 100 MB
          leaderEpoch,
          replicaId,
          Math.random() * 1000000
        );

        // Check consistency
        if (endOffset > leaderLogEndOffset) {
          // Replica is ahead - truncate it
          recoveryState.state = 'RECOVERING';
        } else if (endOffset === leaderLogEndOffset) {
          // Already in sync
          recoveryState.state = 'RECOVERED';
        } else {
          // Replica is behind - sync it
          recoveryState.state = 'RECOVERING';
          recoveryState.recordsRecovered = leaderLogEndOffset - endOffset;
        }

        recoveryState.completedAt = Date.now();
      } finally {
        client.close();
      }
    } catch (error) {
      recoveryState.state = 'FAILED';
      recoveryState.error = error instanceof Error ? error.message : String(error);
      recoveryState.completedAt = Date.now();
    }

    this.activeRecoveries.delete(replicaId);
    return recoveryState;
  }

  /**
   * Get recovery state
   */
  getRecoveryState(replicaId: number): ReplicaRecoveryState | null {
    return this.recoveryStates.get(replicaId) || null;
  }

  /**
   * Check recovery status
   */
  isRecovering(replicaId: number): boolean {
    const state = this.recoveryStates.get(replicaId);
    return state ? state.state === 'RECOVERING' : false;
  }

  /**
   * Check recovery completed
   */
  isRecovered(replicaId: number): boolean {
    const state = this.recoveryStates.get(replicaId);
    return state ? state.state === 'RECOVERED' : false;
  }

  /**
   * Check recovery failed
   */
  hasRecoveryFailed(replicaId: number): boolean {
    const state = this.recoveryStates.get(replicaId);
    return state ? state.state === 'FAILED' : false;
  }

  /**
   * Detect divergent logs
   */
  async detectDivergence(
    replicaId: number,
    leaderClient: NetworkReplicationClient,
    replicaClient: NetworkReplicationClient,
    topicName: string,
    partitionId: number,
    leaderEpoch: number
  ): Promise<ReplicationConsistencyCheck> {
    try {
      // Fetch from leader
      const leaderResult = await leaderClient.fetchRecords(
        topicName,
        partitionId,
        0,
        10 * 1024 * 1024,
        leaderEpoch,
        0,
        Math.random() * 1000000
      );

      // Fetch from replica
      const replicaResult = await replicaClient.fetchRecords(
        topicName,
        partitionId,
        0,
        10 * 1024 * 1024,
        leaderEpoch,
        replicaId,
        Math.random() * 1000000
      );

      const consistent = leaderResult.endOffset === replicaResult.endOffset;

      return {
        topicName,
        partitionId,
        leaderOffset: leaderResult.endOffset,
        replicaOffset: replicaResult.endOffset,
        consistent,
        divergencePoint: (consistent ? undefined : Math.min(leaderResult.endOffset, replicaResult.endOffset)) as unknown as number,
      };
    } catch (error) {
      throw new ReplicationError(
        'Divergence detection failed',
        REPLICATION_ERROR_CODES.UNKNOWN_ERROR,
        { error }
      );
    }
  }

  /**
   * Truncate replica log
   */
  async truncateReplicaLog(
    replicaClient: NetworkReplicationClient,
    topicName: string,
    partitionId: number,
    truncateOffset: number,
    leaderEpoch: number,
    replicaId: number
  ): Promise<void> {
    const request = {
      type: 'TRUNCATE' as const,
      correlationId: Math.random() * 1000000,
      replicaId,
      leaderEpoch,
      topicName,
      partitionId,
      fromOffset: truncateOffset,
      maxBytes: 0,
      timestamp: Date.now(),
    };

    try {
      const response = await (replicaClient as any).sendReplicationRequest(request);
      if (response.status !== 'SUCCESS') {
        throw new ReplicationError('Truncate failed', REPLICATION_ERROR_CODES.UNKNOWN_ERROR);
      }
    } catch (error) {
      throw new ReplicationError(
        'Replica truncation failed',
        REPLICATION_ERROR_CODES.UNKNOWN_ERROR,
        { error }
      );
    }
  }

  /**
   * Get active recovery count
   */
  getActiveRecoveryCount(): number {
    return this.activeRecoveries.size;
  }

  /**
   * Get all recovery states
   */
  getAllRecoveryStates(): ReplicaRecoveryState[] {
    return Array.from(this.recoveryStates.values());
  }

  /**
   * Clear recovered states
   */
  clearRecoveredStates(): void {
    for (const [replicaId, state] of this.recoveryStates) {
      if (state.state === 'RECOVERED' || state.state === 'FAILED') {
        this.recoveryStates.delete(replicaId);
      }
    }
  }
}
