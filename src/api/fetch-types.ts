/**
 * Fetch API types aur models
 *
 * Kafka-compatible Fetch API v0
 */

/**
 * Fetch isolation level
 *
 * read_uncommitted: Read data regardless of ISR status
 * read_committed: Read only committed data (up to high watermark)
 */
export type FetchIsolationLevel = 'read_uncommitted' | 'read_committed';

/**
 * Topic fetch data - partition fetch requests for one topic
 */
export interface FetchTopicData {
  topicId: string;
  topicName: string;
  partitions: FetchPartitionData[];
}

/**
 * Partition fetch data - offset range for one partition
 */
export interface FetchPartitionData {
  partitionId: number;
  fetchOffset: number;
  maxBytes: number;
}

/**
 * Fetch request (API v0)
 *
 * Wire format v0:
 * - replica_id: int32 (-1 for client)
 * - max_wait_time: int32
 * - min_bytes: int32
 * - topics: array of topic
 *   - name: string
 *   - partitions: array of partition
 *     - partition: int32
 *     - fetch_offset: int64
 *     - max_bytes: int32
 */
export interface FetchRequest {
  correlationId: number;
  clientId: string | null;
  replicaId: number; // -1 for consumer
  maxWaitTimeMs: number;
  minBytes: number;
  isolationLevel: FetchIsolationLevel;
  topicData: FetchTopicData[];
}

/**
 * Fetched record from partition
 */
export interface FetchedRecord {
  offset: number;
  key: Buffer | null;
  value: Buffer | null;
  headers: Array<{ key: string; value: Buffer | null }>;
  timestamp: number;
  leaderEpoch?: number;
}

/**
 * Partition fetch response
 */
export interface FetchPartitionResponse {
  partitionId: number;
  errorCode: number;
  highWatermark: number;
  records: FetchedRecord[];
  lastStableOffset?: number;
}

/**
 * Topic fetch response
 */
export interface FetchTopicResponse {
  topicId: string;
  topicName: string;
  partitions: FetchPartitionResponse[];
}

/**
 * Fetch response (API v0)
 *
 * Wire format v0:
 * - topics: array of topic
 *   - name: string
 *   - partitions: array of partition
 *     - partition: int32
 *     - error_code: int16
 *     - high_watermark: int64
 *     - message_set: bytes (record batch)
 */
export interface FetchResponse {
  correlationId: number;
  topicResponses: FetchTopicResponse[];
  throttleTimeMs?: number;
}

/**
 * Error codes for Fetch API
 */
export enum FetchErrorCode {
  NO_ERROR = 0,
  UNKNOWN_TOPIC_OR_PART = 3,
  OFFSET_OUT_OF_RANGE = 1,
  INVALID_TOPIC_EXCEPTION = 17,
  BROKER_NOT_AVAILABLE = 8,
  REPLICA_NOT_AVAILABLE = 9,
  NOT_LEADER_FOR_PARTITION = 6,
  REQUEST_TIMED_OUT = 7,
  FENCED_LEADER_EPOCH = 34,
  UNKNOWN_LEADER_EPOCH = 36,
}

/**
 * Validate Fetch request
 */
export function validateFetchRequest(request: FetchRequest): boolean {
  if (!request) return false;
  if (typeof request.replicaId !== 'number') return false;
  if (typeof request.maxWaitTimeMs !== 'number' || request.maxWaitTimeMs < 0) return false;
  if (typeof request.minBytes !== 'number' || request.minBytes < 0) return false;
  if (!['read_committed', 'read_uncommitted'].includes(request.isolationLevel)) return false;
  if (!Array.isArray(request.topicData)) return false;

  for (const topic of request.topicData) {
    if (!topic.topicId || !topic.topicName) return false;
    if (!Array.isArray(topic.partitions)) return false;

    for (const partition of topic.partitions) {
      if (typeof partition.partitionId !== 'number' || partition.partitionId < 0) return false;
      if (typeof partition.fetchOffset !== 'number' || partition.fetchOffset < 0) return false;
      if (typeof partition.maxBytes !== 'number' || partition.maxBytes <= 0) return false;
    }
  }

  return true;
}

