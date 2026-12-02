/**
 * Partition Assignment Strategies
 *
 * Range aur Round-robin assignment
 */

import type { ConsumerMember, MemberAssignment } from './consumer-group-types.js';

/**
 * Partition assignment result
 */
export interface AssignmentResult {
  assignments: MemberAssignment[];
  timestamp: number;
}

/**
 * Range assignment strategy
 *
 * Partitions assigned sequentially to consumers in sorted order
 */
export class RangeAssignment {
  /**
   * Assign partitions using range strategy
   */
  static assign(
    generation: number,
    members: ConsumerMember[],
    topics: Array<{ topicId: string; topicName: string; partitionCount: number }>
  ): AssignmentResult {
    const assignments: MemberAssignment[] = [];

    // Sort members by ID for deterministic assignment
    const sortedMembers = [...members].sort((a, b) => a.memberId.localeCompare(b.memberId));

    for (const topic of topics) {
      const partitionsPerMember = Math.ceil(topic.partitionCount / sortedMembers.length);

      for (let i = 0; i < sortedMembers.length; i++) {
        const member = sortedMembers[i]!;
        const startPartition = i * partitionsPerMember;
        const endPartition = Math.min(startPartition + partitionsPerMember, topic.partitionCount);

        const partitionIds: number[] = [];
        for (let p = startPartition; p < endPartition; p++) {
          partitionIds.push(p);
        }

        // Find or create assignment for member
        let assignment = assignments.find(a => a.memberId === member.memberId);
        if (!assignment) {
          assignment = {
            memberId: member.memberId,
            partitions: [],
            generation,
          };
          assignments.push(assignment);
        }

        if (partitionIds.length > 0) {
          assignment.partitions.push({
            topicId: topic.topicId,
            topicName: topic.topicName,
            partitionIds,
          });
        }
      }
    }

    return {
      assignments,
      timestamp: Date.now(),
    };
  }
}

/**
 * Round-robin assignment strategy
 *
 * Partitions assigned in round-robin fashion to consumers
 */
export class RoundRobinAssignment {
  /**
   * Assign partitions using round-robin strategy
   */
  static assign(
    generation: number,
    members: ConsumerMember[],
    topics: Array<{ topicId: string; topicName: string; partitionCount: number }>
  ): AssignmentResult {
    const assignments: Map<string, MemberAssignment> = new Map();

    // Sort members by ID for deterministic assignment
    const sortedMembers = [...members].sort((a, b) => a.memberId.localeCompare(b.memberId));

    // Initialize assignments for all members
    for (const member of sortedMembers) {
      assignments.set(member.memberId, {
        memberId: member.memberId,
        partitions: [],
        generation,
      });
    }

    // Collect all partitions to assign
    const partitionsToAssign: Array<{
      topicId: string;
      topicName: string;
      partitionId: number;
    }> = [];

    for (const topic of topics) {
      for (let p = 0; p < topic.partitionCount; p++) {
        partitionsToAssign.push({
          topicId: topic.topicId,
          topicName: topic.topicName,
          partitionId: p,
        });
      }
    }

    // Round-robin assign
    for (let i = 0; i < partitionsToAssign.length; i++) {
      const partition = partitionsToAssign[i]!;
      const memberIdx = i % sortedMembers.length;
      const memberId = sortedMembers[memberIdx]!.memberId;
      const assignment = assignments.get(memberId)!;

      // Find or create topic partition group
      let topicPartitions = assignment.partitions.find(
        tp => tp.topicId === partition.topicId
      );

      if (!topicPartitions) {
        topicPartitions = {
          topicId: partition.topicId,
          topicName: partition.topicName,
          partitionIds: [],
        };
        assignment.partitions.push(topicPartitions);
      }

      topicPartitions.partitionIds.push(partition.partitionId);
    }

    return {
      assignments: Array.from(assignments.values()),
      timestamp: Date.now(),
    };
  }
}

/**
 * Sticky assignment strategy (simplified)
 *
 * Attempts to minimize partition movement during rebalancing
 */
export class StickyAssignment {
  /**
   * Assign partitions using sticky strategy
   */
  static assign(
    generation: number,
    members: ConsumerMember[],
    topics: Array<{ topicId: string; topicName: string; partitionCount: number }>,
    _previousAssignments?: Map<string, MemberAssignment>
  ): AssignmentResult {
    // For simplicity, use round-robin but prefer previous assignments
    const assignments = RoundRobinAssignment.assign(generation, members, topics);

    // Could implement stickiness logic here
    // For now, just return round-robin

    return assignments;
  }
}

/**
 * Assignment strategy factory
 */
export class AssignmentStrategyFactory {
  static createStrategy(strategy: string) {
    switch (strategy.toLowerCase()) {
      case 'range':
        return RangeAssignment;
      case 'round_robin':
      case 'roundrobin':
        return RoundRobinAssignment;
      case 'sticky':
        return StickyAssignment;
      default:
        return RangeAssignment; // Default
    }
  }

  static isValidStrategy(strategy: string): boolean {
    return ['range', 'round_robin', 'roundrobin', 'sticky'].includes(strategy.toLowerCase());
  }
}

/**
 * Validate partition assignment
 */
export function validateAssignment(
  assignment: MemberAssignment,
  _memberCount: number,
  topicPartitionCounts: Map<string, number>
): boolean {
  if (!assignment) return false;
  if (!assignment.memberId || assignment.memberId.length === 0) return false;
  if (typeof assignment.generation !== 'number' || assignment.generation < 0) return false;
  if (!Array.isArray(assignment.partitions)) return false;

  for (const topicPartitions of assignment.partitions) {
    if (!topicPartitions.topicId || !topicPartitions.topicName) return false;
    if (!Array.isArray(topicPartitions.partitionIds)) return false;

    const maxPartition = topicPartitionCounts.get(topicPartitions.topicId) ?? 0;
    for (const partitionId of topicPartitions.partitionIds) {
      if (typeof partitionId !== 'number' || partitionId < 0 || partitionId >= maxPartition) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Check for partition overlap in assignments
 */
export function checkPartitionOverlap(assignments: MemberAssignment[]): boolean {
  const assignedPartitions = new Set<string>();

  for (const assignment of assignments) {
    for (const topic of assignment.partitions) {
      for (const partition of topic.partitionIds) {
        const key = `${topic.topicId}:${partition}`;
        if (assignedPartitions.has(key)) {
          return true; // Overlap found
        }
        assignedPartitions.add(key);
      }
    }
  }

  return false; // No overlap
}

/**
 * Calculate partition coverage
 */
export function calculateCoverage(
  assignments: MemberAssignment[],
  topicPartitionCounts: Map<string, number>
): Map<string, number> {
  const coverage = new Map<string, number>();

  for (const topic of topicPartitionCounts.keys()) {
    coverage.set(topic, 0);
  }

  for (const assignment of assignments) {
    for (const topic of assignment.partitions) {
      coverage.set(topic.topicId, (coverage.get(topic.topicId) ?? 0) + topic.partitionIds.length);
    }
  }

  return coverage;
}
