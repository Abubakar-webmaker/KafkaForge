/**
 * Authorizer - Authorization and access control
 *
 * Phase 10: Performance, Security & Advanced Features
 */

import { SecurityError, validateAccessControlRule } from './security-types.js';
import type {
  Principal,
  AccessControlRule,
  AuthorizationContext,
  AuthorizationDecision,
} from './security-types.js';
import { OperationType, ResourceType } from './security-types.js';

/**
 * Authorizer - Enforce access controls
 */
export class Authorizer {
  private rules: Map<string, AccessControlRule[]>;
  private cacheSize: number;
  private authCache: Map<string, AuthorizationDecision>;
  private enabled: boolean;

  constructor(enabled: boolean = false) {
    this.rules = new Map();
    this.cacheSize = 1000;
    this.authCache = new Map();
    this.enabled = enabled;
  }

  /**
   * Add access control rule
   */
  addRule(rule: AccessControlRule): void {
    if (!validateAccessControlRule(rule)) {
      throw new SecurityError('Invalid ACL rule', 'INVALID_RULE', { rule });
    }

    const key = this.getRuleKey(rule.principal.id);

    if (!this.rules.has(key)) {
      this.rules.set(key, []);
    }

    // Check for duplicate
    const existing = this.rules.get(key)!.find(
      (r) =>
        r.resourceType === rule.resourceType &&
        r.resourceName === rule.resourceName &&
        r.principal.id === rule.principal.id
    );

    if (!existing) {
      this.rules.get(key)!.push(rule);
    }

    // Clear cache when rules change
    this.authCache.clear();
  }

  /**
   * Remove access control rule
   */
  removeRule(principal: Principal, resourceType: ResourceType, resourceName: string): void {
    const key = this.getRuleKey(principal.id);
    const rules = this.rules.get(key);

    if (rules) {
      const index = rules.findIndex(
        (r) => r.resourceType === resourceType && r.resourceName === resourceName && r.principal.id === principal.id
      );

      if (index > -1) {
        rules.splice(index, 1);
      }
    }

    // Clear cache
    this.authCache.clear();
  }

  /**
   * Authorize karo request
   */
  authorize(context: AuthorizationContext): AuthorizationDecision {
    if (!this.enabled) {
      return {
        allowed: true,
        reason: 'Authorization disabled',
        timestamp: Date.now(),
      };
    }

    // Check cache
    const cacheKey = this.getCacheKey(context);
    if (this.authCache.has(cacheKey)) {
      return this.authCache.get(cacheKey)!;
    }

    const decision = this.evaluateRules(context);

    // Cache decision
    if (this.authCache.size >= this.cacheSize) {
      const firstKey = this.authCache.keys().next().value as string | undefined;
      if (firstKey) {
        this.authCache.delete(firstKey);
      }
    }
    this.authCache.set(cacheKey, decision);

    return decision;
  }

  /**
   * Evaluate rules against context
   */
  private evaluateRules(context: AuthorizationContext): AuthorizationDecision {
    const key = this.getRuleKey(context.principal.id);
    const rules = this.rules.get(key) || [];

    // Check explicit deny
    for (const rule of rules) {
      if (!rule.allow && this.ruleMatches(rule, context)) {
        return {
          allowed: false,
          reason: `Explicitly denied by rule for resource ${rule.resourceName}`,
          timestamp: Date.now(),
        };
      }
    }

    // Check explicit allow
    for (const rule of rules) {
      if (rule.allow && this.ruleMatches(rule, context)) {
        return {
          allowed: true,
          reason: `Allowed by rule for resource ${rule.resourceName}`,
          timestamp: Date.now(),
        };
      }
    }

    // Default deny
    return {
      allowed: false,
      reason: 'No matching allow rule found',
      timestamp: Date.now(),
    };
  }

  /**
   * Check if rule matches context
   */
  private ruleMatches(rule: AccessControlRule, context: AuthorizationContext): boolean {
    // Check resource type
    if (rule.resourceType !== context.resourceType) return false;

    // Check resource name (support wildcards)
    if (rule.resourceName !== '*' && rule.resourceName !== context.resourceName) return false;

    // Check operation
    if (!rule.operations.includes(context.operation)) return false;

    return true;
  }

  /**
   * Check if principal can produce
   */
  canProduce(principal: Principal, topicName: string): boolean {
    const context: AuthorizationContext = {
      principal,
      operation: OperationType.PRODUCE,
      resourceType: ResourceType.TOPIC,
      resourceName: topicName,
      timestamp: Date.now(),
    };

    return this.authorize(context).allowed;
  }

  /**
   * Check if principal can consume
   */
  canConsume(principal: Principal, topicName: string, groupId: string): boolean {
    // Need permission on topic
    const topicContext: AuthorizationContext = {
      principal,
      operation: OperationType.CONSUME,
      resourceType: ResourceType.TOPIC,
      resourceName: topicName,
      timestamp: Date.now(),
    };

    if (!this.authorize(topicContext).allowed) return false;

    // Need permission on group
    const groupContext: AuthorizationContext = {
      principal,
      operation: OperationType.CONSUME,
      resourceType: ResourceType.GROUP,
      resourceName: groupId,
      timestamp: Date.now(),
    };

    return this.authorize(groupContext).allowed;
  }

  /**
   * Get rules for principal
   */
  getRulesForPrincipal(principalId: string): AccessControlRule[] {
    const key = this.getRuleKey(principalId);
    return this.rules.get(key) || [];
  }

  /**
   * Get all rules
   */
  getAllRules(): AccessControlRule[] {
    const result: AccessControlRule[] = [];

    for (const rules of this.rules.values()) {
      result.push(...rules);
    }

    return result;
  }

  /**
   * Clear all rules
   */
  clearRules(): void {
    this.rules.clear();
    this.authCache.clear();
  }

  /**
   * Enable/disable authorization
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.authCache.clear();
  }

  /**
   * Check if enabled
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Get cache key
   */
  private getCacheKey(context: AuthorizationContext): string {
    return `${context.principal.id}|${context.operation}|${context.resourceType}|${context.resourceName}`;
  }

  /**
   * Get rule key
   */
  private getRuleKey(principalId: string): string {
    return `rules_${principalId}`;
  }
}
