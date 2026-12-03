/**
 * Produce API types aur models
 *
 * Kafka-compatible Produce API v0
 */

import type { RecordBatch } from './record-batch.js';

/**
 * Producer acknowledgement mode
 *
 * -1 (all): Wait for all in-sync replicas
 * 0: No acknowledgement
 * 1: Wait for leader
 */
export type ProducerAcks = -1 | 0 | 1;

/**
 * Topic produce data - records for one topic
 */
export interface ProduceTopicData {
  topicId: string;
  topicName: string;
  partitions: ProducePartitionData[];
}

/**
 * Partition produce data - batches for one partition
 */
export interface ProducePartitionData {
  partitionId: number;
  recordBatches: RecordBatch[];
}

/**
 * Produce request (API v0)
 *
 * Wire format v0:
 * - required_acks: int16
 * - timeout_ms: int32
 * - topics: array of topic
 *   - name: string
 *   - partitions: array of partition
 *     - partition: int32
 *     - message_set: bytes
 */
export interface ProduceRequest {
  correlationId: number;
  clientId: string | null;
  requiredAcks: ProducerAcks;
  timeoutMs: number;
  topicData: ProduceTopicData[];
}

/**
 * Partition produce response
 */
export interface ProducePartitionResponse {
  partitionId: number;
  errorCode: number;
  baseOffset: number;
  logAppendTimeMs?: number;
}

/**
 * Topic produce response
 */
export interface ProduceTopicResponse {
  topicId: string;
  topicName: string;
  partitions: ProducePartitionResponse[];
}

/**
 * Produce response (API v0)
 *
 * Wire format v0:
 * - topics: array of topic
 *   - name: string
 *   - partitions: array of partition
 *     - partition: int32
 *     - error_code: int16
 *     - base_offset: int64
 */
export interface ProduceResponse {
  correlationId: number;
  topicResponses: ProduceTopicResponse[];
  throttleTimeMs?: number;
}

/**
 * Error codes for Produce API
 */
export enum ProduceErrorCode {
  NO_ERROR = 0,
  UNKNOWN_TOPIC_OR_PART = 3,
  INVALID_REQUIRED_ACKS = 21,
  UNSUPPORTED_COMPRESSION_TYPE = 4,
  BROKER_NOT_AVAILABLE = 8,
  REPLICA_NOT_AVAILABLE = 9,
  NOT_LEADER_FOR_PARTITION = 6,
  REQUEST_TIMED_OUT = 7,
  INVALID_TOPIC_EXCEPTION = 17,
  RECORD_LIST_TOO_LARGE = 18,
  NOT_ENOUGH_REPLICAS = 19,
  NOT_ENOUGH_REPLICAS_AFTER_APPEND = 22,
}

/**
 * Validate Produce request
 */
export function validateProduceRequest(request: ProduceRequest): boolean {
  if (!request) return false;
  if (typeof request.requiredAcks !== 'number') return false;
  if (![0, 1, -1].includes(request.requiredAcks)) return false;
  if (typeof request.timeoutMs !== 'number' || request.timeoutMs < 0) return false;
  if (!Array.isArray(request.topicData)) return false;

  for (const topic of request.topicData) {
    if (!topic.topicId || !topic.topicName) return false;
    if (!Array.isArray(topic.partitions)) return false;

    for (const partition of topic.partitions) {
      if (typeof partition.partitionId !== 'number' || partition.partitionId < 0) return false;
      if (!Array.isArray(partition.recordBatches)) return false;
    }
  }

  return true;
}

/**
 * Encode Produce request to buffer
 */
export async function encodeProduceRequest(request: ProduceRequest): Promise<Buffer> {
  const { BinaryWriter } = await import('../protocol/writer.js');
  const writer = new BinaryWriter();

  // Write required_acks
  writer.writeInt16(request.requiredAcks);

  // Write timeout_ms
  writer.writeInt32(request.timeoutMs);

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

      // Encode record batches as bytes
      const { encodeBatch } = await import('./record-batch.js');
      let batchesBuffer = Buffer.alloc(0);

      for (const batch of partition.recordBatches) {
        const encoded = encodeBatch(batch);
        batchesBuffer = Buffer.concat([batchesBuffer, encoded]);
      }

      // Write message set bytes
      writer.writeBytes(batchesBuffer);
    }
  }

  return writer.getBuffer();
}

/**
 * Decode Produce request from buffer
 */
export async function decodeProduceRequest(
  buffer: Buffer,
  correlationId: number,
  clientId: string | null
): Promise<ProduceRequest> {
  const { BinaryReader } = await import('../protocol/reader.js');
  const reader = new BinaryReader(buffer);

  // Read required_acks
  const requiredAcks = reader.readInt16() as ProducerAcks;

  // Read timeout_ms
  const timeoutMs = reader.readInt32();

  // Read topics array
  const topicsCount = reader.readInt32();
  const topicData: ProduceTopicData[] = [];

  for (let i = 0; i < topicsCount; i++) {
    // Read topic name
    const topicName = reader.readString();

    // Read partitions array
    const partitionsCount = reader.readInt32();
    const partitions: ProducePartitionData[] = [];

    for (let j = 0; j < partitionsCount; j++) {
      // Read partition id
      const partitionId = reader.readInt32();

      // Read message set bytes
      const messageSetLength = reader.readInt32();
      const messageSetBuffer = reader.readBytes(messageSetLength);

      // Decode record batches from buffer
      const { decodeBatch } = await import('./record-batch.js');
      const recordBatches = [];

      let offset = 0;
      while (offset < messageSetBuffer.length) {
        const { batch, bytesRead } = decodeBatch(messageSetBuffer.subarray(offset));
        recordBatches.push(batch);
        offset += bytesRead;
      }

      partitions.push({
        partitionId,
        recordBatches,
      });
    }

    topicData.push({
      topicId: `${topicName}-0`, // Simplified mapping
      topicName: topicName ?? '',
      partitions,
    });
  }

  return {
    correlationId,
    clientId,
    requiredAcks,
    timeoutMs,
    topicData,
  };
}

/**
 * Encode Produce response to buffer
 */
export function encodeProduceResponse(response: ProduceResponse): Buffer {
  const { BinaryWriter } = require('../protocol/writer.js');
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

      // Write base offset
      writer.writeInt64(partition.baseOffset);

      // Write log append time (optional for v0, included for v1+)
      if (partition.logAppendTimeMs !== undefined) {
        writer.writeInt64(partition.logAppendTimeMs);
      }
    }
  }

  // Write throttle time ms (v1+)
  if (response.throttleTimeMs !== undefined) {
    writer.writeInt32(response.throttleTimeMs);
  }

  return writer.getBuffer();
}
