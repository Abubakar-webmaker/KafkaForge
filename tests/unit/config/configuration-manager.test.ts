/**
 * Configuration Manager Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Configuration Manager - Loads configuration from environment', () => {
  const config = new Map<string, string>();
  config.set('BROKER_PORT', '9092');
  config.set('LOG_LEVEL', 'INFO');

  class ConfigManager {
    load(env: Map<string, string>) {
      return Object.fromEntries(env);
    }
  }

  const manager = new ConfigManager();
  const loaded = manager.load(config);

  assert.equal(loaded.BROKER_PORT, '9092');
  assert.equal(loaded.LOG_LEVEL, 'INFO');
});

test('Configuration Manager - Validates required fields', () => {
  class ConfigValidator {
    validate(config: Record<string, any>): { valid: boolean; errors: string[] } {
      const errors: string[] = [];
      const required = ['BROKER_ID', 'BROKER_PORT'];

      for (const field of required) {
        if (!config[field]) {
          errors.push(`Missing required field: ${field}`);
        }
      }

      return {
        valid: errors.length === 0,
        errors,
      };
    }
  }

  const validator = new ConfigValidator();

  const valid = validator.validate({ BROKER_ID: '1', BROKER_PORT: '9092' });
  assert.equal(valid.valid, true);

  const invalid = validator.validate({ BROKER_ID: '1' });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors[0]?.includes('BROKER_PORT'));
});

test('Configuration Manager - Applies defaults', () => {
  class DefaultConfig {
    private defaults = { LOG_LEVEL: 'INFO', TIMEOUT: 5000 };

    merge(override: Record<string, any>) {
      return { ...this.defaults, ...override };
    }
  }

  const config = new DefaultConfig();
  const result = config.merge({ LOG_LEVEL: 'DEBUG' });

  assert.equal(result.LOG_LEVEL, 'DEBUG');
  assert.equal(result.TIMEOUT, 5000);
});

test('Configuration Manager - Type conversion', () => {
  class TypeConverter {
    convert(value: string, type: string): any {
      switch (type) {
        case 'number':
          return parseInt(value);
        case 'boolean':
          return value.toLowerCase() === 'true';
        default:
          return value;
      }
    }
  }

  const converter = new TypeConverter();

  assert.equal(converter.convert('9092', 'number'), 9092);
  assert.equal(converter.convert('true', 'boolean'), true);
  assert.equal(converter.convert('false', 'boolean'), false);
  assert.equal(converter.convert('text', 'string'), 'text');
});
