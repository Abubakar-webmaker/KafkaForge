/**
 * Metrics Types - Observability and monitoring
 *
 * Phase 10: Performance, Security & Advanced Features
 */

/**
 * Metric type
 */
export type MetricType = 'COUNTER' | 'GAUGE' | 'HISTOGRAM' | 'SUMMARY';

/**
 * Metric value
 */
export interface MetricValue {
  name: string;
  type: MetricType;
  value: number;
  unit?: string;
  timestamp: number;
  tags?: Record<string, string>;
}

/**
 * Request metrics
 */
export interface RequestMetrics {
  topicName: string;
  operationType: string;
  successCount: number;
  failureCount: number;
  avgLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  bytesRead: number;
  bytesWritten: number;
  timestamp: number;
}

/**
 * Partition metrics
 */
export interface PartitionMetrics {
  topicName: string;
  partitionId: number;
  size: number;
  recordCount: number;
  logStartOffset: number;
  logEndOffset: number;
  segmentCount: number;
  replicaCount: number;
  isrSize: number;
  avgReplicaLag: number;
  maxReplicaLag: number;
  compactionProgress: number; // percentage
  timestamp: number;
}

/**
 * Consumer group metrics
 */
export interface ConsumerGroupMetrics {
  groupId: string;
  memberCount: number;
  topicPartitionCount: number;
  lagTotal: number; // total lag across all partitions
  lagAvg: number; // average lag per partition
  uncommittedMessages: number;
  timestamp: number;
}

/**
 * Broker metrics
 */
export interface BrokerMetrics {
  brokerId: number;
  uptime: number; // milliseconds
  topicCount: number;
  partitionCount: number;
  leaderCount: number; // partitions where this broker is leader
  replicaCount: number; // partitions where this broker is replica
  activeProduce: number; // active produce connections
  activeConsume: number; // active consume connections
  totalBytesReceived: number;
  totalBytesSent: number;
  requestsPerSecond: number;
  avgRequestLatency: number;
  errorCount: number;
  timestamp: number;
}

/**
 * Memory metrics
 */
export interface MemoryMetrics {
  heapUsed: number;
  heapTotal: number;
  heapMax: number;
  external: number; // external allocations
  rss: number; // resident set size
  timestamp: number;
}

/**
 * Storage metrics
 */
export interface StorageMetrics {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  segmentCount: number;
  compactionRunsTotal: number;
  retentionRunsTotal: number;
  avgSegmentSize: number;
  timestamp: number;
}

/**
 * Replication metrics
 */
export interface ReplicationMetrics {
  topicName: string;
  partitionId: number;
  leaderBrokerId: number;
  isrSize: number;
  replicaCount: number;
  avgReplicaLag: number;
  maxReplicaLag: number;
  replicationBytesPerSecond: number;
  failoverCount: number;
  timestamp: number;
}

/**
 * Error metrics
 */
export interface ErrorMetrics {
  errorType: string;
  count: number;
  lastOccurred: number;
  topMentionedResources: string[]; // top affected resources
}

/**
 * Metrics collector
 */
export interface MetricsCollector {
  recordRequestMetric(metric: RequestMetrics): void;
  recordPartitionMetric(metric: PartitionMetrics): void;
  recordConsumerGroupMetric(metric: ConsumerGroupMetrics): void;
  recordBrokerMetric(metric: BrokerMetrics): void;
  recordMemoryMetric(metric: MemoryMetrics): void;
  recordStorageMetric(metric: StorageMetrics): void;
  recordReplicationMetric(metric: ReplicationMetrics): void;
  recordErrorMetric(errorType: string, context?: Record<string, any>): void;
  getMetrics(query?: { name?: string; tags?: Record<string, string> }): MetricValue[];
  exportMetrics(): Record<string, MetricValue[]>;
  reset(): void;
}

/**
 * Default metrics implementation
 */
export class BasicMetricsCollector implements MetricsCollector {
  private metrics: Map<string, MetricValue[]>;
  private errors: Map<string, ErrorMetrics>;

