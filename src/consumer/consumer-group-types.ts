/**
 * Consumer group types aur interfaces
 *
 * Phase 6: Consumer Groups & Offset Management
 */

/**
 * Consumer group state
 */
export type GroupState = 'EMPTY' | 'STABLE' | 'PREPARING_REBALANCE' | 'COMPLETING_REBALANCE' | 'DEAD';

/**
 * Member state within group
 */
export type MemberState = 'JOINING' | 'ACTIVE' | 'LEAVING';

/**
 * Partition assignment strategy
 */
export type AssignmentStrategy = 'range' | 'round_robin' | 'sticky';

/**
 * Consumer member
 *
 * Represents individual consumer in group
 */
export interface ConsumerMember {
  memberId: string; // Unique identifier
  consumerId: string; // User-specified consumer ID
  brokerURI?: string; // Broker this member is connected to
  state: MemberState;
  joinedAt: number; // Timestamp when joined
  lastHeartbeat: number; // Last heartbeat timestamp
  metadata?: Buffer; // Member-specific metadata
}

/**
 * Assigned partitions for consumer
 */
export interface MemberAssignment {
  memberId: string;
  partitions: Array<{
    topicId: string;
    topicName: string;
    partitionIds: number[];
  }>;
  generation: number; // Assignment generation
}

/**
 * Consumer group metadata
 */
export interface ConsumerGroup {
  groupId: string;
  state: GroupState;
  generation: number; // Group generation ID
  protocol?: string; // Assignment protocol
  protocolType?: string; // e.g., 'consumer'
  members: Map<string, ConsumerMember>;
  assignments: Map<string, MemberAssignment>; // Current assignments
  createdAt: number;
  updatedAt: number;
}

/**
 * Committed offset
 */
export interface CommittedOffset {
  groupId: string;
  topicId: string;
  topicName: string;
  partitionId: number;
  offset: number;
  generation: number;
  metadata?: string; // User metadata for commit
  committedAt: number;
  commitedBy: string; // Member ID who committed
}

/**
 * Offset commit request
 */
export interface OffsetCommitRequest {
  groupId: string;
  generation: number;
  memberId: string;
  retentionTimeMs?: number;
  commits: Array<{
    topicId: string;
    topicName: string;
    partitionId: number;
    offset: number;
    metadata?: string;
  }>;
}

/**
 * Offset commit response
 */
export interface OffsetCommitResponse {
  groupId: string;
  errorCode: number;
  commits: Array<{
    topicId: string;
    topicName: string;
    partitionId: number;
    errorCode: number;
  }>;
}

/**
 * Offset fetch request
 */
export interface OffsetFetchRequest {
  groupId: string;
  topicPartitions: Array<{
    topicId: string;
    topicName: string;
    partitionIds: number[];
  }>;
}

/**
 * Offset fetch response
 */
export interface OffsetFetchResponse {
  groupId: string;
  offsets: Array<{
    topicId: string;
    topicName: string;
    partitionId: number;
    offset: number;
    metadata?: string;
    errorCode: number;
  }>;
  errorCode: number;
}

/**
 * Join group request
 */
export interface JoinGroupRequest {
  groupId: string;
  consumerId: string;
  sessionTimeoutMs: number;
  rebalanceTimeoutMs?: number;
  protocols: Array<{
    name: string;
    metadata: Buffer;
  }>;
}

/**
 * Join group response
 */
export interface JoinGroupResponse {
  errorCode: number;
  generation: number;
  groupProtocol: string;
  leaderId: string; // Member ID of chosen leader
  memberId: string; // This member's ID
  members: Array<{
    memberId: string;
    metadata: Buffer;
  }>;
}

/**
 * Sync group request
 */
export interface SyncGroupRequest {
  groupId: string;
  generation: number;
  memberId: string;
  assignments: Array<{
    memberId: string;
    assignment: Buffer; // Encoded assignment
  }>;
}

/**
 * Sync group response
 */
export interface SyncGroupResponse {
  errorCode: number;
  assignment: Buffer; // Member's assignment
}

/**
 * Heartbeat request
 */
export interface HeartbeatRequest {
  groupId: string;
  generation: number;
  memberId: string;
}

/**
 * Heartbeat response
 */
export interface HeartbeatResponse {
  errorCode: number;
}

/**
 * Leave group request
 */
export interface LeaveGroupRequest {
  groupId: string;
  memberId: string;
}

/**
 * Leave group response
 */
export interface LeaveGroupResponse {
  errorCode: number;
}

/**
 * Error codes for consumer APIs
 */
export enum ConsumerErrorCode {
  NO_ERROR = 0,
  UNKNOWN_MEMBER_ID = 25,
  ILLEGAL_GENERATION = 22,
  REBALANCE_IN_PROGRESS = 27,
  ILLEGAL_PROTOCOL = 34,
  UNKNOWN_TOPIC_OR_PART = 3,
  INVALID_SESSION_TIMEOUT = 26,
  NOT_COORDINATOR = 16,
  ILLEGAL_SASL_STATE = 34,
  NOT_AUTHORIZED = 29,
  COORDINATOR_NOT_AVAILABLE = 15,
  COORDINATOR_LOAD_IN_PROGRESS = 14,
  NOT_ENOUGH_REPLICAS = 19,
  GROUP_LOAD_IN_PROGRESS = 42,
  GROUP_COORDINATOR_NOT_AVAILABLE = 15,
}

/**
 * Rebalance generation
 */
export interface RebalanceGeneration {
  generation: number;
  timestamp: number;
  reason: 'MEMBER_JOINED' | 'MEMBER_LEFT' | 'TIMEOUT' | 'ADMIN_INITIATED';
  membersChanged: string[]; // Member IDs that changed
}

/**
 * Rebalance metrics
 */
export interface RebalanceMetrics {
  rebalanceCount: number;
  lastRebalanceTime: number;
  rebalanceLatencyMs: number;
  currentGeneration: number;
  stableTime: number;
}

/**
 * Validate consumer group
 */
export function validateConsumerGroup(group: ConsumerGroup): boolean {
  if (!group) return false;
  if (!group.groupId || group.groupId.length === 0) return false;
  if (!['EMPTY', 'STABLE', 'PREPARING_REBALANCE', 'COMPLETING_REBALANCE', 'DEAD'].includes(group.state)) return false;
  if (typeof group.generation !== 'number' || group.generation < 0) return false;
  if (!(group.members instanceof Map)) return false;
  if (!(group.assignments instanceof Map)) return false;

  return true;
}

/**
 * Validate consumer member
 */
export function validateConsumerMember(member: ConsumerMember): boolean {
  if (!member) return false;
  if (!member.memberId || member.memberId.length === 0) return false;
  if (!member.consumerId || member.consumerId.length === 0) return false;
  if (!['JOINING', 'ACTIVE', 'LEAVING'].includes(member.state)) return false;
  if (typeof member.joinedAt !== 'number' || member.joinedAt < 0) return false;
  if (typeof member.lastHeartbeat !== 'number' || member.lastHeartbeat < 0) return false;

  return true;
}

/**
 * Validate committed offset
 */
export function validateCommittedOffset(offset: CommittedOffset): boolean {
  if (!offset) return false;
  if (!offset.groupId || !offset.topicId || !offset.topicName) return false;
  if (typeof offset.partitionId !== 'number' || offset.partitionId < 0) return false;
  if (typeof offset.offset !== 'number' || offset.offset < 0) return false;
  if (typeof offset.generation !== 'number' || offset.generation < 0) return false;

  return true;
}
