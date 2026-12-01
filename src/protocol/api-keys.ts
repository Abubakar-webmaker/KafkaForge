/**
 * API key definitions and version support
 *
 * API keys identify different request types in the protocol
 * Each API has minimum and maximum supported versions
 */

/**
 * Kafka-compatible API keys
 * Values must match Kafka protocol to maintain compatibility
 */
export enum ApiKey {
  // Cluster Coordinator APIs
  PRODUCE = 0,
  FETCH = 1,
  OFFSET = 2,
  METADATA = 3,
  LEADER_AND_ISR = 4,
  STOP_REPLICA = 5,
  UPDATE_METADATA = 6,
  CONTROLLED_SHUTDOWN = 7,

  // Client APIs
  OFFSET_COMMIT = 8,
  OFFSET_FETCH = 9,
  FIND_COORDINATOR = 10,
  JOIN_GROUP = 11,
  HEARTBEAT = 12,
  LEAVE_GROUP = 13,
  SYNC_GROUP = 14,
  DESCRIBE_GROUPS = 15,
  LIST_GROUPS = 16,
  SASL_HANDSHAKE = 17,
  API_VERSIONS = 18,

  // Admin APIs
  CREATE_TOPICS = 19,
  DELETE_TOPICS = 20,
}

/**
 * API version range for each key
 * Defines which versions are supported for each API
 */
export interface ApiVersionRange {
  key: ApiKey;
  name: string;
  minVersion: number;
  maxVersion: number;
}

/**
 * Supported API versions
 * Phase 2 starts with minimal APIs: just API_VERSIONS for now
 * Other APIs defined for future implementation
 */
export const SUPPORTED_APIS: Record<ApiKey, ApiVersionRange> = {
  [ApiKey.PRODUCE]: {
    key: ApiKey.PRODUCE,
    name: 'Produce',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.FETCH]: {
    key: ApiKey.FETCH,
    name: 'Fetch',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.OFFSET]: {
    key: ApiKey.OFFSET,
    name: 'Offset',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.METADATA]: {
    key: ApiKey.METADATA,
    name: 'Metadata',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.LEADER_AND_ISR]: {
    key: ApiKey.LEADER_AND_ISR,
    name: 'LeaderAndIsr',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.STOP_REPLICA]: {
    key: ApiKey.STOP_REPLICA,
    name: 'StopReplica',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.UPDATE_METADATA]: {
    key: ApiKey.UPDATE_METADATA,
    name: 'UpdateMetadata',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.CONTROLLED_SHUTDOWN]: {
    key: ApiKey.CONTROLLED_SHUTDOWN,
    name: 'ControlledShutdown',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.OFFSET_COMMIT]: {
    key: ApiKey.OFFSET_COMMIT,
    name: 'OffsetCommit',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.OFFSET_FETCH]: {
    key: ApiKey.OFFSET_FETCH,
    name: 'OffsetFetch',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.FIND_COORDINATOR]: {
    key: ApiKey.FIND_COORDINATOR,
    name: 'FindCoordinator',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.JOIN_GROUP]: {
    key: ApiKey.JOIN_GROUP,
    name: 'JoinGroup',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.HEARTBEAT]: {
    key: ApiKey.HEARTBEAT,
    name: 'Heartbeat',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.LEAVE_GROUP]: {
    key: ApiKey.LEAVE_GROUP,
    name: 'LeaveGroup',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.SYNC_GROUP]: {
    key: ApiKey.SYNC_GROUP,
    name: 'SyncGroup',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.DESCRIBE_GROUPS]: {
    key: ApiKey.DESCRIBE_GROUPS,
    name: 'DescribeGroups',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.LIST_GROUPS]: {
    key: ApiKey.LIST_GROUPS,
    name: 'ListGroups',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.SASL_HANDSHAKE]: {
    key: ApiKey.SASL_HANDSHAKE,
    name: 'SaslHandshake',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.API_VERSIONS]: {
    key: ApiKey.API_VERSIONS,
    name: 'ApiVersions',
    minVersion: 0,
    maxVersion: 1,
  },
  [ApiKey.CREATE_TOPICS]: {
    key: ApiKey.CREATE_TOPICS,
    name: 'CreateTopics',
    minVersion: 0,
    maxVersion: 0,
  },
  [ApiKey.DELETE_TOPICS]: {
    key: ApiKey.DELETE_TOPICS,
    name: 'DeleteTopics',
    minVersion: 0,
    maxVersion: 0,
  },
};

/**
 * Check if API key is supported
 */
export function isApiKeySupported(key: number): key is ApiKey {
  return Object.values(ApiKey).includes(key);
}

/**
 * Get API version range for a key
 */
export function getApiVersionRange(key: ApiKey): ApiVersionRange | undefined {
  return SUPPORTED_APIS[key];
}

/**
 * Check if a specific API version is supported
 */
export function isApiVersionSupported(key: ApiKey, version: number): boolean {
  const range = getApiVersionRange(key);
  if (!range) return false;
  return version >= range.minVersion && version <= range.maxVersion;
}

/**
 * Get human-readable API name
 */
export function getApiName(key: ApiKey): string {
  const range = SUPPORTED_APIS[key];
  return range?.name ?? `Unknown(${key})`;
}
