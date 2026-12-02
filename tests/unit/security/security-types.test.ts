import { describe, it, expect } from '@jest/globals';
import {
  Principal,
  PrincipalType,
  AccessControlRule,
  ResourceType,
  OperationType,
  RequestLimits,
  SecurityConfig,
  validatePrincipal,
  validateAccessControlRule,
  validateRequestLimits,
  validateSecurityConfig,
  createDefaultRequestLimits,
  createDefaultSecurityConfig,
} from '../../../src/security';

describe('Security Types', () => {
  describe('Principal', () => {
    it('should create a valid principal with USER type', () => {
      const principal: Principal = {
        type: PrincipalType.USER,
        name: 'alice',
      };
      expect(validatePrincipal(principal)).toBe(true);
    });

    it('should create a valid principal with CLIENT type', () => {
      const principal: Principal = {
        type: PrincipalType.CLIENT,
        name: 'producer-app',
      };
      expect(validatePrincipal(principal)).toBe(true);
    });

    it('should create a valid principal with BROKER type', () => {
      const principal: Principal = {
        type: PrincipalType.BROKER,
        name: 'broker-0',
      };
      expect(validatePrincipal(principal)).toBe(true);
    });

    it('should validate principal with empty name', () => {
      const principal: Principal = {
        type: PrincipalType.USER,
        name: '',
      };
      expect(validatePrincipal(principal)).toBe(false);
    });

    it('should validate principal with very long name', () => {
      const principal: Principal = {
        type: PrincipalType.USER,
        name: 'a'.repeat(256),
      };
      expect(validatePrincipal(principal)).toBe(true);
    });
  });

  describe('AccessControlRule', () => {
    it('should create a valid ACL rule for PRODUCE', () => {
      const rule: AccessControlRule = {
        principal: { type: PrincipalType.USER, name: 'alice' },
        resource: { type: ResourceType.TOPIC, name: 'orders' },
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      expect(validateAccessControlRule(rule)).toBe(true);
    });

    it('should create a valid ACL rule for multiple operations', () => {
      const rule: AccessControlRule = {
        principal: { type: PrincipalType.CLIENT, name: 'consumer-app' },
        resource: { type: ResourceType.TOPIC, name: 'events' },
        operations: [OperationType.CONSUME, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      expect(validateAccessControlRule(rule)).toBe(true);
    });

    it('should create a valid ACL rule with DENY effect', () => {
      const rule: AccessControlRule = {
        principal: { type: PrincipalType.USER, name: 'bob' },
        resource: { type: ResourceType.TOPIC, name: 'sensitive' },
        operations: [OperationType.PRODUCE, OperationType.CONSUME],
        effect: 'deny',
        createdAt: Date.now(),
      };
      expect(validateAccessControlRule(rule)).toBe(true);
    });

    it('should validate rule with BROKER resource', () => {
      const rule: AccessControlRule = {
        principal: { type: PrincipalType.BROKER, name: 'broker-0' },
        resource: { type: ResourceType.BROKER, name: '*' },
        operations: [OperationType.ADMIN_READ, OperationType.ADMIN_WRITE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      expect(validateAccessControlRule(rule)).toBe(true);
    });

    it('should validate rule with GROUP resource', () => {
      const rule: AccessControlRule = {
        principal: { type: PrincipalType.CLIENT, name: 'consumer-group-app' },
        resource: { type: ResourceType.GROUP, name: 'my-group' },
        operations: [OperationType.CONSUME, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      expect(validateAccessControlRule(rule)).toBe(true);
    });

    it('should reject rule with empty operations', () => {
      const rule: AccessControlRule = {
        principal: { type: PrincipalType.USER, name: 'alice' },
        resource: { type: ResourceType.TOPIC, name: 'orders' },
        operations: [],
        effect: 'allow',
        createdAt: Date.now(),
      };
      expect(validateAccessControlRule(rule)).toBe(false);
    });

    it('should reject rule with invalid effect', () => {
      const rule: any = {
        principal: { type: PrincipalType.USER, name: 'alice' },
        resource: { type: ResourceType.TOPIC, name: 'orders' },
        operations: [OperationType.PRODUCE],
        effect: 'maybe',
        createdAt: Date.now(),
      };
      expect(validateAccessControlRule(rule)).toBe(false);
    });

    it('should reject rule with future creation date', () => {
      const rule: AccessControlRule = {
        principal: { type: PrincipalType.USER, name: 'alice' },
        resource: { type: ResourceType.TOPIC, name: 'orders' },
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now() + 1000000,
      };
      expect(validateAccessControlRule(rule)).toBe(false);
    });
  });

  describe('RequestLimits', () => {
    it('should create default request limits', () => {
      const limits = createDefaultRequestLimits();
      expect(limits.maxRequestSize).toBe(100 * 1024 * 1024); // 100MB
      expect(limits.maxMessageSize).toBe(1 * 1024 * 1024);    // 1MB
      expect(limits.maxBatchSize).toBe(100000);
      expect(limits.maxConnectionsPerClient).toBe(10);
      expect(limits.requestTimeoutMs).toBe(30000);
      expect(limits.maxRequestsInFlight).toBe(1000);
    });

    it('should validate default request limits', () => {
      const limits = createDefaultRequestLimits();
      expect(validateRequestLimits(limits)).toBe(true);
    });

    it('should validate request limits with custom values', () => {
      const limits: RequestLimits = {
        maxRequestSize: 50 * 1024 * 1024,
        maxMessageSize: 500 * 1024,
        maxBatchSize: 50000,
        maxConnectionsPerClient: 5,
        requestTimeoutMs: 15000,
        maxRequestsInFlight: 500,
      };
      expect(validateRequestLimits(limits)).toBe(true);
    });

    it('should reject limits with zero maxRequestSize', () => {
      const limits: RequestLimits = {
        maxRequestSize: 0,
        maxMessageSize: 1 * 1024 * 1024,
        maxBatchSize: 100000,
        maxConnectionsPerClient: 10,
        requestTimeoutMs: 30000,
        maxRequestsInFlight: 1000,
      };
      expect(validateRequestLimits(limits)).toBe(false);
    });

    it('should reject limits with negative maxMessageSize', () => {
      const limits: RequestLimits = {
        maxRequestSize: 100 * 1024 * 1024,
        maxMessageSize: -1,
        maxBatchSize: 100000,
        maxConnectionsPerClient: 10,
        requestTimeoutMs: 30000,
        maxRequestsInFlight: 1000,
      };
      expect(validateRequestLimits(limits)).toBe(false);
    });

    it('should reject limits with maxBatchSize exceeding maxRequestSize', () => {
      const limits: RequestLimits = {
        maxRequestSize: 100 * 1024,
        maxMessageSize: 1 * 1024 * 1024,
        maxBatchSize: 1000000,
        maxConnectionsPerClient: 10,
        requestTimeoutMs: 30000,
        maxRequestsInFlight: 1000,
      };
      expect(validateRequestLimits(limits)).toBe(false);
    });
  });

  describe('SecurityConfig', () => {
    it('should create default security config', () => {
      const config = createDefaultSecurityConfig();
      expect(config.authenticationEnabled).toBe(true);
      expect(config.authorizationEnabled).toBe(true);
      expect(config.aclCacheTtlMs).toBe(300000);
      expect(config.requestLimits).toBeDefined();
    });

    it('should validate default security config', () => {
      const config = createDefaultSecurityConfig();
      expect(validateSecurityConfig(config)).toBe(true);
    });

    it('should validate security config with authentication disabled', () => {
      const config: SecurityConfig = {
        authenticationEnabled: false,
        authorizationEnabled: true,
        aclCacheTtlMs: 300000,
        requestLimits: createDefaultRequestLimits(),
      };
      expect(validateSecurityConfig(config)).toBe(true);
    });

    it('should validate security config with authorization disabled', () => {
      const config: SecurityConfig = {
        authenticationEnabled: true,
        authorizationEnabled: false,
        aclCacheTtlMs: 300000,
        requestLimits: createDefaultRequestLimits(),
      };
      expect(validateSecurityConfig(config)).toBe(true);
    });

    it('should reject config with negative aclCacheTtlMs', () => {
      const config: SecurityConfig = {
        authenticationEnabled: true,
        authorizationEnabled: true,
        aclCacheTtlMs: -1,
        requestLimits: createDefaultRequestLimits(),
      };
      expect(validateSecurityConfig(config)).toBe(false);
    });

    it('should reject config with invalid requestLimits', () => {
      const config: SecurityConfig = {
        authenticationEnabled: true,
        authorizationEnabled: true,
        aclCacheTtlMs: 300000,
        requestLimits: {
          maxRequestSize: 0,
          maxMessageSize: 1 * 1024 * 1024,
          maxBatchSize: 100000,
          maxConnectionsPerClient: 10,
          requestTimeoutMs: 30000,
          maxRequestsInFlight: 1000,
        },
      };
      expect(validateSecurityConfig(config)).toBe(false);
    });

    it('should reject config with zero aclCacheTtlMs', () => {
      const config: SecurityConfig = {
        authenticationEnabled: true,
        authorizationEnabled: true,
        aclCacheTtlMs: 0,
        requestLimits: createDefaultRequestLimits(),
      };
      expect(validateSecurityConfig(config)).toBe(false);
    });
  });

  describe('Operation Types', () => {
    it('should have all required operation types', () => {
      expect(OperationType.PRODUCE).toBeDefined();
      expect(OperationType.CONSUME).toBeDefined();
      expect(OperationType.ADMIN_READ).toBeDefined();
      expect(OperationType.ADMIN_WRITE).toBeDefined();
      expect(OperationType.DESCRIBE).toBeDefined();
      expect(OperationType.ALTER).toBeDefined();
      expect(OperationType.MANAGE).toBeDefined();
    });

    it('should have all required resource types', () => {
      expect(ResourceType.TOPIC).toBeDefined();
      expect(ResourceType.GROUP).toBeDefined();
      expect(ResourceType.BROKER).toBeDefined();
      expect(ResourceType.CLUSTER).toBeDefined();
      expect(ResourceType.TRANSACTIONAL_ID).toBeDefined();
    });
  });
});
