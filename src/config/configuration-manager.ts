/**
 * Configuration Manager - Manage broker configuration safely
 *
 * Phase 10: Performance, Security & Advanced Features
 */

import { SecurityConfig, DEFAULT_SECURITY_CONFIG, validateRequestLimits } from '../security/security-types';
import { RequestLimits } from '../security/security-types';

/**
 * Configuration schema
 */
export interface BrokerConfiguration {
  brokerId: number;
  port: number;
  replicationPort: number;
  security: SecurityConfig;
  performance: {
    bufferSize: number;
    batchSize: number;
    flushIntervalMs: number;
  };
  storage: {
    dataDir: string;
    segmentSizeBytes: number;
    retentionMs: number;
  };
  replication: {
    minISR: number;
    replicationFactor: number;
  };
  compaction: {
    enabled: boolean;
    checkIntervalMs: number;
  };
}

/**
 * Default configuration
 */
export const DEFAULT_CONFIGURATION: BrokerConfiguration = {
  brokerId: 1,
  port: 9092,
  replicationPort: 9093,
  security: DEFAULT_SECURITY_CONFIG,
  performance: {
    bufferSize: 64 * 1024, // 64 KB
    batchSize: 1000,
    flushIntervalMs: 100,
  },
  storage: {
    dataDir: './data',
    segmentSizeBytes: 1024 * 1024 * 1024, // 1 GB
    retentionMs: 7 * 24 * 60 * 60 * 1000, // 7 days
  },
  replication: {
    minISR: 1,
    replicationFactor: 3,
  },
  compaction: {
    enabled: true,
    checkIntervalMs: 60000,
  },
};

/**
 * Configuration Manager - Validate and manage configuration
 */
export class ConfigurationManager {
  private config: BrokerConfiguration;
  private immutable: boolean;
  private changeHistory: Array<{ timestamp: number; changes: Record<string, any> }>;

  constructor(config: Partial<BrokerConfiguration> = {}, immutable: boolean = false) {
    this.config = { ...DEFAULT_CONFIGURATION, ...config };
    this.immutable = immutable;
    this.changeHistory = [];

    this.validate();
  }

  /**
   * Validate configuration
   */
  private validate(): void {
    // Validate broker ID
    if (this.config.brokerId < 0) {
      throw new Error('Invalid brokerId: must be non-negative');
    }

    // Validate ports
    if (this.config.port <= 0 || this.config.port > 65535) {
      throw new Error('Invalid port: must be between 1 and 65535');
    }

    if (this.config.replicationPort <= 0 || this.config.replicationPort > 65535) {
      throw new Error('Invalid replicationPort: must be between 1 and 65535');
    }

    if (this.config.port === this.config.replicationPort) {
      throw new Error('port and replicationPort must be different');
    }

    // Validate security config
    if (!validateRequestLimits(this.config.security.requestLimits)) {
      throw new Error('Invalid requestLimits configuration');
    }

    // Validate performance config
    if (this.config.performance.bufferSize <= 0) {
      throw new Error('bufferSize must be positive');
    }

    if (this.config.performance.batchSize <= 0) {
      throw new Error('batchSize must be positive');
    }

    if (this.config.performance.flushIntervalMs <= 0) {
      throw new Error('flushIntervalMs must be positive');
    }

    // Validate storage config
    if (this.config.storage.segmentSizeBytes <= 0) {
      throw new Error('segmentSizeBytes must be positive');
    }

    if (this.config.storage.retentionMs <= 0) {
      throw new Error('retentionMs must be positive');
    }

    // Validate replication config
    if (this.config.replication.minISR <= 0) {
      throw new Error('minISR must be at least 1');
    }

    if (this.config.replication.replicationFactor <= 0) {
      throw new Error('replicationFactor must be at least 1');
    }

    if (this.config.replication.minISR > this.config.replication.replicationFactor) {
      throw new Error('minISR must not exceed replicationFactor');
    }

    // Validate compaction config
    if (this.config.compaction.checkIntervalMs <= 0) {
      throw new Error('compaction.checkIntervalMs must be positive');
    }
  }

  /**
   * Get configuration
   */
  getConfig(): Readonly<BrokerConfiguration> {
    return Object.freeze({ ...this.config });
  }

  /**
   * Update configuration
   */
  updateConfig(updates: Partial<BrokerConfiguration>): void {
    if (this.immutable) {
      throw new Error('Configuration is immutable');
    }

    const before = { ...this.config };
    this.config = { ...this.config, ...updates };

    try {
      this.validate();
    } catch (error) {
      this.config = before;
      throw error;
    }

    // Track change
    const changes: Record<string, any> = {};
    for (const key of Object.keys(updates)) {
      if ((updates as any)[key] !== (before as any)[key]) {
        changes[key] = {
          before: (before as any)[key],
          after: (updates as any)[key],
        };
      }
    }

    if (Object.keys(changes).length > 0) {
      this.changeHistory.push({
        timestamp: Date.now(),
        changes,
      });
    }
  }

  /**
   * Get specific config value
   */
  get<K extends keyof BrokerConfiguration>(key: K): BrokerConfiguration[K] {
    return this.config[key];
  }

  /**
   * Check if mutable
   */
  isMutable(): boolean {
    return !this.immutable;
  }

  /**
   * Make immutable
   */
  makeImmutable(): void {
    this.immutable = true;
  }

  /**
   * Get change history
   */
  getChangeHistory(): Array<{ timestamp: number; changes: Record<string, any> }> {
    return [...this.changeHistory];
  }

  /**
   * Reset to defaults
   */
  resetToDefaults(): void {
    if (this.immutable) {
      throw new Error('Configuration is immutable');
    }

    this.config = { ...DEFAULT_CONFIGURATION };
  }

  /**
   * Export configuration
   */
  export(): Record<string, any> {
    return JSON.parse(JSON.stringify(this.config));
  }

  /**
   * Import configuration
   */
  static import(data: any): ConfigurationManager {
    return new ConfigurationManager(data);
  }
}
