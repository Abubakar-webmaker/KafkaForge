/**
 * Security Types - Authentication, authorization, and access control
 *
 * Phase 10: Performance, Security & Advanced Features
 */

/**
 * Principal types
 */
export type PrincipalType = 'USER' | 'SERVICE_ACCOUNT' | 'SYSTEM';

/**
 * Principal - Identity of requestor
 */
export interface Principal {
  type: PrincipalType;
  id: string;
  name: string;
  metadata?: Record<string, string>;
}

/**
 * Operation types
 */
export enum OperationType {
  PRODUCE = 'PRODUCE',
  CONSUME = 'CONSUME',
  ADMIN_READ = 'ADMIN_READ',
  ADMIN_WRITE = 'ADMIN_WRITE',
  DESCRIBE = 'DESCRIBE',
  ALTER = 'ALTER',
  MANAGE = 'MANAGE',
}

/**
 * Resource types
 */
export enum ResourceType {
  TOPIC = 'TOPIC',
  GROUP = 'GROUP',
  BROKER = 'BROKER',
  CLUSTER = 'CLUSTER',
  TRANSACTIONAL_ID = 'TRANSACTIONAL_ID',
}

/**
 * Access control rule
 */
export interface AccessControlRule {
  principal: Principal;
  resourceType: ResourceType;
  resourceName: string;
  operations: OperationType[];
  allow: boolean;
  createdAt: number;
}

/**
 * Authorization context
 */
export interface AuthorizationContext {
  principal: Principal;
  operation: OperationType;
  resourceType: ResourceType;
  resourceName: string;
  timestamp: number;
}

/**
 * Authorization decision
 */
export interface AuthorizationDecision {
  allowed: boolean;
  reason?: string;
  timestamp: number;
}

/**
 * Request limits configuration
 */
export interface RequestLimits {
  maxRequestSize: number; // bytes
  maxMessageSize: number; // bytes
  maxBatchSize: number; // records per batch
  maxConnectionsPerClient: number;
  requestTimeoutMs: number;
  maxRequestsInFlight: number;
}

/**
 * Default limits
 */
export const DEFAULT_REQUEST_LIMITS: RequestLimits = {
  maxRequestSize: 100 * 1024 * 1024, // 100 MB
  maxMessageSize: 1 * 1024 * 1024, // 1 MB
  maxBatchSize: 100000,
  maxConnectionsPerClient: 10,
  requestTimeoutMs: 30000, // 30 seconds
  maxRequestsInFlight: 1000,
};

/**
 * Security configuration
 */
export interface SecurityConfig {
  enableAuthentication: boolean;
  enableAuthorization: boolean;
  authenticationTimeout: number;
  requestLimits: RequestLimits;
  inputSizeLimits: {
    topicName: number; // max topic name length
    consumerGroup: number; // max consumer group name length
    principalId: number; // max principal ID length
  };
  logSecretMasking: boolean; // mask secrets in logs
  allowAnonymousRead: boolean; // allow unauthenticated reads
}

/**
 * Default security config
 */
export const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
  enableAuthentication: false, // Off by default for single-node
  enableAuthorization: false,
  authenticationTimeout: 5000,
  requestLimits: DEFAULT_REQUEST_LIMITS,
  inputSizeLimits: {
    topicName: 255,
    consumerGroup: 255,
    principalId: 255,
  },
  logSecretMasking: true,
  allowAnonymousRead: true,
};

/**
 * Security errors
 */
export class SecurityError extends Error {
  constructor(
    message: string,
    public code: string,
    public context?: Record<string, any>
  ) {
    super(message);
    this.name = 'SecurityError';
    Object.setPrototypeOf(this, SecurityError.prototype);
  }
}

/**
 * Validation functions
 */
export function validatePrincipal(principal: Principal): boolean {
  if (!principal) return false;
  if (!['USER', 'SERVICE_ACCOUNT', 'SYSTEM'].includes(principal.type)) return false;
  if (typeof principal.id !== 'string' || principal.id.length === 0) return false;
  if (typeof principal.name !== 'string' || principal.name.length === 0) return false;
  return true;
}

export function validateAccessControlRule(rule: AccessControlRule): boolean {
  if (!rule) return false;
  if (!validatePrincipal(rule.principal)) return false;
  if (!Object.values(ResourceType).includes(rule.resourceType)) return false;
  if (typeof rule.resourceName !== 'string' || rule.resourceName.length === 0) return false;
  if (!Array.isArray(rule.operations) || rule.operations.length === 0) return false;
  if (typeof rule.allow !== 'boolean') return false;
  return true;
}

export function validateRequestLimits(limits: RequestLimits): boolean {
  if (!limits) return false;
  if (limits.maxRequestSize <= 0) return false;
  if (limits.maxMessageSize <= 0) return false;
  if (limits.maxBatchSize <= 0) return false;
  if (limits.maxConnectionsPerClient <= 0) return false;
  if (limits.requestTimeoutMs <= 0) return false;
  if (limits.maxRequestsInFlight <= 0) return false;
  if (limits.maxMessageSize > limits.maxRequestSize) return false;
  return true;
}
