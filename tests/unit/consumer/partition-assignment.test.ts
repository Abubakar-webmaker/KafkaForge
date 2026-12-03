/**
 * Partition Assignment tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RangeAssignment,
  RoundRobinAssignment,
  AssignmentStrategyFactory,
  validateAssignment,
  checkPartitionOverlap,
  calculateCoverage,
} from '../../../src/consumer/partition-assignment.js';
import type { ConsumerMember } from '../../../src/consumer/consumer-group-types.js';

function createTestMember(id: number): ConsumerMember {
  return {
    memberId: `member-${id}`,
    consumerId: `consumer-${id}`,
    state: 'ACTIVE',
    joinedAt: Date.now(),
    lastHeartbeat: Date.now(),
  };
}

test('Assignment - Range assignment basic', () => {
  const members = [createTestMember(1), createTestMember(2)];
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 4 },
  ];

  const result = RangeAssignment.assign(0, members, topics);

  assert.equal(result.assignments.length, 2);
  assert.ok(result.assignments[0]?.partitions.length > 0);
});

test('Assignment - Range assignment distributes all partitions', () => {
  const members = [createTestMember(1), createTestMember(2), createTestMember(3)];
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 6 },
  ];

  const result = RangeAssignment.assign(0, members, topics);

  let totalPartitions = 0;
  for (const assignment of result.assignments) {
    for (const topic of assignment.partitions) {
      totalPartitions += topic.partitionIds.length;
    }
  }

  assert.equal(totalPartitions, 6);
});

test('Assignment - Round-robin assignment basic', () => {
  const members = [createTestMember(1), createTestMember(2)];
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 4 },
  ];

  const result = RoundRobinAssignment.assign(0, members, topics);

  assert.equal(result.assignments.length, 2);
  assert.ok(result.assignments[0]?.partitions.length > 0);
});

test('Assignment - Round-robin distributes all partitions', () => {
  const members = [createTestMember(1), createTestMember(2)];
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 4 },
  ];

  const result = RoundRobinAssignment.assign(0, members, topics);

  let totalPartitions = 0;
  for (const assignment of result.assignments) {
    for (const topic of assignment.partitions) {
      totalPartitions += topic.partitionIds.length;
    }
  }

  assert.equal(totalPartitions, 4);
});

test('Assignment - Multiple topics', () => {
  const members = [createTestMember(1), createTestMember(2)];
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 2 },
    { topicId: 'topic-2', topicName: 'topic-2', partitionCount: 2 },
  ];

  const result = RangeAssignment.assign(0, members, topics);

  let totalPartitions = 0;
  for (const assignment of result.assignments) {
    for (const topic of assignment.partitions) {
      totalPartitions += topic.partitionIds.length;
    }
  }

  assert.equal(totalPartitions, 4);
});

test('Assignment - Single member gets all partitions', () => {
  const members = [createTestMember(1)];
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 4 },
  ];

  const result = RangeAssignment.assign(0, members, topics);

  assert.equal(result.assignments.length, 1);
  const partitions = result.assignments[0]?.partitions[0]?.partitionIds ?? [];
  assert.equal(partitions.length, 4);
});

test('Assignment - Many members fewer partitions', () => {
  const members = Array.from({ length: 10 }, (_, i) => createTestMember(i + 1));
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 4 },
  ];

  const result = RangeAssignment.assign(0, members, topics);

  // Some members may have no partitions
  const membersWithPartitions = result.assignments.filter(
    a => a.partitions.length > 0
  );

  assert.ok(membersWithPartitions.length > 0);
  assert.ok(membersWithPartitions.length <= 4);
});

test('Assignment - Generation tracking', () => {
  const members = [createTestMember(1)];
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 2 },
  ];

  const result = RangeAssignment.assign(5, members, topics);

  assert.equal(result.assignments[0]?.generation, 5);
});

test('Assignment - Deterministic (same input, same output)', () => {
  const members = [createTestMember(1), createTestMember(2)];
  const topics = [
    { topicId: 'topic-1', topicName: 'topic-1', partitionCount: 4 },
  ];

  const result1 = RangeAssignment.assign(0, members, topics);
  const result2 = RangeAssignment.assign(0, members, topics);

  assert.deepEqual(result1.assignments, result2.assignments);
});

test('Assignment - Strategy factory for range', () => {
  const strategy = AssignmentStrategyFactory.createStrategy('range');
  assert.equal(strategy, RangeAssignment);
});

test('Assignment - Strategy factory for round-robin', () => {
  const strategy = AssignmentStrategyFactory.createStrategy('round_robin');
  assert.equal(strategy, RoundRobinAssignment);
});

test('Assignment - Strategy factory validation', () => {
  assert.equal(AssignmentStrategyFactory.isValidStrategy('range'), true);
  assert.equal(AssignmentStrategyFactory.isValidStrategy('round_robin'), true);
  assert.equal(AssignmentStrategyFactory.isValidStrategy('roundrobin'), true);
  assert.equal(AssignmentStrategyFactory.isValidStrategy('invalid'), false);
});

test('Assignment - Validate valid assignment', () => {
  const assignment = {
    memberId: 'member-1',
    partitions: [
      { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [0, 1] },
    ],
    generation: 0,
  };

  const topicCounts = new Map([['topic-1', 2]]);

  assert.equal(validateAssignment(assignment, 1, topicCounts), true);
});

test('Assignment - Reject invalid partition ID', () => {
  const assignment = {
    memberId: 'member-1',
    partitions: [
      { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [0, 5] }, // 5 exceeds max
    ],
    generation: 0,
  };

  const topicCounts = new Map([['topic-1', 4]]);

  assert.equal(validateAssignment(assignment, 1, topicCounts), false);
});

test('Assignment - Check partition overlap detected', () => {
  const assignments = [
    {
      memberId: 'member-1',
      partitions: [
        { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [0, 1] },
      ],
      generation: 0,
    },
    {
      memberId: 'member-2',
      partitions: [
        { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [1, 2] }, // Overlap at 1
      ],
      generation: 0,
    },
  ];

  assert.equal(checkPartitionOverlap(assignments), true);
});

test('Assignment - Check no overlap', () => {
  const assignments = [
    {
      memberId: 'member-1',
      partitions: [
        { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [0, 1] },
      ],
      generation: 0,
    },
    {
      memberId: 'member-2',
      partitions: [
        { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [2, 3] },
      ],
      generation: 0,
    },
  ];

  assert.equal(checkPartitionOverlap(assignments), false);
});

test('Assignment - Calculate coverage', () => {
  const assignments = [
    {
      memberId: 'member-1',
      partitions: [
        { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [0, 1] },
      ],
      generation: 0,
    },
    {
      memberId: 'member-2',
      partitions: [
        { topicId: 'topic-1', topicName: 'topic-1', partitionIds: [2, 3] },
      ],
      generation: 0,
    },
  ];

  const topicCounts = new Map([['topic-1', 4]]);
  const coverage = calculateCoverage(assignments, topicCounts);

  assert.equal(coverage.get('topic-1'), 4);
});