/**
 * Encode Fetch request to buffer
 */
export function encodeFetchRequest(request: FetchRequest): Buffer {
  const { BinaryWriter } = require('../protocol/writer.js');
  const writer = new BinaryWriter();

  // Write replica_id
  writer.writeInt32(request.replicaId);

  // Write max_wait_time
  writer.writeInt32(request.maxWaitTimeMs);

  // Write min_bytes
  writer.writeInt32(request.minBytes);

  // Write topics array
  writer.writeInt32(request.topicData.length);

  for (const topic of request.topicData) {
    // Write topic name
    writer.writeString(topic.topicName);

    // Write partitions array
    writer.writeInt32(topic.partitions.length);

    for (const partition of topic.partitions) {
      // Write partition id
      writer.writeInt32(partition.partitionId);

      // Write fetch offset
      writer.writeInt64(partition.fetchOffset);

      // Write max bytes
      writer.writeInt32(partition.maxBytes);
    }
  }

  return writer.getBuffer();
}

/**
 * Decode Fetch request from buffer
 */
export async function decodeFetchRequest(
  buffer: Buffer,
  correlationId: number,
  clientId: string | null
): Promise<FetchRequest> {
  const { BinaryReader } = await import('../protocol/reader.js');
  const reader = new BinaryReader(buffer);

  // Read replica_id
  const replicaId = reader.readInt32();

  // Read max_wait_time
  const maxWaitTimeMs = reader.readInt32();

  // Read min_bytes
  const minBytes = reader.readInt32();

  // Read topics array
  const topicsCount = reader.readInt32();
  const topicData: FetchTopicData[] = [];

  for (let i = 0; i < topicsCount; i++) {
    // Read topic name
    const topicName = reader.readString();

    // Read partitions array
    const partitionsCount = reader.readInt32();
    const partitions: FetchPartitionData[] = [];

    for (let j = 0; j < partitionsCount; j++) {
      // Read partition id
      const partitionId = reader.readInt32();

      // Read fetch offset
      const fetchOffset = reader.readInt64();

      // Read max bytes
      const maxBytes = reader.readInt32();

      partitions.push({
        partitionId,
        fetchOffset: Number(fetchOffset),
        maxBytes,
      });
    }

    topicData.push({
      topicId: `${topicName}-0`,
      topicName: topicName ?? '',
      partitions,
    });
  }

  return {
    correlationId,
    clientId,
    replicaId,
    maxWaitTimeMs,
    minBytes,
    isolationLevel: 'read_uncommitted',
    topicData,
  };
}

/**
 * Encode Fetch response to buffer
 */
export async function encodeFetchResponse(response: FetchResponse): Promise<Buffer> {
  const { BinaryWriter } = await import('../protocol/writer.js');
  const writer = new BinaryWriter();

  // Write topics array
  writer.writeInt32(response.topicResponses.length);

  for (const topic of response.topicResponses) {
    // Write topic name
    writer.writeString(topic.topicName);

    // Write partitions array
    writer.writeInt32(topic.partitions.length);

    for (const partition of topic.partitions) {
      // Write partition id
      writer.writeInt32(partition.partitionId);

      // Write error code
      writer.writeInt16(partition.errorCode);

      // Write high watermark
      writer.writeInt64(BigInt(partition.highWatermark));

      // Encode records as bytes
      const { encodeBatch } = await import('./record-batch.js');
      let recordsBuffer = Buffer.alloc(0);

      for (const record of partition.records) {
        const batch = {
          baseOffset: record.offset,
          records: [record],
          attributes: { compression: 'none' as const, timestampType: 'create' as const, isControlBatch: false },
        };
        const encoded = encodeBatch(batch);
        recordsBuffer = Buffer.concat([recordsBuffer, encoded]);
      }

      // Write message set bytes
      writer.writeBytes(recordsBuffer);
    }
  }

  // Write throttle time ms (v1+)
  if (response.throttleTimeMs !== undefined) {
    writer.writeInt32(response.throttleTimeMs);
  }

  return writer.getBuffer();
}
