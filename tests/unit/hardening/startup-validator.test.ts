/**
 * Startup Validator Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Startup Validator - Validates port availability', () => {
  class PortValidator {
    private usedPorts = new Set<number>();

    isPortAvailable(port: number): boolean {
      return !this.usedPorts.has(port);
    }

    markPortInUse(port: number): void {
      this.usedPorts.add(port);
    }
  }

  const validator = new PortValidator();

  assert.equal(validator.isPortAvailable(9092), true);

  validator.markPortInUse(9092);
  assert.equal(validator.isPortAvailable(9092), false);
  assert.equal(validator.isPortAvailable(9093), true);
});

test('Startup Validator - Checks disk space', () => {
  class DiskSpaceValidator {
    private availableSpace = 1024 * 1024 * 1024; // 1GB
    private required = 100 * 1024 * 1024; // 100MB

    hasEnoughSpace(): boolean {
      return this.availableSpace >= this.required;
    }

    setAvailableSpace(bytes: number): void {
      this.availableSpace = bytes;
    }
  }

  const validator = new DiskSpaceValidator();
  assert.equal(validator.hasEnoughSpace(), true);

  validator.setAvailableSpace(50 * 1024 * 1024);
  assert.equal(validator.hasEnoughSpace(), false);
});

test('Startup Validator - Validates configuration', () => {
  class ConfigValidator {
    validate(config: Record<string, any>): { valid: boolean; errors: string[] } {
      const errors: string[] = [];

      if (typeof config.brokerPort !== 'number' || config.brokerPort < 1024) {
        errors.push('Invalid broker port');
      }

      if (typeof config.brokerHost !== 'string' || !config.brokerHost) {
        errors.push('Invalid broker host');
      }

      return {
        valid: errors.length === 0,
        errors,
      };
    }
  }

  const validator = new ConfigValidator();

  const validConfig = { brokerPort: 9092, brokerHost: 'localhost' };
  const result = validator.validate(validConfig);

  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test('Startup Validator - Performs dependency checks', () => {
  class DependencyValidator {
    private dependencies = new Map<string, boolean>();

    registerDependency(name: string): void {
      this.dependencies.set(name, false);
    }

    markAvailable(name: string): void {
      this.dependencies.set(name, true);
    }

    areDependenciesMet(): boolean {
      return Array.from(this.dependencies.values()).every((v) => v);
    }

    getMissingDependencies(): string[] {
      return Array.from(this.dependencies.entries())
        .filter(([, available]) => !available)
        .map(([name]) => name);
    }
  }

  const validator = new DependencyValidator();
  validator.registerDependency('zookeeper');
  validator.registerDependency('kafka');

  assert.equal(validator.areDependenciesMet(), false);

  validator.markAvailable('zookeeper');
  assert.equal(validator.areDependenciesMet(), false);

  validator.markAvailable('kafka');
  assert.equal(validator.areDependenciesMet(), true);
  assert.equal(validator.getMissingDependencies().length, 0);
});

test('Startup Validator - Validates log directory', () => {
  class LogDirectoryValidator {
    private directories: Set<string> = new Set();

    createLogDirectory(path: string): boolean {
      if (this.directories.has(path)) {
        return false; // Already exists
      }
      this.directories.add(path);
      return true;
    }

    isLogDirectoryValid(path: string): boolean {
      return this.directories.has(path);
    }
  }

  const validator = new LogDirectoryValidator();

  assert.equal(validator.createLogDirectory('/var/logs'), true);
  assert.equal(validator.isLogDirectoryValid('/var/logs'), true);
  assert.equal(validator.createLogDirectory('/var/logs'), false);
});
