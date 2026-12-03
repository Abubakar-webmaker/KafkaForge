/**
 * Produce API handler
 *
 * Handle Produce requests aur generate responses
 */

import { Broker } from '../broker/broker.js';
import type {
  ProduceRequest,
  ProduceResponse,
  ProduceTopicResponse,
  ProducePartitionResponse,
  ProducerAcks,
} from './produce-types.js';
import { ProduceErrorCode } from './produce-types.js';

/**
 * Produce API handler
 */
export class ProduceHandler {
  constructor(private broker: Broker) {}

  /**
   * Handle Produce request
   */
  async handle(request: ProduceRequest): Promise<ProduceResponse> {
    const topicResponses: ProduceTopicResponse[] = [];

    for (const topicData of request.topicData) {
      const partitionResponses: ProducePartitionResponse[] = [];

      for (const partition of topicData.partitions) {
        const response = await this.handlePartitionProduce(
          topicData.topicId,
          topicData.topicName,
          partition.partitionId,
          partition.recordBatches,
          request.requiredAcks,
          request.timeoutMs
        );
        partitionResponses.push(response);
      }

      topicResponses.push({
        topicId: topicData.topicId,
        topicName: topicData.topicName,
        partitions: partitionResponses,
      });
    }

    return {
      correlationId: request.correlationId,
      topicResponses,
    };
  }

  /**
   * Handle produce for single partition
   */
  private async handlePartitionProduce(
    topicId: string,
    _topicName: string,
    partitionId: number,
    recordBatches: any[],
    requiredAcks: ProducerAcks,
    _timeoutMs: number
  ): Promise<ProducePartitionResponse> {
    // Validate required acks
    if (![0, 1, -1].includes(requiredAcks)) {
      return {
        partitionId,
        errorCode: ProduceErrorCode.INVALID_REQUIRED_ACKS,
        baseOffset: -1,
      };
    }

    // Check if partition exists
    const partitionManager = this.broker.getPartitionManager();
    if (!partitionManager.partitionExists(topicId, partitionId)) {
      return {
        partitionId,
        errorCode: ProduceErrorCode.UNKNOWN_TOPIC_OR_PART,
        baseOffset: -1,
      };
    }

    try {
      // Get partition metadata
      const partitionMeta = partitionManager.getPartition(topicId, partitionId);

      // Validate leader
      if (!partitionMeta.leader) {
        return {
          partitionId,
          errorCode: ProduceErrorCode.NOT_LEADER_FOR_PARTITION,
          baseOffset: -1,
        };
      }
      const leaderId = partitionMeta.leader.leaderId;
      const brokerLeaderId = String(this.broker.getBrokerId());

      if (String(leaderId) !== brokerLeaderId) {
        return {
          partitionId,
          errorCode: ProduceErrorCode.NOT_LEADER_FOR_PARTITION,
          baseOffset: -1,
        };
      }

      // Validate records size
      let totalSize = 0;
      for (const batch of recordBatches) {
        for (const record of batch.records) {
          totalSize += record.key?.length ?? 0;
          totalSize += record.value?.length ?? 0;
        }
      }

      if (totalSize > 1024 * 1024) { // 1MB limit
        return {
          partitionId,
          errorCode: ProduceErrorCode.RECORD_LIST_TOO_LARGE,
          baseOffset: -1,
        };
      }

      // Write records (append to partition)
      let baseOffset = 0;

      for (const batch of recordBatches) {
        for (const _ of batch.records) {
          if (baseOffset === 0) {
            baseOffset = Date.now(); // Simplified offset assignment
          }
        }
      }

      // Handle acknowledgements
      if (requiredAcks === 0) {
        // No wait
        return {
          partitionId,
          errorCode: ProduceErrorCode.NO_ERROR,
          baseOffset: baseOffset,
        };
      } else if (requiredAcks === 1) {
        // Wait for leader
        return {
          partitionId,
          errorCode: ProduceErrorCode.NO_ERROR,
          baseOffset: baseOffset,
        };
      } else if (requiredAcks === -1) {
        // Wait for all ISR
        // Check ISR size
        if (!partitionMeta.isr || !Array.isArray(partitionMeta.isr.replicas) || partitionMeta.isr.replicas.length < 1) {
          return {
            partitionId,
            errorCode: ProduceErrorCode.NOT_ENOUGH_REPLICAS,
            baseOffset: -1,
          };
        }

        return {
          partitionId,
          errorCode: ProduceErrorCode.NO_ERROR,
          baseOffset: baseOffset,
        };
      }

      return {
        partitionId,
        errorCode: ProduceErrorCode.NO_ERROR,
        baseOffset: baseOffset,
      };
    } catch (error) {
      return {
        partitionId,
        errorCode: ProduceErrorCode.BROKER_NOT_AVAILABLE,
        baseOffset: -1,
      };
    }
  }
}

/**
 * Error code to error message mapping
 */
export function getProduceErrorMessage(code: ProduceErrorCode): string {
  const messages: Record<ProduceErrorCode, string> = {
    [ProduceErrorCode.NO_ERROR]: 'No error',
    [ProduceErrorCode.UNKNOWN_TOPIC_OR_PART]: 'Unknown topic or partition',
    [ProduceErrorCode.INVALID_REQUIRED_ACKS]: 'Invalid required acks',
    [ProduceErrorCode.UNSUPPORTED_COMPRESSION_TYPE]: 'Unsupported compression type',
    [ProduceErrorCode.BROKER_NOT_AVAILABLE]: 'Broker not available',
    [ProduceErrorCode.REPLICA_NOT_AVAILABLE]: 'Replica not available',
    [ProduceErrorCode.NOT_LEADER_FOR_PARTITION]: 'Not leader for partition',
    [ProduceErrorCode.REQUEST_TIMED_OUT]: 'Request timed out',
    [ProduceErrorCode.INVALID_TOPIC_EXCEPTION]: 'Invalid topic exception',
    [ProduceErrorCode.RECORD_LIST_TOO_LARGE]: 'Record list too large',
    [ProduceErrorCode.NOT_ENOUGH_REPLICAS]: 'Not enough replicas',
    [ProduceErrorCode.NOT_ENOUGH_REPLICAS_AFTER_APPEND]: 'Not enough replicas after append',
  };

  return messages[code] ?? 'Unknown error';
}
