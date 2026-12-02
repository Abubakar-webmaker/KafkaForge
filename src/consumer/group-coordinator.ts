/**
 * Group Coordinator
 *
 * Coordinates consumer group operations
 */

import { ConsumerGroupManager } from './consumer-group-manager.js';
import { OffsetManager } from './offset-manager.js';
import { AssignmentStrategyFactory } from './partition-assignment.js';
import type {
  ConsumerMember,
  JoinGroupRequest,
  JoinGroupResponse,
  SyncGroupRequest,
  SyncGroupResponse,
  HeartbeatRequest,
  HeartbeatResponse,
  LeaveGroupRequest,
  LeaveGroupResponse,
} from './consumer-group-types.js';
import { ConsumerErrorCode } from './consumer-group-types.js';

/**
 * Group Coordinator
 *
 * Manages consumer group coordination
 */
export class GroupCoordinator {
  private groupManager: ConsumerGroupManager;
  private offsetManager: OffsetManager;
  private sessionTimeoutMs: number;
  private heartbeatIntervalMs: number;

  constructor(
    sessionTimeoutMs: number = 30000,
    heartbeatIntervalMs: number = 10000
  ) {
    this.groupManager = new ConsumerGroupManager();
    this.offsetManager = new OffsetManager();
    this.sessionTimeoutMs = sessionTimeoutMs;
    this.heartbeatIntervalMs = heartbeatIntervalMs;
  }

  /**
   * Handle JoinGroup request
   */
  handleJoinGroup(request: JoinGroupRequest): JoinGroupResponse {
    // Validate request
    if (!request.groupId || request.groupId.length === 0) {
      return {
        errorCode: ConsumerErrorCode.INVALID_SESSION_TIMEOUT,
        generation: -1,
        groupProtocol: '',
        leaderId: '',
        memberId: '',
        members: [],
      };
    }

    // Create or get group
    const group = this.groupManager.createOrGetGroup(request.groupId);

    // Generate member ID if not provided
    const memberId = request.consumerId ? `${request.consumerId}-${Date.now()}` : `member-${Date.now()}`;

    // Create member
    const member: ConsumerMember = {
      memberId,
      consumerId: request.consumerId,
      state: 'JOINING',
      joinedAt: Date.now(),
      lastHeartbeat: Date.now(),
    };

    // Add to group
    this.groupManager.addMember(request.groupId, member);

    // Set group state
    this.groupManager.setGroupState(request.groupId, 'PREPARING_REBALANCE');

    // Choose leader (first member)
    const leaderId = Array.from(group.members.keys())[0] ?? memberId;

    // Get all members
    const allMembers = this.groupManager.getGroupMembers(request.groupId);

    return {
      errorCode: ConsumerErrorCode.NO_ERROR,
      generation: group.generation,
      groupProtocol: request.protocols[0]?.name ?? 'default',
      leaderId,
      memberId,
      members: allMembers.map(m => ({
        memberId: m.memberId,
        metadata: m.metadata ?? Buffer.alloc(0),
      })),
    };
  }

  /**
   * Handle SyncGroup request
   */
  handleSyncGroup(request: SyncGroupRequest): SyncGroupResponse {
    const group = this.groupManager.getGroup(request.groupId);
    if (!group) {
      return {
        errorCode: ConsumerErrorCode.NOT_COORDINATOR,
        assignment: Buffer.alloc(0),
      };
    }

    // Validate generation
    if (request.generation !== group.generation) {
      return {
        errorCode: ConsumerErrorCode.ILLEGAL_GENERATION,
        assignment: Buffer.alloc(0),
      };
    }

    // Validate member exists
    const member = this.groupManager.getMember(request.groupId, request.memberId);
    if (!member) {
      return {
        errorCode: ConsumerErrorCode.UNKNOWN_MEMBER_ID,
        assignment: Buffer.alloc(0),
      };
    }

    // Store assignments from leader
    for (const assignment of request.assignments) {
      // Decode assignment (simplified)
      const memberAssignment = {
        memberId: assignment.memberId,
        partitions: [],
        generation: request.generation,
      };

      this.groupManager.setMemberAssignment(
        request.groupId,
        assignment.memberId,
        memberAssignment
      );
    }

    // Transition to STABLE
    this.groupManager.setGroupState(request.groupId, 'STABLE');
    this.groupManager.updateMemberState(request.groupId, request.memberId, 'ACTIVE');

    // Get this member's assignment
    const assignment = this.groupManager.getMemberAssignment(request.groupId, request.memberId);

    return {
      errorCode: ConsumerErrorCode.NO_ERROR,
      assignment: assignment ? Buffer.from(JSON.stringify(assignment)) : Buffer.alloc(0),
    };
  }

