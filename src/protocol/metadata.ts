/**
 * Metadata API request/response handling
 *
 * Encodes and decodes Metadata API (key 3) messages
 */

import { BinaryReader } from './reader.js';
import { BinaryWriter } from './writer.js';
import type { TopicMetadata } from '../topic/index.js';
import type { PartitionMetadata } from '../partition/index.js';

/**
 * Metadata request (version 0-1)
 */
export interface MetadataRequest {
  correlationId: number;
  clientId: string | null;
  topics: string[] | null; // null = all topics
}

/**
 * Broker metadata in response
 */
export interface BrokerMetadata {
  nodeId: number;
  host: string;
  port: number;
  rack?: string | null;
}

/**
 * Partition metadata in response
 */
export interface MetadataPartition {
  errorCode: number;
  partitionId: number;
  leader: number;
  replicas: number[];
  isr: number[];
}

/**
 * Topic metadata in response
 */
export interface MetadataTopic {
  errorCode: number;
  name: string;
  isInternal: boolean;
  partitions: MetadataPartition[];
}

/**
 * Metadata response (version 0-1)
 */
export interface MetadataResponse {
  correlationId: number;
  brokers: BrokerMetadata[];
  controllerId: number;
  topics: MetadataTopic[];
}

/**
 * Decode metadata request (body only, without header)
 */
export function decodeMetadataRequest(buffer: Buffer): MetadataRequest {
  const reader = new BinaryReader(buffer);

  // Topics array: int32 (count) + array of strings
  const topicCount = reader.readInt32();
  let topics: string[] | null = null;

  if (topicCount > 0) {
    topics = [];
    for (let i = 0; i < topicCount; i++) {
      const topic = reader.readString();
      if (topic === null) {
        topics = null; // Indicates all topics
        break;
      }
      topics.push(topic);
    }
  } else if (topicCount === 0) {
    topics = []; // Empty list = no topics
  }
  // topicCount < 0 means null/all topics

  return {
    correlationId: 0, // Set by caller from header
    clientId: null,
    topics,
  };
}

/**
 * Encode metadata response
 */
export function encodeMetadataResponse(response: MetadataResponse): Buffer {
  const writer = new BinaryWriter(1024);

  // Correlation ID
  writer.writeInt32(response.correlationId);

  // Brokers
  writer.writeInt32(response.brokers.length);
  for (const broker of response.brokers) {
    writer.writeInt32(broker.nodeId);
    writer.writeString(broker.host);
    writer.writeInt32(broker.port);
    writer.writeString(broker.rack || null);
  }

  // Controller ID
  writer.writeInt32(response.controllerId);

  // Topics
  writer.writeInt32(response.topics.length);
  for (const topic of response.topics) {
    writer.writeInt16(topic.errorCode);
    writer.writeString(topic.name);
    writer.writeBoolean(topic.isInternal);

    // Partitions
    writer.writeInt32(topic.partitions.length);
    for (const partition of topic.partitions) {
      writer.writeInt16(partition.errorCode);
      writer.writeInt32(partition.partitionId);
      writer.writeInt32(partition.leader);

      // Replicas
      writer.writeInt32(partition.replicas.length);
      for (const replica of partition.replicas) {
        writer.writeInt32(replica);
      }

      // ISR
      writer.writeInt32(partition.isr.length);
      for (const isr of partition.isr) {
        writer.writeInt32(isr);
      }
    }
  }

  return writer.getBuffer();
}

/**
 * Build metadata response from broker state
 */
export function buildMetadataResponse(
  correlationId: number,
  brokerId: number,
  topicManager: any,
  partitionManager: any,
  requestedTopics: string[] | null
): MetadataResponse {
  const brokers: BrokerMetadata[] = [
    {
      nodeId: brokerId,
      host: 'localhost',
      port: 9092,
    },
  ];

  let topicsToInclude: string[] = [];

  if (requestedTopics === null || (Array.isArray(requestedTopics) && requestedTopics.length === 0)) {
    // All topics
    topicsToInclude = topicManager.listTopics().map((t: TopicMetadata) => t.name);
  } else {
    topicsToInclude = requestedTopics;
  }

  const topics: MetadataTopic[] = [];

  for (const topicName of topicsToInclude) {
    let topicMetadata: TopicMetadata | null = null;

    try {
      topicMetadata = topicManager.getTopic(topicName);
    } catch {
      // Topic not found - will be handled below
    }

    if (topicMetadata) {
      const partitions = partitionManager.listPartitionsByTopic(topicMetadata.topicId);

      const metadataPartitions: MetadataPartition[] = partitions.map((p: PartitionMetadata) => ({
        errorCode: 0,
        partitionId: p.partitionId,
        leader: p.leader?.leaderId ?? 0,
        replicas: p.replicas,
        isr: p.isr?.replicas ?? p.replicas,
      }));

      topics.push({
        errorCode: 0,
        name: topicName,
        isInternal: false,
        partitions: metadataPartitions,
      });
    } else {
      // Topic not found - include with error code
      topics.push({
        errorCode: 3, // UNKNOWN_TOPIC_OR_PART
        name: topicName,
        isInternal: false,
        partitions: [],
      });
    }
  }

  return {
    correlationId,
    brokers,
    controllerId: brokerId,
    topics,
  };
}
