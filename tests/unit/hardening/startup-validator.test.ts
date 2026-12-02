import { describe, it, expect } from '@jest/globals';
import { StartupValidator } from '../../../src/hardening/startup-validator';

describe('StartupValidator', () => {
  describe('Startup Validation', () => {
    it('should validate startup preconditions', () => {
      const result = StartupValidator.validateStartup();
      expect(result).toBeDefined();
      expect(result.valid).toBeOfType('boolean');
      expect(Array.isArray(result.errors)).toBe(true);
      expect(Array.isArray(result.warnings)).toBe(true);
    });

    it('should check Node.js version', () => {
      const result = StartupValidator.validateStartup();
      expect(result.diagnostics.nodeVersion).toBeDefined();
    });

    it('should not report errors if Node.js version is valid', () => {
      const result = StartupValidator.validateStartup();
      const nodeVersionErrors = result.errors.filter(e => e.includes('Node.js'));
      expect(nodeVersionErrors.length).toBe(0);
    });

    it('should include memory diagnostics', () => {
      const result = StartupValidator.validateStartup();
      expect(result.diagnostics.memory).toBeDefined();
      expect(result.diagnostics.memory.heapLimitMB).toBeGreaterThan(0);
    });

    it('should include process limits', () => {
      const result = StartupValidator.validateStartup();
      expect(result.diagnostics.processLimits).toBeDefined();
    });

    it('should include platform information', () => {
      const result = StartupValidator.validateStartup();
      expect(result.diagnostics.platform).toBeDefined();
      expect(result.diagnostics.arch).toBeDefined();
    });

    it('should report warnings for low memory', () => {
      const result = StartupValidator.validateStartup();
      const memoryWarnings = result.warnings.filter(w => w.includes('memory') || w.includes('heap'));
      // May or may not have warnings depending on system
      expect(Array.isArray(memoryWarnings)).toBe(true);
    });
  });

  describe('Report Generation', () => {
    it('should report validation results', () => {
      const result = StartupValidator.validateStartup();
      const report = StartupValidator.reportValidation(result);
      expect(report).toBeOfType('string');
      expect(report.length).toBeGreaterThan(0);
    });

    it('should include status indicator in report', () => {
      const result = StartupValidator.validateStartup();
      const report = StartupValidator.reportValidation(result);
      expect(report).toContain(result.valid ? '✓' : '✗');
    });

    it('should include errors in report if present', () => {
      const result = StartupValidator.validateStartup();
      const report = StartupValidator.reportValidation(result);
      if (result.errors.length > 0) {
        expect(report).toContain('ERROR');
      }
    });

    it('should include warnings in report if present', () => {
      const result = StartupValidator.validateStartup();
      const report = StartupValidator.reportValidation(result);
      if (result.warnings.length > 0) {
        expect(report).toContain('WARN');
      }
    });
  });

  describe('Diagnostics', () => {
    it('should provide memory info', () => {
      const result = StartupValidator.validateStartup();
      const memory = result.diagnostics.memory as Record<string, number>;
      expect(memory.heapUsedMB).toBeGreaterThanOrEqual(0);
      expect(memory.heapLimitMB).toBeGreaterThan(0);
      expect(memory.totalSystemMemoryMB).toBeGreaterThan(0);
    });

    it('should validate memory metrics are reasonable', () => {
      const result = StartupValidator.validateStartup();
      const memory = result.diagnostics.memory as Record<string, number>;
      expect(memory.heapUsedMB).toBeLessThanOrEqual(memory.heapLimitMB);
      expect(memory.heapLimitMB).toBeLessThanOrEqual(memory.totalSystemMemoryMB * 2);
    });

    it('should provide process limits', () => {
      const result = StartupValidator.validateStartup();
      const limits = result.diagnostics.processLimits as Record<string, unknown>;
      expect(limits.maxOpenFiles).toBeGreaterThan(0);
      expect(limits.maxProcesses).toBeGreaterThan(0);
    });
  });
});
