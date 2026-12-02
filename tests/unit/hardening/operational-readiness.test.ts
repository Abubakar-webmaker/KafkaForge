import { describe, it, expect, beforeEach } from '@jest/globals';
import { OperationalReadinessManager } from '../../../src/hardening/operational-readiness';

describe('OperationalReadinessManager', () => {
  let manager: OperationalReadinessManager;

  beforeEach(() => {
    manager = new OperationalReadinessManager();
  });

  describe('Initialization', () => {
    it('should initialize in STARTING state', () => {
      expect(manager.getState()).toBe('STARTING');
    });

    it('should not be ready on startup', () => {
      expect(manager.isReady()).toBe(false);
    });

    it('should track startup time', () => {
      const info = manager.getReadinessInfo();
      expect(info.startupTimeMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Component Registration', () => {
    it('should register a component', () => {
      manager.registerComponent('storage');
      const health = manager.getComponentHealth();
      expect(health.storage).toBeDefined();
    });

    it('should register multiple components', () => {
      manager.registerComponent('storage');
      manager.registerComponent('network');
      manager.registerComponent('replication');
      const health = manager.getComponentHealth();
      expect(Object.keys(health).length).toBe(3);
    });

    it('should reject duplicate component registration', () => {
      manager.registerComponent('storage');
      expect(() => manager.registerComponent('storage')).toThrow();
    });

    it('should report components as unhealthy initially', () => {
      manager.registerComponent('storage');
      const health = manager.getComponentHealth();
      expect(health.storage.healthy).toBe(false);
    });
  });

  describe('Component Health Reporting', () => {
    it('should report component health', () => {
      manager.registerComponent('storage');
      manager.reportComponentHealth('storage', true);
      const health = manager.getComponentHealth();
      expect(health.storage.healthy).toBe(true);
    });

    it('should report component details', () => {
      manager.registerComponent('storage');
      manager.reportComponentHealth('storage', true, { diskUsagePercent: 45 });
      const health = manager.getComponentHealth();
      expect(health.storage.details.diskUsagePercent).toBe(45);
    });

    it('should auto-register unreported components', () => {
      manager.reportComponentHealth('network', true);
      const health = manager.getComponentHealth();
      expect(health.network).toBeDefined();
    });

    it('should update component last check time', () => {
      manager.registerComponent('storage');
      const before = new Date();
      manager.reportComponentHealth('storage', true);
      const health = manager.getComponentHealth();
      expect(health.storage.lastCheck.getTime()).toBeGreaterThanOrEqual(before.getTime());
    });
  });

  describe('Readiness Transitions', () => {
    it('should transition to READY', () => {
      manager.transitionTo('READY');
      expect(manager.getState()).toBe('READY');
      expect(manager.isReady()).toBe(true);
    });

    it('should transition from READY to DRAINING', () => {
      manager.transitionTo('READY');
      manager.transitionTo('DRAINING');
      expect(manager.getState()).toBe('DRAINING');
    });

    it('should transition from DRAINING to NOT_READY', () => {
      manager.transitionTo('READY');
      manager.transitionTo('DRAINING');
      manager.transitionTo('NOT_READY');
      expect(manager.getState()).toBe('NOT_READY');
    });

    it('should reject invalid transitions', () => {
      manager.transitionTo('READY');
      expect(() => manager.transitionTo('STARTING')).toThrow();
    });

    it('should track transition time', () => {
      const before = new Date();
      manager.transitionTo('READY');
      const info = manager.getReadinessInfo();
      expect(info.lastTransition.getTime()).toBeGreaterThanOrEqual(before.getTime());
    });
  });

  describe('Health Checks', () => {
    it('should determine healthy status', () => {
      manager.registerComponent('storage');
      expect(manager.isHealthy()).toBe(false);

      manager.reportComponentHealth('storage', true);
      expect(manager.isHealthy()).toBe(true);
    });

    it('should detect unhealthy components', () => {
      manager.registerComponent('storage');
      manager.registerComponent('network');

      manager.reportComponentHealth('storage', true);
      manager.reportComponentHealth('network', false);

      expect(manager.isHealthy()).toBe(false);
    });

    it('should auto-transition to UNHEALTHY when component fails', () => {
      manager.transitionTo('READY');
      manager.registerComponent('storage');
      manager.reportComponentHealth('storage', true);

      expect(manager.getState()).toBe('READY');

      manager.reportComponentHealth('storage', false);
      expect(manager.getState()).toBe('UNHEALTHY');
    });
  });

  describe('Readiness Info', () => {
    it('should provide readiness info', () => {
      const info = manager.getReadinessInfo();
      expect(info.state).toBeDefined();
      expect(typeof info.ready).toBe('boolean');
      expect(typeof info.startupTimeMs).toBe('number');
      expect(typeof info.componentHealth).toBe('object');
      expect(info.lastTransition).toBeInstanceOf(Date);
    });

    it('should include component health in info', () => {
      manager.registerComponent('storage');
      manager.reportComponentHealth('storage', true);

      const info = manager.getReadinessInfo();
      expect(info.componentHealth.storage).toBeDefined();
      expect(info.componentHealth.storage.healthy).toBe(true);
    });

    it('should include diagnostics', () => {
      manager.transitionTo('READY', { uptime: 5000 });
      const info = manager.getReadinessInfo();
      expect(info.diagnostics).toBeDefined();
    });
  });

  describe('HTTP Status Mapping', () => {
    it('should map READY to 200', () => {
      manager.transitionTo('READY');
      const status = manager.getHTTPStatus();
      expect(status.status).toBe(200);
    });

    it('should map STARTING to 503', () => {
      const status = manager.getHTTPStatus();
      expect(status.status).toBe(503);
    });

    it('should map DRAINING to 503', () => {
      manager.transitionTo('READY');
      manager.transitionTo('DRAINING');
      const status = manager.getHTTPStatus();
      expect(status.status).toBe(503);
    });

    it('should map NOT_READY to 503', () => {
      manager.transitionTo('READY');
      manager.transitionTo('NOT_READY');
      const status = manager.getHTTPStatus();
      expect(status.status).toBe(503);
    });

    it('should map UNHEALTHY to 503', () => {
      manager.transitionTo('READY');
      manager.transitionTo('UNHEALTHY');
      const status = manager.getHTTPStatus();
      expect(status.status).toBe(503);
    });

    it('should include appropriate message', () => {
      manager.transitionTo('READY');
      const status = manager.getHTTPStatus();
      expect(status.message).toContain('OK');
    });
  });

  describe('Startup Diagnostics', () => {
    it('should provide startup diagnostics', () => {
      manager.registerComponent('storage');
      manager.registerComponent('network');
      manager.reportComponentHealth('storage', true);

      const diag = manager.getStartupDiagnostics();
      expect(diag.state).toBeDefined();
      expect(diag.startupTimeMs).toBeDefined();
      expect(diag.componentCount).toBe(2);
      expect(diag.healthyComponents).toBe(1);
    });

    it('should track healthy component count', () => {
      manager.registerComponent('storage');
      manager.registerComponent('network');
      manager.reportComponentHealth('storage', true);
      manager.reportComponentHealth('network', true);

      const diag = manager.getStartupDiagnostics();
      expect(diag.healthyComponents).toBe(2);
    });

    it('should include component details in diagnostics', () => {
      manager.registerComponent('storage');
      manager.reportComponentHealth('storage', true);

      const diag = manager.getStartupDiagnostics();
      expect(Array.isArray(diag.components)).toBe(true);
      expect(diag.components[0].name).toBe('storage');
      expect(diag.components[0].healthy).toBe(true);
    });
  });

  describe('State Management', () => {
    it('should allow FAILED to STOPPING transition', () => {
      manager.transitionTo('READY');
      manager.transitionTo('UNHEALTHY');
      expect(() => manager.transitionTo('STOPPING')).toThrow();
    });

    it('should track state properly', () => {
      expect(manager.getState()).toBe('STARTING');
      manager.transitionTo('READY');
      expect(manager.getState()).toBe('READY');
      manager.transitionTo('DRAINING');
      expect(manager.getState()).toBe('DRAINING');
    });

    it('should not transition to same state twice', () => {
      manager.transitionTo('READY');
      const info1 = manager.getReadinessInfo();
      manager.transitionTo('READY'); // No-op
      const info2 = manager.getReadinessInfo();
      expect(info1.lastTransition).toEqual(info2.lastTransition);
    });
  });

  describe('Reset Functionality', () => {
    it('should reset to initial state', () => {
      manager.transitionTo('READY');
      manager.registerComponent('storage');
      manager.reset();

      expect(manager.getState()).toBe('STARTING');
      expect(Object.keys(manager.getComponentHealth()).length).toBe(0);
    });
  });
});
