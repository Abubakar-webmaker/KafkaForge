import { describe, it, expect, beforeEach } from '@jest/globals';
import { StartupValidator } from '../../src/hardening/startup-validator';
import { ResourceCleanupManager } from '../../src/hardening/resource-cleanup';
import { DataIntegrityValidator } from '../../src/hardening/data-integrity';
import { OperationalReadinessManager } from '../../src/hardening/operational-readiness';

describe('Hardening Integration - Lifecycle and Recovery', () => {
  describe('Full Startup Validation Flow', () => {
    it('should validate startup and report results', () => {
      const validation = StartupValidator.validateStartup();
      const report = StartupValidator.reportValidation(validation);

      expect(report).toContain(validation.valid ? '✓' : '✗');
      expect(report).toContain('Startup');
    });

    it('should detect environment issues', () => {
      const validation = StartupValidator.validateStartup();
      expect(validation.diagnostics.nodeVersion).toBeDefined();
      expect(validation.diagnostics.platform).toBeDefined();
      expect(validation.diagnostics.memory).toBeDefined();
    });

    it('should not block startup for warnings', () => {
      const validation = StartupValidator.validateStartup();
      // Even with warnings, startup should be allowed if no errors
      expect(validation.valid || validation.errors.length === 0).toBe(true);
    });
  });

  describe('Graceful Shutdown with Cleanup', () => {
    it('should execute cleanup tasks in order during shutdown', async () => {
      const manager = new ResourceCleanupManager(5000);
      const order: string[] = [];

      // Register cleanup tasks in dependency order
      manager.registerCleanup('stop-network', async () => {
        order.push('stop-network');
      });

      manager.registerCleanup('flush-buffers', async () => {
        order.push('flush-buffers');
      });

      manager.registerCleanup('close-files', async () => {
        order.push('close-files');
      });

      const result = await manager.executeCleanup();

      expect(result.success).toBe(true);
      expect(order).toEqual(['stop-network', 'flush-buffers', 'close-files']);
    });

    it('should continue cleanup even on partial failures', async () => {
      const manager = new ResourceCleanupManager(5000);
      const executed: string[] = [];

      manager.registerCleanup('task1', async () => {
        executed.push('task1');
        throw new Error('Task 1 failed');
      });

      manager.registerCleanup('task2', async () => {
        executed.push('task2');
      });

      manager.registerCleanup('task3', async () => {
        executed.push('task3');
      });

      const result = await manager.executeCleanup();

      expect(executed.length).toBe(3);
      expect(result.errors.length).toBe(1);
      expect(result.cleaned.task2).toBeDefined();
      expect(result.cleaned.task3).toBeDefined();
    });

    it('should enforce cleanup timeout', async () => {
      const manager = new ResourceCleanupManager(100);

      manager.registerCleanup('slow-task', async () => {
        await new Promise(resolve => setTimeout(resolve, 5000));
      });

      const result = await manager.executeCleanup();
      expect(result.duration).toBeLessThan(500);
    });
  });

  describe('Data Integrity During Transitions', () => {
    it('should validate replication state before accepting writes', () => {
      const isrCheck = DataIntegrityValidator.validateReplicationConsistency(1, [1, 2, 3], [1, 2, 3]);
      const offsetCheck = DataIntegrityValidator.validateOffsetConsistency(0, 100, 100, 100);

      expect(isrCheck.passed).toBe(true);
      expect(offsetCheck.passed).toBe(true);
    });

    it('should detect split-brain scenario (leader not in ISR)', () => {
      const result = DataIntegrityValidator.validateReplicationConsistency(1, [1, 2, 3], [2, 3]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Leader');
    });

    it('should validate recovery safety before accepting client requests', () => {
      const result = DataIntegrityValidator.validateRecoverySafety(1, [1, 2, 3], [], 1);
      expect(result.passed).toBe(true);
    });

    it('should block requests if ISR is empty', () => {
      const result = DataIntegrityValidator.validateRecoverySafety(1, [], [1, 2, 3], 2);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('ISR is empty');
    });
  });

  describe('Operational Readiness During Startup', () => {
    it('should track component readiness during startup', () => {
      const readiness = new OperationalReadinessManager();
      expect(readiness.getState()).toBe('STARTING');

      // Register components that need to become ready
      readiness.registerComponent('storage');
      readiness.registerComponent('network');
      readiness.registerComponent('replication');

      // Gradually bring components online
      readiness.reportComponentHealth('storage', true);
      expect(readiness.isHealthy()).toBe(false);

      readiness.reportComponentHealth('network', true);
      expect(readiness.isHealthy()).toBe(false);

      readiness.reportComponentHealth('replication', true);
      expect(readiness.isHealthy()).toBe(true);

      // Now broker can be marked as ready
      readiness.transitionTo('READY');
      expect(readiness.isReady()).toBe(true);
    });

    it('should report HTTP status appropriate for each state', () => {
      const readiness = new OperationalReadinessManager();

      expect(readiness.getHTTPStatus().status).toBe(503); // Starting

      readiness.transitionTo('READY');
      expect(readiness.getHTTPStatus().status).toBe(200); // Ready

      readiness.registerComponent('storage');
      readiness.reportComponentHealth('storage', false);
      expect(readiness.getHTTPStatus().status).toBe(503); // Unhealthy
    });

    it('should provide diagnostic info on startup', () => {
      const readiness = new OperationalReadinessManager();
      readiness.registerComponent('storage');
      readiness.registerComponent('network');
      readiness.reportComponentHealth('storage', true);

      const diag = readiness.getStartupDiagnostics();
      expect(diag.componentCount).toBe(2);
      expect(diag.healthyComponents).toBe(1);
      expect(diag.startupTimeMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Recovery Flow', () => {
    it('should validate partition state after crash recovery', () => {
      const offsets = { start: 0, next: 500, hwm: 500, leo: 500 };
      const replication = { leaderId: 1, replicas: [1, 2, 3], isr: [1, 2, 3] };
      const partition = { topic: 'orders', partition: 0, leaderId: 1, replicas: [1, 2, 3] };

      const result = DataIntegrityValidator.runComprehensiveChecks(
        offsets,
        replication,
        partition
      );

      expect(result.valid).toBe(true);
      expect(result.errors.length).toBe(0);
    });

    it('should detect corruption requiring manual intervention', () => {
      // Scenario: Recovered partition has hwm > leo
      const result = DataIntegrityValidator.validateOffsetConsistency(0, 100, 150, 100);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('High watermark');
    });

    it('should handle partial replica failure gracefully', () => {
      // Scenario: One replica is offline but ISR is still safe
      const result = DataIntegrityValidator.validateRecoverySafety(1, [1, 2], [3], 1);
      expect(result.passed).toBe(true); // Can still serve with 2-out-of-3
    });

    it('should require manual intervention for quorum loss', () => {
      // Scenario: Too many replicas offline, cannot reach quorum
      const result = DataIntegrityValidator.validateRecoverySafety(1, [1], [2, 3, 4], 1);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('offline');
    });
  });

  describe('Shutdown Verification', () => {
    it('should validate all components shut down cleanly', async () => {
      const manager = new ResourceCleanupManager(5000);
      const shutdownOrder: string[] = [];

      // Simulate graceful shutdown order
      manager.registerCleanup('stop-accepting-requests', async () => {
        shutdownOrder.push('stop-accepting');
      });

      manager.registerCleanup('stop-background-tasks', async () => {
        shutdownOrder.push('stop-background');
      });

      manager.registerCleanup('flush-replication-log', async () => {
        shutdownOrder.push('flush-replication');
      });

      manager.registerCleanup('close-network-connections', async () => {
        shutdownOrder.push('close-network');
      });

      manager.registerCleanup('close-storage', async () => {
        shutdownOrder.push('close-storage');
      });

      const result = await manager.executeCleanup();

      expect(result.success).toBe(true);
      expect(shutdownOrder.length).toBe(5);
      // Verify order is dependency-respecting
      expect(shutdownOrder.indexOf('stop-accepting')).toBeLessThan(shutdownOrder.indexOf('close-network'));
    });
  });

  describe('End-to-End Startup and Shutdown', () => {
    it('should validate complete startup sequence', () => {
      // 1. Validate startup preconditions
      const startupValidation = StartupValidator.validateStartup();
      expect(startupValidation.valid).toBe(true);

      // 2. Initialize readiness tracking
      const readiness = new OperationalReadinessManager();
      expect(readiness.getState()).toBe('STARTING');

      // 3. Register and validate components
      readiness.registerComponent('configuration');
      readiness.registerComponent('storage');
      readiness.registerComponent('network');
      readiness.registerComponent('replication');

      // 4. Bring components online
      readiness.reportComponentHealth('configuration', true);
      readiness.reportComponentHealth('storage', true);
      readiness.reportComponentHealth('network', true);
      readiness.reportComponentHealth('replication', true);

      // 5. Mark as ready
      expect(readiness.isHealthy()).toBe(true);
      readiness.transitionTo('READY');
      expect(readiness.isReady()).toBe(true);

      // 6. Validate startup diagnostics
      const diag = readiness.getStartupDiagnostics();
      expect(diag.healthyComponents).toBe(4);
    });

    it('should validate complete shutdown sequence', async () => {
      const cleanup = new ResourceCleanupManager(5000);
      let shutdownSuccess = true;

      // Register shutdown tasks
      cleanup.registerCleanup('stop-accepting', async () => {
        // Transition to draining state
      });

      cleanup.registerCleanup('shutdown-components', async () => {
        // Shutdown all components
      });

      cleanup.registerCleanup('close-resources', async () => {
        // Close files, connections, etc.
      });

      const result = await cleanup.executeCleanup();
      shutdownSuccess = result.success;

      expect(shutdownSuccess).toBe(true);
      expect(result.cleaned['stop-accepting']).toBeDefined();
      expect(result.cleaned['shutdown-components']).toBeDefined();
      expect(result.cleaned['close-resources']).toBeDefined();
    });
  });
});
