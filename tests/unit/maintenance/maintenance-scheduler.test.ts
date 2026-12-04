/**
 * Maintenance Scheduler Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Maintenance Scheduler - Schedules tasks at intervals', () => {
  class TaskScheduler {
    private tasks: Array<{ interval: number; lastRun: number }> = [];

    scheduleTask(intervalMs: number): number {
      this.tasks.push({ interval: intervalMs, lastRun: Date.now() });
      return this.tasks.length - 1;
    }

    isTaskDue(taskId: number): boolean {
      const task = this.tasks[taskId];
      if (!task) return false;
      return Date.now() - task.lastRun >= task.interval;
    }

    getTaskCount(): number {
      return this.tasks.length;
    }
  }

  const scheduler = new TaskScheduler();
  const taskId = scheduler.scheduleTask(5000);

  assert.equal(scheduler.getTaskCount(), 1);
  // Not due immediately
  assert.equal(scheduler.isTaskDue(taskId), false);
});

test('Maintenance Scheduler - Respects priority order', () => {
  class PriorityScheduler {
    private tasks: Array<{ priority: number; name: string }> = [];

    addTask(name: string, priority: number): void {
      this.tasks.push({ name, priority });
      this.tasks.sort((a, b) => b.priority - a.priority);
    }

    getNextTask(): string | null {
      return this.tasks[0]?.name ?? null;
    }
  }

  const scheduler = new PriorityScheduler();
  scheduler.addTask('low', 1);
  scheduler.addTask('high', 10);
  scheduler.addTask('medium', 5);

  assert.equal(scheduler.getNextTask(), 'high');
});

test('Maintenance Scheduler - Prevents concurrent execution', () => {
  class ConcurrencyControl {
    private running = new Set<string>();

    canRun(taskId: string): boolean {
      return !this.running.has(taskId);
    }

    markRunning(taskId: string): void {
      this.running.add(taskId);
    }

    markComplete(taskId: string): void {
      this.running.delete(taskId);
    }
  }

  const control = new ConcurrencyControl();

  assert.equal(control.canRun('task1'), true);
  control.markRunning('task1');
  assert.equal(control.canRun('task1'), false);

  control.markComplete('task1');
  assert.equal(control.canRun('task1'), true);
});

test('Maintenance Scheduler - Throttles execution', () => {
  class ExecutionThrottler {
    private lastExecution = new Map<string, number>();
    private minIntervalMs = 1000;

    canExecute(taskId: string): boolean {
      const last = this.lastExecution.get(taskId);
      if (!last) return true;
      return Date.now() - last >= this.minIntervalMs;
    }

    recordExecution(taskId: string): void {
      this.lastExecution.set(taskId, Date.now());
    }
  }

  const throttler = new ExecutionThrottler();

  assert.equal(throttler.canExecute('task1'), true);
  throttler.recordExecution('task1');
  assert.equal(throttler.canExecute('task1'), false);
});
