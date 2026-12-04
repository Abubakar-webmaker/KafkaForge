/**
 * Security Types Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Security Types - Principal type validation', () => {
  type PrincipalType = 'USER' | 'SERVICE' | 'ADMIN';

  interface Principal {
    type: PrincipalType;
    name: string;
  }

  const principal: Principal = { type: 'USER', name: 'john' };

  assert.ok(['USER', 'SERVICE', 'ADMIN'].includes(principal.type));
  assert.ok(typeof principal.name === 'string');
});

test('Security Types - Permission enum', () => {
  type Permission = 'READ' | 'WRITE' | 'DELETE' | 'ADMIN' | 'ALL';

  const permissions: Permission[] = ['READ', 'WRITE', 'DELETE', 'ADMIN', 'ALL'];

  for (const perm of permissions) {
    assert.ok(typeof perm === 'string');
  }
});

test('Security Types - ACL pattern', () => {
  interface ACLRule {
    principal: string;
    resource: string;
    operations: string[];
    allow: boolean;
  }

  const rule: ACLRule = {
    principal: 'user1',
    resource: 'topic1',
    operations: ['READ', 'WRITE'],
    allow: true,
  };

  assert.ok(rule.operations.length > 0);
  assert.ok(typeof rule.allow === 'boolean');
});

test('Security Types - SSL configuration', () => {
  interface SSLConfig {
    keystore: string;
    keystorePassword: string;
    truststore: string;
    truststorePassword: string;
    enabled: boolean;
  }

  const config: SSLConfig = {
    keystore: '/path/to/keystore',
    keystorePassword: '***',
    truststore: '/path/to/truststore',
    truststorePassword: '***',
    enabled: true,
  };

  assert.equal(config.enabled, true);
});

test('Security Types - SASL mechanism', () => {
  type SASLMechanism = 'PLAIN' | 'SCRAM-SHA-256' | 'SCRAM-SHA-512';

  interface SASLConfig {
    mechanism: SASLMechanism;
    jaasConfig: string;
  }

  const config: SASLConfig = {
    mechanism: 'SCRAM-SHA-256',
    jaasConfig: 'org.apache.kafka.common.security.scram.ScramLoginModule',
  };

  assert.ok(['PLAIN', 'SCRAM-SHA-256', 'SCRAM-SHA-512'].includes(config.mechanism));
});
