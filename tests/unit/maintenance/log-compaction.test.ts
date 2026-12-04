/**
 * Log Compaction Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Log Compaction - Removes duplicate keys keeping latest', () => {
  class LogCompactor {
    compact(entries: Array<{ key: string; value: string }>): Array<{ key: string; value: string }> {
      const map = new Map<string, string>();
      for (const entry of entries) {
        map.set(entry.key, entry.value);
      }
      return Array.from(map.entries()).map(([key, value]) => ({ key, value }));
    }
  }

  const compactor = new LogCompactor();
  const entries = [
    { key: 'a', value: 'v1' },
    { key: 'b', value: 'v1' },
    { key: 'a', value: 'v2' },
  ];

  const result = compactor.compact(entries);
  assert.equal(result.length, 2);
  assert.equal(result.find((e) => e.key === 'a')?.value, 'v2');
});

test('Log Compaction - Preserves tombstones', () => {
  class TombstonePreserver {
    private tombstones = new Set<string>();

    markTombstone(key: string): void {
      this.tombstones.add(key);
    }

    isTombstone(key: string): boolean {
      return this.tombstones.has(key);
    }

    getTombstoneCount(): number {
      return this.tombstones.size;
    }
  }

  const preserver = new TombstonePreserver();
  preserver.markTombstone('deleted-key');

  assert.equal(preserver.isTombstone('deleted-key'), true);
  assert.equal(preserver.isTombstone('active-key'), false);
  assert.equal(preserver.getTombstoneCount(), 1);
});

test('Log Compaction - Tracks segments during compaction', () => {
  class SegmentTracker {
    private compactingSegments = new Set<string>();

    beginCompaction(segmentId: string): void {
      this.compactingSegments.add(segmentId);
    }

    endCompaction(segmentId: string): void {
      this.compactingSegments.delete(segmentId);
    }

    isCompacting(segmentId: string): boolean {
      return this.compactingSegments.has(segmentId);
    }

    getCompactingCount(): number {
      return this.compactingSegments.size;
    }
  }

  const tracker = new SegmentTracker();
  tracker.beginCompaction('seg-1');

  assert.equal(tracker.isCompacting('seg-1'), true);
  assert.equal(tracker.getCompactingCount(), 1);

  tracker.endCompaction('seg-1');
  assert.equal(tracker.isCompacting('seg-1'), false);
});

test('Log Compaction - Compaction ratio calculation', () => {
  class CompactionRatio {
    calculateRatio(beforeSize: number, afterSize: number): number {
      if (beforeSize === 0) return 0;
      return ((beforeSize - afterSize) / beforeSize) * 100;
    }

    isEfficient(ratio: number, threshold: number = 20): boolean {
      return ratio >= threshold;
    }
  }

  const calc = new CompactionRatio();

  const ratio = calc.calculateRatio(1000, 500);
  assert.equal(ratio, 50);
  assert.equal(calc.isEfficient(ratio), true);
  assert.equal(calc.isEfficient(10), false);
});
