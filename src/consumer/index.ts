/**
 * Consumer module exports
 *
 * Phase 6: Consumer Groups & Offset Management
 */

// Types
export type {
  GroupState,
  MemberState,
  AssignmentStrategy,
  ConsumerMember,
  MemberAssignment,
  ConsumerGroup,
  CommittedOffset,
  OffsetCommitRequest,
  OffsetCommitResponse,
  OffsetFetchRequest,
  OffsetFetchResponse,
  JoinGroupRequest,
  JoinGroupResponse,
  SyncGroupRequest,
  SyncGroupResponse,
  HeartbeatRequest,
  HeartbeatResponse,
  LeaveGroupRequest,
  LeaveGroupResponse,
  RebalanceGeneration,
  RebalanceMetrics,
} from './consumer-group-types.js';

export {
  ConsumerErrorCode,
  validateConsumerGroup,
  validateConsumerMember,
  validateCommittedOffset,
} from './consumer-group-types.js';

// Managers
export { ConsumerGroupManager } from './consumer-group-manager.js';
export { OffsetManager } from './offset-manager.js';

// Assignment strategies
export type { AssignmentResult } from './partition-assignment.js';

export {
  RangeAssignment,
  RoundRobinAssignment,
  StickyAssignment,
  AssignmentStrategyFactory,
  validateAssignment,
  checkPartitionOverlap,
  calculateCoverage,
} from './partition-assignment.js';

// Coordinator
export { GroupCoordinator } from './group-coordinator.js';
