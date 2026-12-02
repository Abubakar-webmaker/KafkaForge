import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  Authorizer,
  AccessControlRule,
  Principal,
  PrincipalType,
  ResourceType,
  OperationType,
} from '../../../src/security';

describe('Authorizer', () => {
  let authorizer: Authorizer;
  const principal: Principal = { type: PrincipalType.USER, name: 'alice' };
  const topicResource = { type: ResourceType.TOPIC, name: 'orders' };
  const groupResource = { type: ResourceType.GROUP, name: 'my-group' };

  beforeEach(() => {
    authorizer = new Authorizer();
  });

  describe('ACL Management', () => {
    it('should add an access control rule', () => {
      const rule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      expect(() => authorizer.addRule(rule)).not.toThrow();
    });

    it('should add multiple rules', () => {
      const rule1: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      const rule2: AccessControlRule = {
        principal,
        resource: groupResource,
        operations: [OperationType.CONSUME],
        effect: 'allow',
        createdAt: Date.now(),
      };
      expect(() => {
        authorizer.addRule(rule1);
        authorizer.addRule(rule2);
      }).not.toThrow();
    });

    it('should remove an access control rule', () => {
      const rule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(() => authorizer.removeRule(rule)).not.toThrow();
    });

    it('should get all rules', () => {
      const rule1: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      const rule2: AccessControlRule = {
        principal,
        resource: groupResource,
        operations: [OperationType.CONSUME],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule1);
      authorizer.addRule(rule2);
      const rules = authorizer.getAllRules();
      expect(rules.length).toBe(2);
    });

    it('should clear all rules', () => {
      const rule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      authorizer.clearAllRules();
      expect(authorizer.getAllRules().length).toBe(0);
    });
  });

  describe('Authorization Checks', () => {
    beforeEach(() => {
      const allowRule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(allowRule);
    });

    it('should allow authorized produce operation', () => {
      const result = authorizer.canProduce(principal, topicResource.name);
      expect(result).toBe(true);
    });

    it('should allow authorized describe operation', () => {
      const result = authorizer.canDescribe(principal, topicResource.name);
      expect(result).toBe(true);
    });

    it('should deny unauthorized consume operation', () => {
      const result = authorizer.canConsume(principal, topicResource.name);
      expect(result).toBe(false);
    });

    it('should deny operation for unauthorized principal', () => {
      const otherPrincipal: Principal = { type: PrincipalType.USER, name: 'bob' };
      const result = authorizer.canProduce(otherPrincipal, topicResource.name);
      expect(result).toBe(false);
    });

    it('should deny operation for different resource', () => {
      const differentTopic = { type: ResourceType.TOPIC, name: 'payments' };
      const result = authorizer.canProduce(principal, differentTopic.name);
      expect(result).toBe(false);
    });

    it('should respect deny rules', () => {
      const denyRule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'deny',
        createdAt: Date.now(),
      };
      authorizer.addRule(denyRule);
      const result = authorizer.canProduce(principal, topicResource.name);
      expect(result).toBe(false);
    });

    it('should evaluate multiple operations in one rule', () => {
      const rule: AccessControlRule = {
        principal,
        resource: groupResource,
        operations: [OperationType.CONSUME, OperationType.ADMIN_READ],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canConsume(principal, groupResource.name)).toBe(true);
      expect(authorizer.canAdminRead(principal, groupResource.name)).toBe(true);
      expect(authorizer.canProduce(principal, groupResource.name)).toBe(false);
    });
  });

  describe('Specific Permission Checks', () => {
    it('should check canProduce correctly', () => {
      const rule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canProduce(principal, topicResource.name)).toBe(true);
      expect(authorizer.canConsume(principal, topicResource.name)).toBe(false);
    });

    it('should check canConsume correctly', () => {
      const rule: AccessControlRule = {
        principal,
        resource: groupResource,
        operations: [OperationType.CONSUME],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canConsume(principal, groupResource.name)).toBe(true);
      expect(authorizer.canProduce(principal, groupResource.name)).toBe(false);
    });

    it('should check canDescribe correctly', () => {
      const rule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canDescribe(principal, topicResource.name)).toBe(true);
    });

    it('should check canAdminRead correctly', () => {
      const rule: AccessControlRule = {
        principal,
        resource: { type: ResourceType.BROKER, name: '*' },
        operations: [OperationType.ADMIN_READ],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canAdminRead(principal, '*')).toBe(true);
    });

    it('should check canAdminWrite correctly', () => {
      const rule: AccessControlRule = {
        principal,
        resource: { type: ResourceType.BROKER, name: '*' },
        operations: [OperationType.ADMIN_WRITE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canAdminWrite(principal, '*')).toBe(true);
    });
  });

  describe('ACL Cache', () => {
    it('should cache authorization results', () => {
      const rule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      
      // First call
      const result1 = authorizer.canProduce(principal, topicResource.name);
      // Second call should use cache
      const result2 = authorizer.canProduce(principal, topicResource.name);
      
      expect(result1).toBe(true);
      expect(result2).toBe(true);
    });

    it('should invalidate cache when rules change', () => {
      const rule: AccessControlRule = {
        principal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule);
      expect(authorizer.canProduce(principal, topicResource.name)).toBe(true);
      
      authorizer.removeRule(rule);
      expect(authorizer.canProduce(principal, topicResource.name)).toBe(false);
    });
  });

  describe('Wildcard Matching', () => {
    it('should support wildcard resource names', () => {
      const wildcardRule: AccessControlRule = {
        principal,
        resource: { type: ResourceType.TOPIC, name: '*' },
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(wildcardRule);
      
      expect(authorizer.canProduce(principal, 'any-topic')).toBe(true);
      expect(authorizer.canProduce(principal, 'another-topic')).toBe(true);
    });

    it('should support prefix wildcard patterns', () => {
      const prefixRule: AccessControlRule = {
        principal,
        resource: { type: ResourceType.TOPIC, name: 'orders-*' },
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(prefixRule);
      
      expect(authorizer.canProduce(principal, 'orders-shipped')).toBe(true);
      expect(authorizer.canProduce(principal, 'orders-cancelled')).toBe(true);
      expect(authorizer.canProduce(principal, 'payments-orders')).toBe(false);
    });
  });

  describe('Multiple Principal Types', () => {
    it('should handle USER principals', () => {
      const userPrincipal: Principal = { type: PrincipalType.USER, name: 'alice' };
      const rule: AccessControlRule = {
        principal: userPrincipal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canProduce(userPrincipal, topicResource.name)).toBe(true);
    });

    it('should handle CLIENT principals', () => {
      const clientPrincipal: Principal = { type: PrincipalType.CLIENT, name: 'producer-app' };
      const rule: AccessControlRule = {
        principal: clientPrincipal,
        resource: topicResource,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canProduce(clientPrincipal, topicResource.name)).toBe(true);
    });

    it('should handle BROKER principals', () => {
      const brokerPrincipal: Principal = { type: PrincipalType.BROKER, name: 'broker-0' };
      const rule: AccessControlRule = {
        principal: brokerPrincipal,
        resource: { type: ResourceType.BROKER, name: '*' },
        operations: [OperationType.ADMIN_READ, OperationType.ADMIN_WRITE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      authorizer.addRule(rule);
      expect(authorizer.canAdminRead(brokerPrincipal, '*')).toBe(true);
    });
  });
});
