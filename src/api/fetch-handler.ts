/**
 * Fetch API handler
 *
 * Handle Fetch requests aur generate responses
 */

import { Broker } from '../broker/broker.js';
import type {
  FetchRequest,
  FetchResponse,
  FetchTopicResponse,
  FetchPartitionResponse,
  FetchedRecord,
} from './fetch-types.js';
import { FetchErrorCode } from './fetch-types.js';

/**
 * Fetch API handler
 */
export class FetchHandler {
  constructor(private broker: Broker) {}

  /**
   * Handle Fetch request
   */
  async handle(request: FetchRequest): Promise<FetchResponse> {
    const topicResponses: FetchTopicResponse[] = [];

    for (const topicData of request.topicData) {
      const partitionResponses: FetchPartitionResponse[] = [];

      for (const partition of topicData.partitions) {
        const response = await this.handlePartitionFetch(
          topicData.topicId,
          topicData.topicName,
          partition.partitionId,
          partition.fetchOffset,
          partition.maxBytes,
          request.replicaId,
          request.isolationLevel,
          request.maxWaitTimeMs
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
   * Handle fetch for single partition
   */
  private async handlePartitionFetch(
    topicId: string,
    _topicName: string,
    partitionId: number,
    fetchOffset: number,
    maxBytes: number,
    replicaId: number,
    isolationLevel: 'read_committed' | 'read_uncommitted',
    _maxWaitTimeMs: number
  ): Promise<FetchPartitionResponse> {
    // Validate fetch offset
    if (fetchOffset < 0) {
      return {
        partitionId,
        errorCode: FetchErrorCode.OFFSET_OUT_OF_RANGE,
        highWatermark: 0,
        records: [],
      };
    }

    // Check if partition exists
    const partitionManager = this.broker.getPartitionManager();
    if (!partitionManager.partitionExists(topicId, partitionId)) {
      return {
        partitionId,
        errorCode: FetchErrorCode.UNKNOWN_TOPIC_OR_PART,
        highWatermark: 0,
        records: [],
      };
    }

    try {
      // Get partition metadata
      const partitionMeta = partitionManager.getPartition(topicId, partitionId);

      // Validate leader for replicas
      if (replicaId !== -1) {
        if (!partitionMeta.leader) {
      return {
        partitionId,
        errorCode: FetchErrorCode.NOT_LEADER_FOR_PARTITION,
        highWatermark: 0,
        records: [],
      };
    }
    const leaderId = partitionMeta.leader.leaderId;
        if (leaderId < 0) {
          return {
            partitionId,
            errorCode: FetchErrorCode.NOT_LEADER_FOR_PARTITION,
            highWatermark: 0,
            records: [],
          };
        }
      }

      // Get high watermark
      const highWatermark = partitionMeta.isr ? (partitionMeta.isr.replicas && Array.isArray(partitionMeta.isr.replicas) ? partitionMeta.isr.replicas.length > 0 ? 100 : 0 : 0) : 0;

      // Validate fetch offset against high watermark
      if (isolationLevel === 'read_committed' && fetchOffset > highWatermark) {
        return {
          partitionId,
          errorCode: FetchErrorCode.OFFSET_OUT_OF_RANGE,
          highWatermark,
          records: [],
        };
      }

      // Fetch records (simplified - return empty set for now)
      const records: FetchedRecord[] = [];

      // Calculate records size
      let recordsSize = 0;
      let recordCount = 0;

      for (const record of records) {
        recordsSize += record.key?.length ?? 0;
        recordsSize += record.value?.length ?? 0;
        recordCount++;

        if (recordsSize >= maxBytes) {
          break;
        }
      }

      return {
        partitionId,
        errorCode: FetchErrorCode.NO_ERROR,
        highWatermark,
        records: records.slice(0, recordCount),
      };
    } catch (error) {
      return {
        partitionId,
        errorCode: FetchErrorCode.BROKER_NOT_AVAILABLE,
        highWatermark: 0,
        records: [],
      };
    }
  }
}

/**
 * Error code to error message mapping
 */
export function getFetchErrorMessage(code: FetchErrorCode): string {
  const messages: Record<FetchErrorCode, string> = {
    [FetchErrorCode.NO_ERROR]: 'No error',
    [FetchErrorCode.UNKNOWN_TOPIC_OR_PART]: 'Unknown topic or partition',
    [FetchErrorCode.OFFSET_OUT_OF_RANGE]: 'Offset out of range',
    [FetchErrorCode.INVALID_TOPIC_EXCEPTION]: 'Invalid topic exception',
    [FetchErrorCode.BROKER_NOT_AVAILABLE]: 'Broker not available',
    [FetchErrorCode.REPLICA_NOT_AVAILABLE]: 'Replica not available',
    [FetchErrorCode.NOT_LEADER_FOR_PARTITION]: 'Not leader for partition',
    [FetchErrorCode.REQUEST_TIMED_OUT]: 'Request timed out',
    [FetchErrorCode.FENCED_LEADER_EPOCH]: 'Fenced leader epoch',
    [FetchErrorCode.UNKNOWN_LEADER_EPOCH]: 'Unknown leader epoch',
  };

  return messages[code] ?? 'Unknown error';
}
