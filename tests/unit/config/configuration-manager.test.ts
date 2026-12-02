import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  ConfigurationManager,
  BrokerConfiguration,
  BrokerState,
} from '../../../src/config';

describe('ConfigurationManager', () => {
  let configManager: ConfigurationManager;
  let baseConfig: BrokerConfiguration;

  beforeEach(() => {
    baseConfig = {
      brokerId: 1,
      brokerRack: 'us-east-1a',
      port: 9092,
      logDir: '/var/log/kafka',
      numNetworkThreads: 8,
      numIoThreads: 8,
      numReplicaFetchers: 2,
      messageMaxBytes: 1048576,
      replicaFetchMaxBytes: 1048576,
      replicaFetchWaitMaxMs: 500,
      replicaLagTimeMaxMs: 30000,
      replicaSocketReceiveBufferBytes: 65536,
      replicaSocketKeepaliveTimeMs: 60000,
      numPartitions: 1,
      defaultReplicationFactor: 3,
      logRetentionMs: 604800000,
      logRetentionBytes: 1073741824,
      logSegmentBytes: 1073741824,
      logCleanupIntervalMs: 300000,
      minInSyncReplicas: 2,
      leaderElectionBackoffMs: 100,
      requestTimeoutMs: 30000,
      brokerState: BrokerState.STARTING,
      metrics: {
        metricsNumSamples: 2,
        metricsRecordingLevel: 'INFO',
      },
      security: {
        authenticationEnabled: true,
        authorizationEnabled: true,
        aclCacheTtlMs: 300000,
        requestLimits: {
          maxRequestSize: 104857600,
          maxMessageSize: 1048576,
          maxBatchSize: 100000,
          maxConnectionsPerClient: 10,
          requestTimeoutMs: 30000,
          maxRequestsInFlight: 1000,
        },
      },
    };
    configManager = new ConfigurationManager(baseConfig);
  });

  describe('Configuration Initialization', () => {
    it('should initialize with default configuration', () => {
      const config = configManager.getConfiguration();
      expect(config.brokerId).toBe(1);
      expect(config.port).toBe(9092);
    });

    it('should validate initial configuration', () => {
      expect(() => {
        new ConfigurationManager(baseConfig);
      }).not.toThrow();
    });

    it('should store configuration immutably', () => {
      const config1 = configManager.getConfiguration();
      const config2 = configManager.getConfiguration();
      expect(config1).toEqual(config2);
    });
  });

  describe('Configuration Validation', () => {
    it('should reject configuration with invalid brokerId', () => {
      const invalidConfig = { ...baseConfig, brokerId: -1 };
      
      expect(() => {
        new ConfigurationManager(invalidConfig);
      }).toThrow();
    });

    it('should reject configuration with invalid port', () => {
      const invalidConfig = { ...baseConfig, port: 70000 };
      
      expect(() => {
        new ConfigurationManager(invalidConfig);
      }).toThrow();
    });

    it('should reject configuration with invalid numNetworkThreads', () => {
      const invalidConfig = { ...baseConfig, numNetworkThreads: 0 };
      
      expect(() => {
        new ConfigurationManager(invalidConfig);
      }).toThrow();
    });

    it('should reject configuration with invalid numIoThreads', () => {
      const invalidConfig = { ...baseConfig, numIoThreads: -1 };
      
      expect(() => {
        new ConfigurationManager(invalidConfig);
      }).toThrow();
    });

    it('should reject configuration with invalid replicationFactor', () => {
      const invalidConfig = { ...baseConfig, defaultReplicationFactor: 0 };
      
      expect(() => {
        new ConfigurationManager(invalidConfig);
      }).toThrow();
    });

    it('should reject configuration with minInSyncReplicas > replicationFactor', () => {
      const invalidConfig = {
        ...baseConfig,
        defaultReplicationFactor: 1,
        minInSyncReplicas: 3,
      };
      
      expect(() => {
        new ConfigurationManager(invalidConfig);
      }).toThrow();
    });

    it('should reject configuration with invalid logRetentionMs', () => {
      const invalidConfig = { ...baseConfig, logRetentionMs: -1 };
      
      expect(() => {
        new ConfigurationManager(invalidConfig);
      }).toThrow();
    });

    it('should reject configuration with invalid requestTimeoutMs', () => {
      const invalidConfig = { ...baseConfig, requestTimeoutMs: 0 };
      
      expect(() => {
        new ConfigurationManager(invalidConfig);
      }).toThrow();
    });
  });

  describe('Configuration Retrieval', () => {
    it('should retrieve complete configuration', () => {
      const config = configManager.getConfiguration();
      expect(config).toBeDefined();
      expect(config.brokerId).toBe(baseConfig.brokerId);
      expect(config.port).toBe(baseConfig.port);
    });

    it('should retrieve specific configuration values', () => {
      const brokerId = configManager.get('brokerId');
      expect(brokerId).toBe(1);
    });

    it('should retrieve nested configuration values', () => {
      const security = configManager.get('security');
      expect(security).toBeDefined();
      expect(security.authenticationEnabled).toBe(true);
    });

    it('should retrieve metrics configuration', () => {
      const metrics = configManager.get('metrics');
      expect(metrics).toBeDefined();
      expect(metrics.metricsNumSamples).toBe(2);
    });

    it('should retrieve security configuration', () => {
      const security = configManager.get('security');
      expect(security).toBeDefined();
      expect(security.aclCacheTtlMs).toBe(300000);
    });
  });

  describe('Configuration Immutability', () => {
    it('should not allow direct configuration modification', () => {
      const config = configManager.getConfiguration();
      
      expect(() => {
        (config as any).port = 9999;
      }).toThrow();
    });

    it('should not allow nested configuration modification', () => {
      const config = configManager.getConfiguration();
      
      expect(() => {
        (config.security as any).authenticationEnabled = false;
      }).toThrow();
    });

    it('should return deep copies to prevent external modification', () => {
      const config1 = configManager.getConfiguration();
      const config2 = configManager.getConfiguration();
      
      expect(config1).toEqual(config2);
      expect(config1 === config2).toBe(false);
    });
  });

  describe('Configuration History', () => {
    it('should maintain change history', () => {
      const history = configManager.getChangeHistory();
      expect(history).toBeDefined();
      expect(Array.isArray(history)).toBe(true);
    });

    it('should record initial configuration as first change', () => {
      const history = configManager.getChangeHistory();
      expect(history.length).toBeGreaterThan(0);
      expect(history[0].timestamp).toBeDefined();
    });

    it('should include timestamp in history entries', () => {
      const history = configManager.getChangeHistory();
      expect(history[0].timestamp).toBeGreaterThan(0);
    });

    it('should include before/after state in changes', () => {
      const history = configManager.getChangeHistory();
      expect(history[0].before).toBeDefined();
      expect(history[0].after).toBeDefined();
    });
  });

  describe('Broker State Management', () => {
    it('should initialize with STARTING state', () => {
      expect(configManager.get('brokerState')).toBe(BrokerState.STARTING);
    });

    it('should track valid broker state transitions', () => {
      configManager.updateBrokerState(BrokerState.RUNNING);
      expect(configManager.get('brokerState')).toBe(BrokerState.RUNNING);
    });

    it('should validate state transitions', () => {
      configManager.updateBrokerState(BrokerState.RUNNING);
      configManager.updateBrokerState(BrokerState.STOPPING);
      expect(configManager.get('brokerState')).toBe(BrokerState.STOPPING);
    });

    it('should record state transition in history', () => {
      configManager.updateBrokerState(BrokerState.RUNNING);
      const history = configManager.getChangeHistory();
      expect(history.length).toBeGreaterThan(1);
    });
  });

  describe('Configuration Defaults', () => {
    it('should have default port 9092', () => {
      expect(configManager.get('port')).toBe(baseConfig.port);
    });

    it('should have default numNetworkThreads = 8', () => {
      expect(configManager.get('numNetworkThreads')).toBe(8);
    });

    it('should have default numIoThreads = 8', () => {
      expect(configManager.get('numIoThreads')).toBe(8);
    });

    it('should have default replicationFactor = 3', () => {
      expect(configManager.get('defaultReplicationFactor')).toBe(3);
    });

    it('should have default minInSyncReplicas = 2', () => {
      expect(configManager.get('minInSyncReplicas')).toBe(2);
    });

    it('should have default requestTimeoutMs = 30000', () => {
      expect(configManager.get('requestTimeoutMs')).toBe(30000);
    });
  });

  describe('Thread Configuration', () => {
    it('should validate numNetworkThreads', () => {
      const config = configManager.getConfiguration();
      expect(config.numNetworkThreads).toBeGreaterThan(0);
    });

    it('should validate numIoThreads', () => {
      const config = configManager.getConfiguration();
      expect(config.numIoThreads).toBeGreaterThan(0);
    });

    it('should validate numReplicaFetchers', () => {
      const config = configManager.getConfiguration();
      expect(config.numReplicaFetchers).toBeGreaterThan(0);
    });
  });

  describe('Replication Configuration', () => {
    it('should enforce minInSyncReplicas <= defaultReplicationFactor', () => {
      const config = configManager.getConfiguration();
      expect(config.minInSyncReplicas).toBeLessThanOrEqual(
        config.defaultReplicationFactor
      );
    });

    it('should validate replicationFactor > 0', () => {
      const config = configManager.getConfiguration();
      expect(config.defaultReplicationFactor).toBeGreaterThan(0);
    });

    it('should validate leaderElectionBackoffMs', () => {
      const config = configManager.getConfiguration();
      expect(config.leaderElectionBackoffMs).toBeGreaterThan(0);
    });
  });

  describe('Retention Configuration', () => {
    it('should validate logRetentionMs', () => {
      const config = configManager.getConfiguration();
      expect(config.logRetentionMs).toBeGreaterThanOrEqual(0);
    });

    it('should validate logRetentionBytes', () => {
      const config = configManager.getConfiguration();
      expect(config.logRetentionBytes).toBeGreaterThan(0);
    });

    it('should validate logSegmentBytes', () => {
      const config = configManager.getConfiguration();
      expect(config.logSegmentBytes).toBeGreaterThan(0);
    });
  });

  describe('Security Configuration', () => {
    it('should include security configuration', () => {
      const security = configManager.get('security');
      expect(security).toBeDefined();
    });

    it('should validate authentication enabled flag', () => {
      const security = configManager.get('security');
      expect(typeof security.authenticationEnabled).toBe('boolean');
    });

    it('should validate authorization enabled flag', () => {
      const security = configManager.get('security');
      expect(typeof security.authorizationEnabled).toBe('boolean');
    });

    it('should include request limits', () => {
      const security = configManager.get('security');
      expect(security.requestLimits).toBeDefined();
      expect(security.requestLimits.maxRequestSize).toBeGreaterThan(0);
    });
  });

  describe('Metrics Configuration', () => {
    it('should include metrics configuration', () => {
      const metrics = configManager.get('metrics');
      expect(metrics).toBeDefined();
    });

    it('should validate metricsNumSamples', () => {
      const metrics = configManager.get('metrics');
      expect(metrics.metricsNumSamples).toBeGreaterThan(0);
    });

    it('should validate metricsRecordingLevel', () => {
      const metrics = configManager.get('metrics');
      expect(['INFO', 'DEBUG', 'TRACE']).toContain(metrics.metricsRecordingLevel);
    });
  });

  describe('Multiple Configuration Instances', () => {
    it('should maintain separate instances', () => {
      const manager1 = new ConfigurationManager(baseConfig);
      const manager2 = new ConfigurationManager({ ...baseConfig, brokerId: 2 });
      
      expect(manager1.get('brokerId')).toBe(1);
      expect(manager2.get('brokerId')).toBe(2);
    });

    it('should not affect other instances on state change', () => {
      const manager1 = new ConfigurationManager(baseConfig);
      const manager2 = new ConfigurationManager({ ...baseConfig, brokerId: 2 });
      
      manager1.updateBrokerState(BrokerState.RUNNING);
      
      expect(manager1.get('brokerState')).toBe(BrokerState.RUNNING);
      expect(manager2.get('brokerState')).toBe(BrokerState.STARTING);
    });
  });
});
