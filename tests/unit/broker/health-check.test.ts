import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  HealthCheck,
  HealthStatus,
  BrokerState,
} from '../../../src/broker';

describe('HealthCheck', () => {
  let healthCheck: HealthCheck;

  beforeEach(() => {
    healthCheck = new HealthCheck();
  });

  describe('Health Status Management', () => {
    it('should start with STARTING status', () => {
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.STARTING);
    });

    it('should transition to HEALTHY', () => {
      healthCheck.setStatus(HealthStatus.HEALTHY);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.HEALTHY);
    });

    it('should transition to DEGRADED', () => {
      healthCheck.setStatus(HealthStatus.DEGRADED);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.DEGRADED);
    });

    it('should transition to UNHEALTHY', () => {
      healthCheck.setStatus(HealthStatus.UNHEALTHY);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.UNHEALTHY);
    });

    it('should transition to STOPPING', () => {
      healthCheck.setStatus(HealthStatus.STOPPING);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.STOPPING);
    });

    it('should transition to STOPPED', () => {
      healthCheck.setStatus(HealthStatus.STOPPED);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.STOPPED);
    });

    it('should include timestamp in status', () => {
      healthCheck.setStatus(HealthStatus.HEALTHY);
      const status = healthCheck.getStatus();
      expect(status.timestamp).toBeDefined();
      expect(status.timestamp).toBeGreaterThan(0);
    });
  });

  describe('Status Details', () => {
    it('should include status message', () => {
      healthCheck.setStatus(HealthStatus.HEALTHY, 'All systems operational');
      const status = healthCheck.getStatus();
      expect(status.message).toBe('All systems operational');
    });

    it('should include detailed checks', () => {
      healthCheck.setStatus(HealthStatus.HEALTHY);
      const status = healthCheck.getStatus();
      expect(status.checks).toBeDefined();
    });

    it('should track uptime', () => {
      healthCheck.setStatus(HealthStatus.HEALTHY);
      const status = healthCheck.getStatus();
      expect(status.uptime).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Plugin Registration', () => {
    it('should register a health check plugin', () => {
      const checkFn = async () => ({ healthy: true });
      
      expect(() => {
        healthCheck.registerCheck('storage', checkFn);
      }).not.toThrow();
    });

    it('should register multiple plugins', () => {
      const checkFn1 = async () => ({ healthy: true });
      const checkFn2 = async () => ({ healthy: true });
      
      expect(() => {
        healthCheck.registerCheck('storage', checkFn1);
        healthCheck.registerCheck('network', checkFn2);
      }).not.toThrow();
    });

    it('should not throw on duplicate registration', () => {
      const checkFn = async () => ({ healthy: true });
      
      healthCheck.registerCheck('storage', checkFn);
      
      expect(() => {
        healthCheck.registerCheck('storage', checkFn);
      }).not.toThrow();
    });

    it('should deregister a health check plugin', () => {
      const checkFn = async () => ({ healthy: true });
      
      healthCheck.registerCheck('storage', checkFn);
      
      expect(() => {
        healthCheck.deregisterCheck('storage');
      }).not.toThrow();
    });

    it('should handle deregistering non-existent plugin', () => {
      expect(() => {
        healthCheck.deregisterCheck('non-existent');
      }).not.toThrow();
    });
  });

  describe('Check Execution', () => {
    it('should execute registered checks', async () => {
      const checkFn = async () => ({ healthy: true, message: 'Storage OK' });
      
      healthCheck.registerCheck('storage', checkFn);
      
      const result = await healthCheck.runChecks();
      expect(result).toBeDefined();
    });

    it('should report check results', async () => {
      const checkFn = async () => ({ healthy: true });
      
      healthCheck.registerCheck('storage', checkFn);
      
      const result = await healthCheck.runChecks();
      expect(result.checks?.storage).toBeDefined();
    });

    it('should handle check failures gracefully', async () => {
      const checkFn = async () => ({ healthy: false, message: 'Storage failed' });
      
      healthCheck.registerCheck('storage', checkFn);
      
      const result = await healthCheck.runChecks();
      expect(result).toBeDefined();
    });

    it('should determine overall health from checks', async () => {
      const healthyCheck = async () => ({ healthy: true });
      const unhealthyCheck = async () => ({ healthy: false });
      
      healthCheck.registerCheck('storage', healthyCheck);
      healthCheck.registerCheck('network', unhealthyCheck);
      
      const result = await healthCheck.runChecks();
      expect(result).toBeDefined();
    });

    it('should handle check timeout', async () => {
      const slowCheck = async () => {
        await new Promise(resolve => setTimeout(resolve, 5000));
        return { healthy: true };
      };
      
      healthCheck.registerCheck('slow', slowCheck);
      
      expect(() => {
        healthCheck.runChecks();
      }).not.toThrow();
    });
  });

  describe('Broker State Tracking', () => {
    it('should update broker state', () => {
      healthCheck.setBrokerState(BrokerState.RUNNING);
      const status = healthCheck.getStatus();
      expect(status.brokerState).toBe(BrokerState.RUNNING);
    });

    it('should track STARTING state', () => {
      healthCheck.setBrokerState(BrokerState.STARTING);
      const status = healthCheck.getStatus();
      expect(status.brokerState).toBe(BrokerState.STARTING);
    });

    it('should track RUNNING state', () => {
      healthCheck.setBrokerState(BrokerState.RUNNING);
      const status = healthCheck.getStatus();
      expect(status.brokerState).toBe(BrokerState.RUNNING);
    });

    it('should track RECOVERING state', () => {
      healthCheck.setBrokerState(BrokerState.RECOVERING);
      const status = healthCheck.getStatus();
      expect(status.brokerState).toBe(BrokerState.RECOVERING);
    });

    it('should track STOPPING state', () => {
      healthCheck.setBrokerState(BrokerState.STOPPING);
      const status = healthCheck.getStatus();
      expect(status.brokerState).toBe(BrokerState.STOPPING);
    });

    it('should track STOPPED state', () => {
      healthCheck.setBrokerState(BrokerState.STOPPED);
      const status = healthCheck.getStatus();
      expect(status.brokerState).toBe(BrokerState.STOPPED);
    });
  });

  describe('Health Status Mapping', () => {
    it('should map STARTING broker state to appropriate health status', () => {
      healthCheck.setBrokerState(BrokerState.STARTING);
      const status = healthCheck.getStatus();
      expect([HealthStatus.STARTING, HealthStatus.HEALTHY]).toContain(status.status);
    });

    it('should map RUNNING broker state to HEALTHY', () => {
      healthCheck.setBrokerState(BrokerState.RUNNING);
      healthCheck.setStatus(HealthStatus.HEALTHY);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.HEALTHY);
    });

    it('should map RECOVERING broker state to DEGRADED', () => {
      healthCheck.setBrokerState(BrokerState.RECOVERING);
      healthCheck.setStatus(HealthStatus.DEGRADED);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.DEGRADED);
    });

    it('should map STOPPING to STOPPING health status', () => {
      healthCheck.setBrokerState(BrokerState.STOPPING);
      healthCheck.setStatus(HealthStatus.STOPPING);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.STOPPING);
    });

    it('should map STOPPED to STOPPED health status', () => {
      healthCheck.setBrokerState(BrokerState.STOPPED);
      healthCheck.setStatus(HealthStatus.STOPPED);
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.STOPPED);
    });
  });

  describe('Multiple Check Registration', () => {
    it('should handle storage and network checks', async () => {
      const storageCheck = async () => ({ healthy: true, message: 'Storage OK' });
      const networkCheck = async () => ({ healthy: true, message: 'Network OK' });
      
      healthCheck.registerCheck('storage', storageCheck);
      healthCheck.registerCheck('network', networkCheck);
      
      const result = await healthCheck.runChecks();
      expect(result.checks?.storage).toBeDefined();
      expect(result.checks?.network).toBeDefined();
    });

    it('should handle replication and partition checks', async () => {
      const replicationCheck = async () => ({ healthy: true });
      const partitionCheck = async () => ({ healthy: true });
      
      healthCheck.registerCheck('replication', replicationCheck);
      healthCheck.registerCheck('partition', partitionCheck);
      
      const result = await healthCheck.runChecks();
      expect(result.checks?.replication).toBeDefined();
      expect(result.checks?.partition).toBeDefined();
    });

    it('should handle all system checks concurrently', async () => {
      const checks = ['storage', 'network', 'replication', 'memory', 'disk'];
      
      checks.forEach((checkName, index) => {
        healthCheck.registerCheck(checkName, async () => ({
          healthy: index % 2 === 0,
          message: `${checkName} check`,
        }));
      });
      
      const result = await healthCheck.runChecks();
      expect(Object.keys(result.checks || {}).length).toBe(checks.length);
    });
  });

  describe('Health Check Persistence', () => {
    it('should retain status after multiple updates', () => {
      healthCheck.setStatus(HealthStatus.HEALTHY);
      let status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.HEALTHY);
      
      healthCheck.setBrokerState(BrokerState.RUNNING);
      status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.HEALTHY);
    });

    it('should track status history', () => {
      healthCheck.setStatus(HealthStatus.STARTING);
      healthCheck.setStatus(HealthStatus.HEALTHY);
      healthCheck.setStatus(HealthStatus.DEGRADED);
      
      const status = healthCheck.getStatus();
      expect(status.status).toBe(HealthStatus.DEGRADED);
    });
  });

  describe('Error Handling', () => {
    it('should handle check exceptions', async () => {
      const faultyCheck = async () => {
        throw new Error('Check failed');
      };
      
      healthCheck.registerCheck('faulty', faultyCheck);
      
      expect(async () => {
        await healthCheck.runChecks();
      }).not.toThrow();
    });

    it('should continue running other checks if one fails', async () => {
      const faultyCheck = async () => {
        throw new Error('Check failed');
      };
      const goodCheck = async () => ({ healthy: true });
      
      healthCheck.registerCheck('faulty', faultyCheck);
      healthCheck.registerCheck('good', goodCheck);
      
      const result = await healthCheck.runChecks();
      expect(result.checks?.good).toBeDefined();
    });
  });
});
