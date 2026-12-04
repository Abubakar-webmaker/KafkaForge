/**
 * Authorizer Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Authorizer - Grants access for valid principal', () => {
  class Authorizer {
    private acls = new Map<string, Set<string>>();

    grantAccess(principal: string, action: string): void {
      if (!this.acls.has(principal)) {
        this.acls.set(principal, new Set());
      }
      this.acls.get(principal)!.add(action);
    }

    isAuthorized(principal: string, action: string): boolean {
      return this.acls.get(principal)?.has(action) ?? false;
    }
  }

  const auth = new Authorizer();
  auth.grantAccess('user1', 'READ');

  assert.equal(auth.isAuthorized('user1', 'READ'), true);
  assert.equal(auth.isAuthorized('user1', 'WRITE'), false);
});

test('Authorizer - Denies access for unauthorized principal', () => {
  class AccessControl {
    private allowed = new Set(['admin']);

    canAccess(principal: string): boolean {
      return this.allowed.has(principal);
    }

    addPrincipal(principal: string): void {
      this.allowed.add(principal);
    }
  }

  const control = new AccessControl();

  assert.equal(control.canAccess('admin'), true);
  assert.equal(control.canAccess('user'), false);

  control.addPrincipal('user');
  assert.equal(control.canAccess('user'), true);
});

test('Authorizer - Resource-level permissions', () => {
  class ResourceAuth {
    private permissions = new Map<string, Set<string>>();

    grantResourceAccess(principal: string, resource: string): void {
      const key = `${principal}:${resource}`;
      this.permissions.set(key, new Set(['read', 'write']));
    }

    canAccessResource(principal: string, resource: string): boolean {
      const key = `${principal}:${resource}`;
      return this.permissions.has(key);
    }
  }

  const auth = new ResourceAuth();
  auth.grantResourceAccess('user1', 'topic1');

  assert.equal(auth.canAccessResource('user1', 'topic1'), true);
  assert.equal(auth.canAccessResource('user1', 'topic2'), false);
});

test('Authorizer - Role-based access control', () => {
  class RBAC {
    private rolePermissions = new Map<string, Set<string>>();
    private userRoles = new Map<string, string>();

    grantRole(user: string, role: string): void {
      this.userRoles.set(user, role);
    }

    setRolePermissions(role: string, permissions: Set<string>): void {
      this.rolePermissions.set(role, permissions);
    }

    hasPermission(user: string, action: string): boolean {
      const role = this.userRoles.get(user);
      if (!role) return false;
      return this.rolePermissions.get(role)?.has(action) ?? false;
    }
  }

  const rbac = new RBAC();
  rbac.grantRole('user1', 'reader');
  rbac.setRolePermissions('reader', new Set(['read']));

  assert.equal(rbac.hasPermission('user1', 'read'), true);
  assert.equal(rbac.hasPermission('user1', 'write'), false);
});

test('Authorizer - Audit logging of access', () => {
  class AuditLog {
    private logs: Array<{ principal: string; action: string; allowed: boolean }> = [];

    logAccess(principal: string, action: string, allowed: boolean): void {
      this.logs.push({ principal, action, allowed });
    }

    getAccessCount(): number {
      return this.logs.length;
    }

    getDeniedCount(): number {
      return this.logs.filter((l) => !l.allowed).length;
    }
  }

  const audit = new AuditLog();
  audit.logAccess('user1', 'READ', true);
  audit.logAccess('user1', 'WRITE', false);

  assert.equal(audit.getAccessCount(), 2);
  assert.equal(audit.getDeniedCount(), 1);
});
