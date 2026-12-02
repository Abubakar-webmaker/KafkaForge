import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  Authorizer,
  AccessControlRule,
  Principal,
  PrincipalType,
  ResourceType,
  OperationType,
} from '../../src/security';

describe('Security Integration Tests', () => {
  let authorizer: Authorizer;

  beforeEach(() => {
    authorizer = new Authorizer();
  });

  describe('Real-world ACL Scenarios', () => {
    it('should handle multi-topic producer setup', () => {
      const producer: Principal = { type: PrincipalType.CLIENT, name: 'order-producer' };
      const ordersTopic = { type: ResourceType.TOPIC, name: 'orders' };
      const eventsTopic = { type: ResourceType.TOPIC, name: 'events' };
      
      const rule1: AccessControlRule = {
        principal: producer,
        resource: ordersTopic,
        operations: [OperationType.PRODUCE, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      const rule2: AccessControlRule = {
        principal: producer,
        resource: eventsTopic,
        operations: [OperationType.PRODUCE, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule1);
      authorizer.addRule(rule2);
      
      expect(authorizer.canProduce(producer, 'orders')).toBe(true);
      expect(authorizer.canProduce(producer, 'events')).toBe(true);
      expect(authorizer.canConsume(producer, 'orders')).toBe(false);
    });

    it('should handle multi-consumer group setup', () => {
      const consumer1: Principal = { type: PrincipalType.CLIENT, name: 'order-processor' };
      const consumer2: Principal = { type: PrincipalType.CLIENT, name: 'event-logger' };
      const ordersGroup = { type: ResourceType.GROUP, name: 'order-processors' };
      const eventsGroup = { type: ResourceType.GROUP, name: 'event-loggers' };
      
      const rule1: AccessControlRule = {
        principal: consumer1,
        resource: ordersGroup,
        operations: [OperationType.CONSUME, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      const rule2: AccessControlRule = {
        principal: consumer2,
        resource: eventsGroup,
        operations: [OperationType.CONSUME, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule1);
      authorizer.addRule(rule2);
      
      expect(authorizer.canConsume(consumer1, 'order-processors')).toBe(true);
      expect(authorizer.canConsume(consumer2, 'event-loggers')).toBe(true);
      expect(authorizer.canConsume(consumer1, 'event-loggers')).toBe(false);
    });

    it('should handle admin user with cluster-wide permissions', () => {
      const admin: Principal = { type: PrincipalType.USER, name: 'admin' };
      const clusterResource = { type: ResourceType.CLUSTER, name: '*' };
      
      const rule: AccessControlRule = {
        principal: admin,
        resource: clusterResource,
        operations: [
          OperationType.ADMIN_READ,
          OperationType.ADMIN_WRITE,
          OperationType.MANAGE,
        ],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule);
      
      expect(authorizer.canAdminRead(admin, '*')).toBe(true);
      expect(authorizer.canAdminWrite(admin, '*')).toBe(true);
      expect(authorizer.canDescribe(admin, '*')).toBe(false);
    });

    it('should enforce deny rules over allow rules', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'user1' };
      const topic = { type: ResourceType.TOPIC, name: 'sensitive' };
      
      const allowRule: AccessControlRule = {
        principal: user,
        resource: { type: ResourceType.TOPIC, name: '*' },
        operations: [OperationType.PRODUCE, OperationType.CONSUME],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      const denyRule: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.PRODUCE],
        effect: 'deny',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(allowRule);
      authorizer.addRule(denyRule);
      
      expect(authorizer.canConsume(user, 'sensitive')).toBe(true);
      expect(authorizer.canProduce(user, 'sensitive')).toBe(false);
    });

    it('should handle broker-to-broker replication permissions', () => {
      const broker1: Principal = { type: PrincipalType.BROKER, name: 'broker-1' };
      const broker2: Principal = { type: PrincipalType.BROKER, name: 'broker-2' };
      const brokerResource = { type: ResourceType.BROKER, name: '*' };
      
      const rule1: AccessControlRule = {
        principal: broker1,
        resource: brokerResource,
        operations: [OperationType.ADMIN_READ, OperationType.ADMIN_WRITE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      const rule2: AccessControlRule = {
        principal: broker2,
        resource: brokerResource,
        operations: [OperationType.ADMIN_READ, OperationType.ADMIN_WRITE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule1);
      authorizer.addRule(rule2);
      
      expect(authorizer.canAdminRead(broker1, '*')).toBe(true);
      expect(authorizer.canAdminWrite(broker1, '*')).toBe(true);
      expect(authorizer.canAdminRead(broker2, '*')).toBe(true);
    });
  });

  describe('ACL Rule Combinations', () => {
    it('should handle multiple operations in single rule', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'alice' };
      const topic = { type: ResourceType.TOPIC, name: 'orders' };
      
      const rule: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [
          OperationType.PRODUCE,
          OperationType.CONSUME,
          OperationType.DESCRIBE,
          OperationType.ALTER,
        ],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule);
      
      expect(authorizer.canProduce(user, 'orders')).toBe(true);
      expect(authorizer.canConsume(user, 'orders')).toBe(true);
      expect(authorizer.canDescribe(user, 'orders')).toBe(true);
    });

    it('should handle resource patterns with wildcards', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'alice' };
      
      const rule: AccessControlRule = {
        principal: user,
        resource: { type: ResourceType.TOPIC, name: 'prod-*' },
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule);
      
      expect(authorizer.canProduce(user, 'prod-orders')).toBe(true);
      expect(authorizer.canProduce(user, 'prod-events')).toBe(true);
      expect(authorizer.canProduce(user, 'dev-orders')).toBe(false);
    });

    it('should handle per-resource ACLs with global wildcards', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'alice' };
      const brokerResource = { type: ResourceType.BROKER, name: '*' };
      
      const brokerRule: AccessControlRule = {
        principal: user,
        resource: brokerResource,
        operations: [OperationType.ADMIN_READ],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      const topicRule: AccessControlRule = {
        principal: user,
        resource: { type: ResourceType.TOPIC, name: 'monitoring' },
        operations: [OperationType.PRODUCE, OperationType.CONSUME],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(brokerRule);
      authorizer.addRule(topicRule);
      
      expect(authorizer.canAdminRead(user, '*')).toBe(true);
      expect(authorizer.canProduce(user, 'monitoring')).toBe(true);
      expect(authorizer.canProduce(user, 'other-topic')).toBe(false);
    });
  });

  describe('Dynamic ACL Updates', () => {
    it('should handle adding rules dynamically', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'alice' };
      const topic = { type: ResourceType.TOPIC, name: 'orders' };
      
      expect(authorizer.canProduce(user, 'orders')).toBe(false);
      
      const rule: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule);
      expect(authorizer.canProduce(user, 'orders')).toBe(true);
    });

    it('should handle removing rules', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'alice' };
      const topic = { type: ResourceType.TOPIC, name: 'orders' };
      
      const rule: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule);
      expect(authorizer.canProduce(user, 'orders')).toBe(true);
      
      authorizer.removeRule(rule);
      expect(authorizer.canProduce(user, 'orders')).toBe(false);
    });

    it('should handle replacing rules', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'alice' };
      const topic = { type: ResourceType.TOPIC, name: 'orders' };
      
      const rule1: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule1);
      expect(authorizer.canProduce(user, 'orders')).toBe(true);
      expect(authorizer.canConsume(user, 'orders')).toBe(false);
      
      authorizer.removeRule(rule1);
      
      const rule2: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.CONSUME],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule2);
      expect(authorizer.canConsume(user, 'orders')).toBe(true);
      expect(authorizer.canProduce(user, 'orders')).toBe(false);
    });
  });

  describe('Complex Authorization Scenarios', () => {
    it('should handle separation of concerns across multiple teams', () => {
      const dataTeam: Principal = { type: PrincipalType.CLIENT, name: 'data-team' };
      const opsTeam: Principal = { type: PrincipalType.CLIENT, name: 'ops-team' };
      const dataTopics = { type: ResourceType.TOPIC, name: 'data-*' };
      const metricsTopics = { type: ResourceType.TOPIC, name: 'metrics-*' };
      
      const dataTeamRule: AccessControlRule = {
        principal: dataTeam,
        resource: dataTopics,
        operations: [OperationType.PRODUCE, OperationType.CONSUME],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      const opsTeamRule: AccessControlRule = {
        principal: opsTeam,
        resource: metricsTopics,
        operations: [OperationType.PRODUCE, OperationType.CONSUME],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(dataTeamRule);
      authorizer.addRule(opsTeamRule);
      
      expect(authorizer.canProduce(dataTeam, 'data-orders')).toBe(true);
      expect(authorizer.canProduce(dataTeam, 'metrics-cpu')).toBe(false);
      expect(authorizer.canProduce(opsTeam, 'metrics-memory')).toBe(true);
      expect(authorizer.canProduce(opsTeam, 'data-orders')).toBe(false);
    });

    it('should handle gradual permission elevation', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'newuser' };
      const topic = { type: ResourceType.TOPIC, name: 'orders' };
      
      // Start with read-only
      const readRule: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.CONSUME, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(readRule);
      expect(authorizer.canConsume(user, 'orders')).toBe(true);
      expect(authorizer.canProduce(user, 'orders')).toBe(false);
      
      // Upgrade to write permission
      authorizer.removeRule(readRule);
      
      const writeRule: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.CONSUME, OperationType.PRODUCE, OperationType.DESCRIBE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(writeRule);
      expect(authorizer.canConsume(user, 'orders')).toBe(true);
      expect(authorizer.canProduce(user, 'orders')).toBe(true);
    });
  });

  describe('ACL Cache Effectiveness', () => {
    it('should cache repeated permission checks', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'alice' };
      const topic = { type: ResourceType.TOPIC, name: 'orders' };
      
      const rule: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule);
      
      // Multiple checks should use cache
      for (let i = 0; i < 100; i++) {
        expect(authorizer.canProduce(user, 'orders')).toBe(true);
      }
    });

    it('should invalidate cache when rules change', () => {
      const user: Principal = { type: PrincipalType.USER, name: 'alice' };
      const topic = { type: ResourceType.TOPIC, name: 'orders' };
      
      const rule: AccessControlRule = {
        principal: user,
        resource: topic,
        operations: [OperationType.PRODUCE],
        effect: 'allow',
        createdAt: Date.now(),
      };
      
      authorizer.addRule(rule);
      expect(authorizer.canProduce(user, 'orders')).toBe(true);
      
      authorizer.removeRule(rule);
      expect(authorizer.canProduce(user, 'orders')).toBe(false);
    });
  });
});
