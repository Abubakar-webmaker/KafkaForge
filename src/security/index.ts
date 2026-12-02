/**
 * Security Module - Phase 10
 * Provides role-based access control (RBAC), authorization, and principal management
 * Features:
 * - Principal-based identity (users, clients, brokers)
 * - Resource and operation-based access control
 * - Request authentication and authorization
 * - ACL (Access Control List) enforcement
 * - In-memory ACL cache with TTL
 */

export * from './security-types.js';
export * from './authorizer.js';