  /**
   * Handle Heartbeat request
   */
  handleHeartbeat(request: HeartbeatRequest): HeartbeatResponse {
    const group = this.groupManager.getGroup(request.groupId);
    if (!group) {
      return {
        errorCode: ConsumerErrorCode.NOT_COORDINATOR,
      };
    }

    // Validate generation
    if (request.generation !== group.generation) {
      return {
        errorCode: ConsumerErrorCode.ILLEGAL_GENERATION,
      };
    }

    // Validate member exists
    const member = this.groupManager.getMember(request.groupId, request.memberId);
    if (!member) {
      return {
        errorCode: ConsumerErrorCode.UNKNOWN_MEMBER_ID,
      };
    }

    // Update member heartbeat
    this.groupManager.updateMemberState(request.groupId, request.memberId, 'ACTIVE');

    return {
      errorCode: ConsumerErrorCode.NO_ERROR,
    };
  }

  /**
   * Handle LeaveGroup request
   */
  handleLeaveGroup(request: LeaveGroupRequest): LeaveGroupResponse {
    const group = this.groupManager.getGroup(request.groupId);
    if (!group) {
      return {
        errorCode: ConsumerErrorCode.NOT_COORDINATOR,
      };
    }

    // Remove member
    this.groupManager.removeMember(request.groupId, request.memberId);

    // If group now empty, go to EMPTY state
    if (group.members.size === 0) {
      this.groupManager.setGroupState(request.groupId, 'EMPTY');
    } else {
      // Trigger rebalance for remaining members
      this.groupManager.incrementGeneration(request.groupId);
      this.groupManager.setGroupState(request.groupId, 'PREPARING_REBALANCE');
    }

    return {
      errorCode: ConsumerErrorCode.NO_ERROR,
    };
  }

  /**
   * Perform rebalance
   */
  performRebalance(
    groupId: string,
    strategy: string,
    topics: Array<{ topicId: string; topicName: string; partitionCount: number }>
  ): void {
    const group = this.groupManager.getGroup(groupId);
    if (!group) return;

    const members = this.groupManager.getGroupMembers(groupId);
    if (members.length === 0) return;

    // Get assignment strategy
    const strategyFactory = new (AssignmentStrategyFactory.createStrategy(strategy))();

    // Perform assignment
    const result = strategyFactory.assign(group.generation, members, topics);

    // Store assignments
    for (const assignment of result.assignments) {
      this.groupManager.setMemberAssignment(groupId, assignment.memberId, assignment);
    }

    // Transition to COMPLETING_REBALANCE
    this.groupManager.setGroupState(groupId, 'COMPLETING_REBALANCE');
  }

  /**
   * Check and remove timed-out members
   */
  checkAndRemoveTimedOutMembers(groupId: string): string[] {
    return this.groupManager.removeTimedOutMembers(groupId, this.sessionTimeoutMs);
  }

  /**
   * Get group manager
   */
  getGroupManager(): ConsumerGroupManager {
    return this.groupManager;
  }

  /**
   * Get offset manager
   */
  getOffsetManager(): OffsetManager {
    return this.offsetManager;
  }

  /**
   * Reset coordinator (for testing)
   */
  reset(): void {
    this.groupManager.clear();
    this.offsetManager.clear();
  }
}
