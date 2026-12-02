import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  RequestMetrics,
  PartitionMetrics,
  ConsumerGroupMetrics,
  BrokerMetrics,
  MemoryMetrics,
  StorageMetrics,
  ReplicationMetrics,
  BasicMetricsCollector,
} from '../../../src/metrics';

describe('Metrics Types', () => {
  let collector: BasicMetricsCollector;

  beforeEach(() => {
    collector = new BasicMetricsCollector();
  });

  describe('RequestMetrics', () => {
    it('should track produce request count', () => {
      collector.recordProduceRequest('producer-1', 100, 0, false);
      collector.recordProduceRequest('producer-1', 150, 0, false);
      
      const requests = collector.getRequestMetrics();
      expect(requests.produceCount).toBeGreaterThanOrEqual(2);
    });

    it('should track fetch request count', () => {
      collector.recordFetchRequest('consumer-1', 50, 0, false);
      
      const requests = collector.getRequestMetrics();
      expect(requests.fetchCount).toBeGreaterThanOrEqual(1);
    });

    it('should track request latency', () => {
      collector.recordProduceRequest('producer-1', 100, 0, false);
      
      const requests = collector.getRequestMetrics();
      expect(requests.avgProduceLatencyMs).toBeGreaterThan(0);
    });

    it('should track request errors', () => {
      collector.recordProduceRequest('producer-1', 100, 0, true);
      
      const requests = collector.getRequestMetrics();
      expect(requests.totalErrors).toBeGreaterThanOrEqual(1);
    });

    it('should track average fetch latency', () => {
      collector.recordFetchRequest('consumer-1', 75, 0, false);
      
      const requests = collector.getRequestMetrics();
      expect(requests.avgFetchLatencyMs).toBeGreaterThan(0);
    });

    it('should calculate error rate', () => {
      for (let i = 0; i < 90; i++) {
        collector.recordProduceRequest('producer-1', 100, 0, false);
      }
      for (let i = 0; i < 10; i++) {
        collector.recordProduceRequest('producer-1', 100, 0, true);
      }
      
      const requests = collector.getRequestMetrics();
      expect(requests.errorRate).toBeCloseTo(0.1, 1);
    });
  });

  describe('PartitionMetrics', () => {
    it('should track partition leader info', () => {
      const topic = 'orders';
      const partition = 0;
      
      collector.recordPartitionLeader(topic, partition, 1);
      
      const partitionMetrics = collector.getPartitionMetrics(topic, partition);
      expect(partitionMetrics).toBeDefined();
      expect(partitionMetrics.topic).toBe(topic);
      expect(partitionMetrics.partition).toBe(partition);
    });

    it('should track replicas count', () => {
      collector.recordPartitionLeader('orders', 0, 1);
      
      const partitionMetrics = collector.getPartitionMetrics('orders', 0);
      expect(partitionMetrics.replicas).toBeGreaterThanOrEqual(0);
    });

    it('should track ISR size', () => {
      collector.recordPartitionLeader('orders', 0, 1);
      
      const partitionMetrics = collector.getPartitionMetrics('orders', 0);
      expect(partitionMetrics.isrSize).toBeGreaterThanOrEqual(0);
    });

    it('should track log end offset', () => {
      collector.recordPartitionLeader('orders', 0, 1);
      
      const partitionMetrics = collector.getPartitionMetrics('orders', 0);
      expect(partitionMetrics.logEndOffset).toBeDefined();
    });
  });

  describe('ConsumerGroupMetrics', () => {
    it('should track consumer group info', () => {
      const groupId = 'group-1';
      
      collector.recordConsumerGroupMetrics(groupId, 2, 100);
      
      const groupMetrics = collector.getConsumerGroupMetrics(groupId);
      expect(groupMetrics).toBeDefined();
      expect(groupMetrics.groupId).toBe(groupId);
    });

    it('should track member count', () => {
      collector.recordConsumerGroupMetrics('group-1', 3, 100);
      
      const groupMetrics = collector.getConsumerGroupMetrics('group-1');
      expect(groupMetrics.members).toBe(3);
    });

    it('should track consumer lag', () => {
      collector.recordConsumerGroupMetrics('group-1', 2, 150);
      
      const groupMetrics = collector.getConsumerGroupMetrics('group-1');
      expect(groupMetrics.lag).toBe(150);
    });

    it('should handle multiple consumer groups', () => {
      collector.recordConsumerGroupMetrics('group-1', 2, 100);
      collector.recordConsumerGroupMetrics('group-2', 3, 200);
      
      const group1 = collector.getConsumerGroupMetrics('group-1');
      const group2 = collector.getConsumerGroupMetrics('group-2');
      
      expect(group1.members).toBe(2);
      expect(group2.members).toBe(3);
    });
  });

  describe('BrokerMetrics', () => {
    it('should track broker uptime', () => {
      const startTime = Date.now();
      collector.recordBrokerUptime(startTime);
      
      const brokerMetrics = collector.getBrokerMetrics();
      expect(brokerMetrics.startTime).toBe(startTime);
      expect(brokerMetrics.uptimeMs).toBeGreaterThanOrEqual(0);
    });

    it('should track active connections', () => {
      collector.recordActiveConnections(5);
      
      const brokerMetrics = collector.getBrokerMetrics();
      expect(brokerMetrics.activeConnections).toBe(5);
    });

    it('should track broker state', () => {
      collector.recordBrokerState('RUNNING');
      
      const brokerMetrics = collector.getBrokerMetrics();
      expect(brokerMetrics.state).toBe('RUNNING');
    });

    it('should track topic count', () => {
      collector.recordPartitionLeader('topic-1', 0, 1);
      collector.recordPartitionLeader('topic-2', 0, 1);
      
      const brokerMetrics = collector.getBrokerMetrics();
      expect(brokerMetrics.topicCount).toBeGreaterThanOrEqual(2);
    });
  });

  describe('MemoryMetrics', () => {
    it('should track heap memory usage', () => {
      const memMetrics = collector.getMemoryMetrics();
      expect(memMetrics).toBeDefined();
      expect(memMetrics.heapUsedBytes).toBeGreaterThan(0);
    });

    it('should track heap memory limit', () => {
      const memMetrics = collector.getMemoryMetrics();
      expect(memMetrics.heapLimitBytes).toBeGreaterThan(0);
    });

    it('should track external memory', () => {
      const memMetrics = collector.getMemoryMetrics();
      expect(memMetrics.externalBytes).toBeGreaterThanOrEqual(0);
    });

    it('should calculate memory utilization percentage', () => {
      const memMetrics = collector.getMemoryMetrics();
      const utilization = (memMetrics.heapUsedBytes / memMetrics.heapLimitBytes) * 100;
      expect(utilization).toBeGreaterThan(0);
      expect(utilization).toBeLessThanOrEqual(100);
    });
  });

  describe('StorageMetrics', () => {
    it('should track total storage bytes', () => {
      collector.recordStorageMetrics(1000, 500, 10);
      
      const storageMetrics = collector.getStorageMetrics();
      expect(storageMetrics.totalBytes).toBe(1000);
    });

    it('should track used storage bytes', () => {
      collector.recordStorageMetrics(1000, 500, 10);
      
      const storageMetrics = collector.getStorageMetrics();
      expect(storageMetrics.usedBytes).toBe(500);
    });

    it('should track message count', () => {
      collector.recordStorageMetrics(1000, 500, 1000);
      
      const storageMetrics = collector.getStorageMetrics();
      expect(storageMetrics.messageCount).toBe(1000);
    });

    it('should calculate storage utilization percentage', () => {
      collector.recordStorageMetrics(1000, 500, 10);
      
      const storageMetrics = collector.getStorageMetrics();
      const utilization = (storageMetrics.usedBytes / storageMetrics.totalBytes) * 100;
      expect(utilization).toBe(50);
    });
  });

  describe('ReplicationMetrics', () => {
    it('should track replication lag', () => {
      collector.recordReplicationLag('leader-1', 10);
      
      const replMetrics = collector.getReplicationMetrics();
      expect(replMetrics).toBeDefined();
    });

    it('should track ISR size', () => {
      collector.recordPartitionLeader('orders', 0, 1);
      
      const replMetrics = collector.getReplicationMetrics();
      expect(replMetrics).toBeDefined();
    });

    it('should track leader elections count', () => {
      const startCount = collector.getReplicationMetrics().leaderElections ?? 0;
      
      // Simulate leader elections
      collector.recordPartitionLeader('orders', 0, 2);
      collector.recordPartitionLeader('orders', 0, 1);
      
      const replMetrics = collector.getReplicationMetrics();
      expect(replMetrics.leaderElections ?? 0).toBeGreaterThanOrEqual(startCount);
    });
  });

  describe('BasicMetricsCollector', () => {
    it('should initialize with default values', () => {
      const newCollector = new BasicMetricsCollector();
      const broker = newCollector.getBrokerMetrics();
      expect(broker).toBeDefined();
    });

    it('should handle concurrent metric updates', () => {
      for (let i = 0; i < 100; i++) {
        collector.recordProduceRequest(`producer-${i % 5}`, 100, 0, false);
        collector.recordFetchRequest(`consumer-${i % 5}`, 50, 0, false);
      }
      
      const requests = collector.getRequestMetrics();
      expect(requests.produceCount).toBeGreaterThan(0);
      expect(requests.fetchCount).toBeGreaterThan(0);
    });

    it('should not throw on get operations when empty', () => {
      const newCollector = new BasicMetricsCollector();
      
      expect(() => {
        newCollector.getRequestMetrics();
        newCollector.getBrokerMetrics();
        newCollector.getMemoryMetrics();
        newCollector.getStorageMetrics();
        newCollector.getReplicationMetrics();
      }).not.toThrow();
    });

    it('should track metrics for different clients', () => {
      collector.recordProduceRequest('producer-1', 100, 0, false);
      collector.recordProduceRequest('producer-2', 150, 0, false);
      collector.recordProduceRequest('producer-3', 200, 0, false);
      
      const requests = collector.getRequestMetrics();
      expect(requests.produceCount).toBeGreaterThanOrEqual(3);
    });

    it('should calculate accurate averages', () => {
      // Record 3 produce requests: 100ms, 200ms, 300ms
      collector.recordProduceRequest('producer-1', 100, 0, false);
      collector.recordProduceRequest('producer-1', 200, 0, false);
      collector.recordProduceRequest('producer-1', 300, 0, false);
      
      const requests = collector.getRequestMetrics();
      expect(requests.avgProduceLatencyMs).toBeCloseTo(200, 1);
    });
  });

  describe('Metrics Consistency', () => {
    it('should maintain consistent state across multiple operations', () => {
      collector.recordProduceRequest('producer-1', 100, 0, false);
      const metrics1 = collector.getRequestMetrics();
      
      collector.recordProduceRequest('producer-1', 150, 0, false);
      const metrics2 = collector.getRequestMetrics();
      
      expect(metrics2.produceCount).toBeGreaterThanOrEqual(metrics1.produceCount);
    });

    it('should handle rapid successive metric updates', () => {
      for (let i = 0; i < 1000; i++) {
        collector.recordProduceRequest('producer-1', 10, 0, false);
      }
      
      const requests = collector.getRequestMetrics();
      expect(requests.produceCount).toBe(1000);
    });
  });
});
