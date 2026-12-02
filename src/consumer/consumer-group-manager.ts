/**
 * Consumer Group Manager
 *
 * Handle group lifecycle, membership, assignments
 */

import type {
  ConsumerGroup,
  ConsumerMember,
  GroupState,
  MemberState,
  MemberAssignment,
  RebalanceGeneration,
} from './consumer-group-types.js';

/**
 * Consumer Group Manager
 */
export class ConsumerGroupManager {
  private groups: Map<string, ConsumerGroup> = new Map();
  private rebalanceHistory: Map<string, RebalanceGeneration[]> = new Map();

  /**
   * Create or get consumer group
   */
  createOrGetGroup(groupId: string): ConsumerGroup {
    if (this.groups.has(groupId)) {
      return this.groups.get(groupId)!;
    }

    const group: ConsumerGroup = {
      groupId,
      state: 'EMPTY',
      generation: 0,
      members: new Map(),
      assignments: new Map(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.groups.set(groupId, group);
    this.rebalanceHistory.set(groupId, []);

    return group;
  }

  /**
   * Get group by ID
   */
  getGroup(groupId: string): ConsumerGroup | null {
    return this.groups.get(groupId) ?? null;
  }

  /**
   * Check if group exists
   */
  groupExists(groupId: string): boolean {
    return this.groups.has(groupId);
  }

  /**
   * Add member to group
   */
  addMember(groupId: string, member: ConsumerMember): void {
    const group = this.createOrGetGroup(groupId);

    if (!group.members.has(member.memberId)) {
      group.members.set(member.memberId, member);
      group.updatedAt = Date.now();

      // State transition
      if (group.state === 'EMPTY') {
        group.state = 'PENDING' as unknown as GroupState;
      }
    }
  }

  /**
   * Get member from group
   */
  getMember(groupId: string, memberId: string): ConsumerMember | null {
    const group = this.groups.get(groupId);
    if (!group) return null;

    return group.members.get(memberId) ?? null;
  }

  /**
   * Remove member from group
   */
  removeMember(groupId: string, memberId: string): void {
    const group = this.groups.get(groupId);
    if (!group) return;

    if (group.members.has(memberId)) {
      group.members.delete(memberId);
      group.assignments.delete(memberId);
      group.updatedAt = Date.now();

      // If no members left, go to EMPTY
      if (group.members.size === 0) {
        group.state = 'EMPTY';
      }
    }
  }

  /**
   * Update member state
   */
  updateMemberState(groupId: string, memberId: string, state: MemberState): void {
    const member = this.getMember(groupId, memberId);
    if (member) {
      member.state = state;
      member.lastHeartbeat = Date.now();
    }
  }

  /**
   * Update group state
   */
  setGroupState(groupId: string, state: GroupState): void {
    const group = this.groups.get(groupId);
    if (group) {
      group.state = state;
      group.updatedAt = Date.now();
    }
  }

  /**
   * Increment group generation
   */
  incrementGeneration(groupId: string): number {
    const group = this.createOrGetGroup(groupId);
    group.generation++;
    group.updatedAt = Date.now();

    return group.generation;
  }

  /**
   * Set member assignment
   */
  setMemberAssignment(
    groupId: string,
    memberId: string,
    assignment: MemberAssignment
  ): void {
    const group = this.getGroup(groupId);
    if (group) {
      group.assignments.set(memberId, assignment);
      group.updatedAt = Date.now();
    }
  }

  /**
   * Get member assignment
   */
  getMemberAssignment(groupId: string, memberId: string): MemberAssignment | null {
    const group = this.groups.get(groupId);
    if (!group) return null;

    return group.assignments.get(memberId) ?? null;
  }

  /**
   * Get all group members
   */
  getGroupMembers(groupId: string): ConsumerMember[] {
    const group = this.groups.get(groupId);
    if (!group) return [];

    return Array.from(group.members.values());
  }

  /**
   * Get group assignments
   */
  getGroupAssignments(groupId: string): MemberAssignment[] {
    const group = this.groups.get(groupId);
    if (!group) return [];

    return Array.from(group.assignments.values());
  }

  /**
   * Check member heartbeat timeout
   */
  checkHeartbeatTimeout(groupId: string, memberId: string, timeoutMs: number): boolean {
    const member = this.getMember(groupId, memberId);
    if (!member) return false;

    const timeSinceHeartbeat = Date.now() - member.lastHeartbeat;
    return timeSinceHeartbeat > timeoutMs;
  }

  /**
   * Remove timed-out members
   */
  removeTimedOutMembers(groupId: string, timeoutMs: number): string[] {
    const group = this.groups.get(groupId);
    if (!group) return [];

    const timedOut: string[] = [];

    for (const [memberId] of group.members) {
      if (this.checkHeartbeatTimeout(groupId, memberId, timeoutMs)) {
        this.removeMember(groupId, memberId);
        timedOut.push(memberId);
      }
    }

    return timedOut;
  }

  /**
   * Record rebalance
   */
  recordRebalance(
    groupId: string,
    reason: 'MEMBER_JOINED' | 'MEMBER_LEFT' | 'TIMEOUT' | 'ADMIN_INITIATED',
    membersChanged: string[]
  ): void {
    const group = this.createOrGetGroup(groupId);

    const generation: RebalanceGeneration = {
      generation: group.generation,
      timestamp: Date.now(),
      reason,
      membersChanged,
    };

    if (!this.rebalanceHistory.has(groupId)) {
      this.rebalanceHistory.set(groupId, []);
    }

    this.rebalanceHistory.get(groupId)!.push(generation);
  }

  /**
   * Get rebalance history
   */
  getRebalanceHistory(groupId: string): RebalanceGeneration[] {
    return this.rebalanceHistory.get(groupId) ?? [];
  }

  /**
   * Get rebalance count
   */
  getRebalanceCount(groupId: string): number {
    return this.getRebalanceHistory(groupId).length;
  }

  /**
   * Delete group
   */
  deleteGroup(groupId: string): void {
    this.groups.delete(groupId);
    this.rebalanceHistory.delete(groupId);
  }

  /**
   * Get all groups
   */
  getAllGroups(): ConsumerGroup[] {
    return Array.from(this.groups.values());
  }

  /**
   * Get group count
   */
  getGroupCount(): number {
    return this.groups.size;
  }

  /**
   * Clear all groups (for testing)
   */
  clear(): void {
    this.groups.clear();
    this.rebalanceHistory.clear();
  }

  /**
   * Get group metrics
   */
  getGroupMetrics(groupId: string) {
    const group = this.groups.get(groupId);
    if (!group) return null;

    const history = this.getRebalanceHistory(groupId);
    const lastRebalance = history.length > 0 ? history[history.length - 1] : null;

    return {
      groupId,
      state: group.state,
      generation: group.generation,
      memberCount: group.members.size,
      assignedCount: group.assignments.size,
      rebalanceCount: history.length,
      lastRebalanceTime: lastRebalance?.timestamp ?? 0,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
    };
  }
}
