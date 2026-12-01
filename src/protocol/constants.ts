/**
 * Binary protocol constants
 *
 * Based on Apache Kafka's wire protocol design principles
 * but implemented from scratch for KafkaForge
 */

/**
 * Frame structure constants
 * All sizes in bytes
 */
export const PROTOCOL_CONSTANTS = {
  // Frame header: [frame_length: int32]
  FRAME_LENGTH_SIZE: 4,

  // Minimum frame size: frame_length field itself is not counted
  // Minimum request: correlation_id (4) + api_key (2) + api_version (2) = 8
  MIN_FRAME_SIZE: 8,

  // Maximum frame size: 32 MB (default Kafka uses 1 MB, we're more generous)
  MAX_FRAME_SIZE: 32 * 1024 * 1024,

  // Request header minimum size:
  // - api_key: int16 (2 bytes)
  // - api_version: int16 (2 bytes)
  // - correlation_id: int32 (4 bytes)
  // - client_id_length: int16 (2 bytes) + at least 0 bytes for client_id
  MIN_REQUEST_HEADER_SIZE: 10,
};

/**
 * Byte order constants
 */
export const BYTE_ORDER = {
  // Network byte order (big-endian)
  BIG_ENDIAN: 'BE',
  LITTLE_ENDIAN: 'LE',
} as const;

/**
 * Integer size constants
 */
export const INTEGER_SIZES = {
  INT8: 1,
  INT16: 2,
  INT32: 4,
  INT64: 8,
  UINT8: 1,
  UINT16: 2,
  UINT32: 4,
} as const;

/**
 * Integer range constants
 */
export const INTEGER_RANGES = {
  INT8_MIN: -(2 ** 7),
  INT8_MAX: 2 ** 7 - 1,
  INT16_MIN: -(2 ** 15),
  INT16_MAX: 2 ** 15 - 1,
  INT32_MIN: -(2 ** 31),
  INT32_MAX: 2 ** 31 - 1,
  UINT8_MAX: 2 ** 8 - 1,
  UINT16_MAX: 2 ** 16 - 1,
  UINT32_MAX: 2 ** 32 - 1,
  INT64_MIN: -(2n ** 63n),
  INT64_MAX: 2n ** 63n - 1n,
  UINT64_MAX: 2n ** 64n - 1n,
} as const;

/**
 * API version constants
 */
export const API_VERSION_CONSTANTS = {
  // Minimum supported API version
  MIN_VERSION: 0,

  // Maximum supported API version (expand as new APIs are added)
  MAX_VERSION: 0,
} as const;

/**
 * Connection constants
 */
export const CONNECTION_CONSTANTS = {
  // Default socket timeout: 30 seconds
  DEFAULT_SOCKET_TIMEOUT_MS: 30 * 1000,

  // Default maximum connections per server
  DEFAULT_MAX_CONNECTIONS: 1000,

  // Connection ID prefix length
  CONNECTION_ID_LENGTH: 16,
} as const;
