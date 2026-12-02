import { describe, it, expect, beforeEach } from '@jest/globals';
import { ResourceCleanupManager } from '../../../src/hardening/resource-cleanup';

describe('ResourceCleanupManager', () => {
  let cleanupManager: ResourceCleanupManager;

  beforeEach(() => {
    cleanupManager = new ResourceCleanupManager(5000);
  });

  describe('Initialization', () => {
    it('should initialize with default timeout', () => {
      const manager = new ResourceCleanupManager();
      expect(manager.getTimeout()).toBe(30000);
    });

    it('should initialize with custom timeout', () => {
      const manager = new ResourceCleanupManager(10000);
      expect(manager.getTimeout()).toBe(10000);
    });

    it('should reject invalid timeout (too low)', () => {
      expect(() => new ResourceCleanupManager(500)).toThrow();
    });

    it('should reject invalid timeout (too high)', () => {
      expect(() => new ResourceCleanupManager(200000)).toThrow();
    });
  });

  describe('Cleanup Task Registration', () => {
    it('should register a cleanup task', () => {
      const task = async () => {};
      cleanupManager.registerCleanup('test', task);
      expect(cleanupManager.getTaskCount()).toBe(1);
    });

    it('should register multiple cleanup tasks', () => {
      cleanupManager.registerCleanup('task1', async () => {});
      cleanupManager.registerCleanup('task2', async () => {});
      expect(cleanupManager.getTaskCount()).toBe(2);
    });

    it('should reject duplicate task names', () => {
      cleanupManager.registerCleanup('test', async () => {});
      expect(() => cleanupManager.registerCleanup('test', async () => {})).toThrow();
    });

    it('should unregister a cleanup task', () => {
      cleanupManager.registerCleanup('test', async () => {});
      const removed = cleanupManager.unregisterCleanup('test');
      expect(removed).toBe(true);
      expect(cleanupManager.getTaskCount()).toBe(0);
    });

    it('should return false when unregistering non-existent task', () => {
      const removed = cleanupManager.unregisterCleanup('nonexistent');
      expect(removed).toBe(false);
    });

    it('should clear all tasks', () => {
      cleanupManager.registerCleanup('task1', async () => {});
      cleanupManager.registerCleanup('task2', async () => {});
      cleanupManager.clear();
      expect(cleanupManager.getTaskCount()).toBe(0);
    });
  });

  describe('Cleanup Execution', () => {
    it('should execute registered cleanup tasks', async () => {
      let executed = false;
      cleanupManager.registerCleanup('test', async () => {
        executed = true;
      });

      const result = await cleanupManager.executeCleanup();
      expect(executed).toBe(true);
      expect(result.success).toBe(true);
    });

    it('should execute tasks in registration order', async () => {
      const order: string[] = [];

      cleanupManager.registerCleanup('first', async () => {
        order.push('first');
      });

      cleanupManager.registerCleanup('second', async () => {
        order.push('second');
      });

      cleanupManager.registerCleanup('third', async () => {
        order.push('third');
      });

      await cleanupManager.executeCleanup();
      expect(order).toEqual(['first', 'second', 'third']);
    });

    it('should report cleanup duration', async () => {
      cleanupManager.registerCleanup('test', async () => {
        await new Promise(resolve => setTimeout(resolve, 100));
      });

      const result = await cleanupManager.executeCleanup();
      expect(result.duration).toBeGreaterThanOrEqual(100);
    });

    it('should track cleaned resources', async () => {
      cleanupManager.registerCleanup('resource1', async () => {});
      cleanupManager.registerCleanup('resource2', async () => {});

      const result = await cleanupManager.executeCleanup();
      expect(result.cleaned.resource1).toBeDefined();
      expect(result.cleaned.resource2).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should catch task errors', async () => {
      cleanupManager.registerCleanup('failing', async () => {
        throw new Error('Cleanup failed');
      });

      const result = await cleanupManager.executeCleanup();
      expect(result.success).toBe(false);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0].resource).toBe('failing');
    });

    it('should continue executing tasks on error', async () => {
      let secondExecuted = false;

      cleanupManager.registerCleanup('first', async () => {
        throw new Error('First failed');
      });

      cleanupManager.registerCleanup('second', async () => {
        secondExecuted = true;
      });

      const result = await cleanupManager.executeCleanup();
      expect(secondExecuted).toBe(true);
      expect(result.errors.length).toBe(1);
    });

    it('should report all errors', async () => {
      cleanupManager.registerCleanup('task1', async () => {
        throw new Error('Error 1');
      });

      cleanupManager.registerCleanup('task2', async () => {
        throw new Error('Error 2');
      });

      const result = await cleanupManager.executeCleanup();
      expect(result.errors.length).toBe(2);
    });

    it('should include error messages', async () => {
      cleanupManager.registerCleanup('failing', async () => {
        throw new Error('Specific error message');
      });

      const result = await cleanupManager.executeCleanup();
      expect(result.errors[0].error).toContain('Specific error message');
    });
  });

  describe('Timeout Handling', () => {
    it('should enforce cleanup timeout', async () => {
      const shortManager = new ResourceCleanupManager(100);

      shortManager.registerCleanup('slow', async () => {
        await new Promise(resolve => setTimeout(resolve, 5000));
      });

      const result = await shortManager.executeCleanup();
      expect(result.duration).toBeLessThan(5000);
    });

    it('should report timeout errors', async () => {
      const shortManager = new ResourceCleanupManager(100);

      shortManager.registerCleanup('slow', async () => {
        await new Promise(resolve => setTimeout(resolve, 5000));
      });

      const result = await shortManager.executeCleanup();
      expect(result.errors.some(e => e.error.includes('timeout'))).toBe(true);
    });
  });

  describe('Cleanup Result', () => {
    it('should return cleanup result object', async () => {
      const result = await cleanupManager.executeCleanup();
      expect(result).toBeDefined();
      expect(result.success).toBeOfType('boolean');
      expect(result.duration).toBeOfType('number');
      expect(typeof result.cleaned).toBe('object');
      expect(Array.isArray(result.errors)).toBe(true);
    });

    it('should mark successful cleanup as success', async () => {
      cleanupManager.registerCleanup('task', async () => {});
      const result = await cleanupManager.executeCleanup();
      expect(result.success).toBe(true);
    });

    it('should mark failed cleanup as failure', async () => {
      cleanupManager.registerCleanup('task', async () => {
        throw new Error('Failed');
      });
      const result = await cleanupManager.executeCleanup();
      expect(result.success).toBe(false);
    });
  });

  describe('Multiple Cleanups', () => {
    it('should allow multiple cleanup executions', async () => {
      cleanupManager.registerCleanup('task', async () => {});

      const result1 = await cleanupManager.executeCleanup();
      expect(result1.success).toBe(true);

      const result2 = await cleanupManager.executeCleanup();
      expect(result2.success).toBe(true);
    });

    it('should execute all tasks on each cleanup run', async () => {
      let count = 0;

      cleanupManager.registerCleanup('counter', async () => {
        count++;
      });

      await cleanupManager.executeCleanup();
      await cleanupManager.executeCleanup();

      expect(count).toBe(2);
    });
  });
});