  constructor() {
    this.metrics = new Map();
    this.errors = new Map();
  }

  recordRequestMetric(metric: RequestMetrics): void {
    const key = `request_${metric.topicName}_${metric.operationType}`;
    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }
    this.metrics.get(key)!.push({
      name: `request_${metric.operationType}`,
      type: 'HISTOGRAM',
      value: metric.avgLatencyMs,
      unit: 'ms',
      timestamp: metric.timestamp,
      tags: { topic: metric.topicName, operation: metric.operationType },
    });
  }

  recordPartitionMetric(metric: PartitionMetrics): void {
    const key = `partition_${metric.topicName}_${metric.partitionId}`;
    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }
    this.metrics.get(key)!.push({
      name: `partition_size`,
      type: 'GAUGE',
      value: metric.size,
      unit: 'bytes',
      timestamp: metric.timestamp,
      tags: { topic: metric.topicName, partition: String(metric.partitionId) },
    });
  }

  recordConsumerGroupMetric(metric: ConsumerGroupMetrics): void {
    const key = `group_${metric.groupId}`;
    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }
    this.metrics.get(key)!.push({
      name: `group_lag`,
      type: 'GAUGE',
      value: metric.lagTotal,
      unit: 'messages',
      timestamp: metric.timestamp,
      tags: { group: metric.groupId },
    });
  }

  recordBrokerMetric(metric: BrokerMetrics): void {
    const key = `broker_${metric.brokerId}`;
    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }
    this.metrics.get(key)!.push({
      name: `broker_uptime`,
      type: 'GAUGE',
      value: metric.uptime,
      unit: 'ms',
      timestamp: metric.timestamp,
      tags: { broker: String(metric.brokerId) },
    });
  }

  recordMemoryMetric(metric: MemoryMetrics): void {
    const key = `memory`;
    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }
    this.metrics.get(key)!.push({
      name: `memory_heap_used`,
      type: 'GAUGE',
      value: metric.heapUsed,
      unit: 'bytes',
      timestamp: metric.timestamp,
    });
  }

  recordStorageMetric(metric: StorageMetrics): void {
    const key = `storage`;
    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }
    this.metrics.get(key)!.push({
      name: `storage_used_bytes`,
      type: 'GAUGE',
      value: metric.usedBytes,
      unit: 'bytes',
      timestamp: metric.timestamp,
    });
  }

  recordReplicationMetric(metric: ReplicationMetrics): void {
    const key = `replication_${metric.topicName}_${metric.partitionId}`;
    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }
    this.metrics.get(key)!.push({
      name: `replication_lag`,
      type: 'GAUGE',
      value: metric.avgReplicaLag,
      unit: 'messages',
      timestamp: metric.timestamp,
      tags: { topic: metric.topicName, partition: String(metric.partitionId) },
    });
  }

  recordErrorMetric(errorType: string, _context?: Record<string, any>): void {
    if (!this.errors.has(errorType)) {
      this.errors.set(errorType, {
        errorType,
        count: 0,
        lastOccurred: Date.now(),
        topMentionedResources: [],
      });
    }

    const metric = this.errors.get(errorType)!;
    metric.count++;
    metric.lastOccurred = Date.now();
  }

  getMetrics(query?: { name?: string; tags?: Record<string, string> }): MetricValue[] {
    const result: MetricValue[] = [];

    for (const values of this.metrics.values()) {
      for (const value of values) {
        if (query?.name && !value.name.includes(query.name)) continue;
        if (query?.tags) {
          if (!value.tags) continue;
          let matches = true;
          for (const [k, v] of Object.entries(query.tags)) {
            if (value.tags[k] !== v) {
              matches = false;
              break;
            }
          }
          if (!matches) continue;
        }
        result.push(value);
      }
    }

    return result;
  }

  exportMetrics(): Record<string, MetricValue[]> {
    const result: Record<string, MetricValue[]> = {};

    for (const [key, values] of this.metrics.entries()) {
      result[key] = values;
    }

    return result;
  }

  reset(): void {
    this.metrics.clear();
    this.errors.clear();
  }
}
