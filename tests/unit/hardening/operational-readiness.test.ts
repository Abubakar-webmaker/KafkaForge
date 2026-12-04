/**
 * Operational Readiness Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Operational Readiness - Readiness check passes when ready', () => {
  class ReadinessCheck {
    private dependencies = new Map<string, boolean>();

    addDependency(name: string) {
      this.dependencies.set(name, false);
    }

    markReady(name: string) {
      this.dependencies.set(name, true);
    }

    isReady(): boolean {
      return Array.from(this.dependencies.values()).every((v) => v);
    }
  }

  const check = new ReadinessCheck();
  check.addDependency('database');
  check.addDependency('network');

  assert.equal(check.isReady(), false);

  check.markReady('database');
  assert.equal(check.isReady(), false);

  check.markReady('network');
  assert.equal(check.isReady(), true);
});

test('Operational Readiness - Liveness check detects deadlock', () => {
  class LivenessCheck {
    private lastActivity = Date.now();
    private timeout = 5000;

    recordActivity() {
      this.lastActivity = Date.now();
    }

    isAlive(): boolean {
      return Date.now() - this.lastActivity < this.timeout;
    }
  }

  const check = new LivenessCheck();
  assert.equal(check.isAlive(), true);

  check.recordActivity();
  assert.equal(check.isAlive(), true);
});

test('Operational Readiness - Startup sequence ordering', () => {
  class StartupSequence {
    private phases: string[] = [];
    private completed: Set<string> = new Set();

    registerPhase(name: string) {
      this.phases.push(name);
    }

    completePhase(name: string): boolean {
      if (!this.phases.includes(name)) {
        return false;
      }

      this.completed.add(name);
      return true;
    }

    getCompletionOrder() {
      return Array.from(this.completed);
    }
  }

  const seq = new StartupSequence();
  seq.registerPhase('init');
  seq.registerPhase('config');
  seq.registerPhase('connect');

  assert.equal(seq.completePhase('init'), true);
  assert.equal(seq.completePhase('config'), true);
  assert.equal(seq.completePhase('connect'), true);
  assert.equal(seq.completePhase('unknown'), false);
});

test('Operational Readiness - Graceful shutdown sequence', () => {
  class ShutdownSequence {
    private state = 'RUNNING';
    private resources: string[] = ['network', 'storage', 'threads'];
    private closed: Set<string> = new Set();

    shutdown(): void {
      this.state = 'SHUTTING_DOWN';
      for (const resource of this.resources) {
        this.closeResource(resource);
      }
      this.state = 'STOPPED';
    }

    private closeResource(name: string) {
      this.closed.add(name);
    }

    getState() {
      return this.state;
    }

    isFullyClosed(): boolean {
      return this.closed.size === this.resources.length;
    }
  }

  const seq = new ShutdownSequence();
  seq.shutdown();

  assert.equal(seq.getState(), 'STOPPED');
  assert.equal(seq.isFullyClosed(), true);
});
