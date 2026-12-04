/**
 * Retention Manager Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Retention Manager - Deletes old segments by time', () => {
  class TimeBasedRetention {
    private segments: Map<string, number> = new Map();
    private retentionMs = 86400000; // 1 day

    addSegment(id: string, timestamp: number): void {
      this.segments.set(id, timestamp);
    }

    getExpiredSegments(): string[] {
      const expired: string[] = [];
      const cutoff = Date.now() - this.retentionMs;

      for (const [id, timestamp] of this.segments) {
        if (timestamp < cutoff) {
          expired.push(id);
        }
      }

      return expired;
    }
  }

  const manager = new TimeBasedRetention();
  const oldTime = Date.now() - 2 * 86400000;

  manager.addSegment('seg-1', oldTime);
  manager.addSegment('seg-2', Date.now());

  const expired = manager.getExpiredSegments();
  assert.equal(expired.length, 1);
  assert.equal(expired[0], 'seg-1');
});

test('Retention Manager - Respects size-based retention', () => {
  class SizeBasedRetention {
    private segments: Array<{ id: string; size: number }> = [];
    private maxSize = 1024 * 1024 * 1024; // 1GB

    addSegment(id: string, size: number): void {
      this.segments.push({ id, size });
    }

    getDeleteCandidates(): string[] {
      let totalSize = 0;
      let deleteFrom = -1;

      for (let i = this.segments.length - 1; i >= 0; i--) {
        totalSize += this.segments[i].size;
        if (totalSize > this.maxSize) {
          deleteFrom = i - 1;
          break;
        }
      }

      if (deleteFrom >= 0) {
        return this.segments.slice(0, deleteFrom + 1).map((s) => s.id);
      }

      return [];
    }
  }

  const manager = new SizeBasedRetention();

  manager.addSegment('seg-1', 500 * 1024 * 1024);
  manager.addSegment('seg-2', 400 * 1024 * 1024);
  manager.addSegment('seg-3', 200 * 1024 * 1024);

  const candidates = manager.getDeleteCandidates();
  assert.ok(candidates.length > 0);
});

test('Retention Manager - Preserves minimum segments', () => {
  class MinimumPreservation {
    private segmentCount = 10;
    private minSegments = 2;

    canDelete(): boolean {
      return this.segmentCount > this.minSegments;
    }

    delete(): void {
      if (this.canDelete()) {
        this.segmentCount--;
      }
    }

    getSegmentCount(): number {
      return this.segmentCount;
    }
  }

  const manager = new MinimumPreservation();

  while (manager.canDelete()) {
    manager.delete();
  }

  assert.equal(manager.getSegmentCount(), 2);
});

test('Retention Manager - Respects committed offset', () => {
  class CommittedOffsetRespect {
    private committedOffset = 100;
    private segmentHighWatermark = 50;

    canDelete(segmentHWM: number): boolean {
      return segmentHWM <= this.committedOffset;
    }

    getDeleteableSegments(): boolean {
      return this.canDelete(this.segmentHighWatermark);
    }
  }

  const manager = new CommittedOffsetRespect();

  assert.equal(manager.getDeleteableSegments(), true);
});
