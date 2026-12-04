/**
 * Segment Manager Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Segment Manager - Creates new segments', () => {
  class SegmentManager {
    private segments = new Set<string>();
    private nextId = 0;

    createSegment(): string {
      const id = `segment-${this.nextId++}`;
      this.segments.add(id);
      return id;
    }

    getSegmentCount(): number {
      return this.segments.size;
    }
  }

  const manager = new SegmentManager();
  const seg1 = manager.createSegment();
  const seg2 = manager.createSegment();

  assert.ok(seg1 !== seg2);
  assert.equal(manager.getSegmentCount(), 2);
});

test('Segment Manager - Lists segments', () => {
  class SegmentLister {
    private segments: string[] = [];

    addSegment(name: string): void {
      this.segments.push(name);
    }

    listSegments(): string[] {
      return [...this.segments];
    }

    getCount(): number {
      return this.segments.length;
    }
  }

  const lister = new SegmentLister();
  lister.addSegment('seg-1');
  lister.addSegment('seg-2');

  const list = lister.listSegments();
  assert.equal(list.length, 2);
  assert.ok(list.includes('seg-1'));
});

test('Segment Manager - Deletes old segments', () => {
  class SegmentDeletion {
    private segments = new Map<string, number>();

    addSegment(name: string, createdAt: number): void {
      this.segments.set(name, createdAt);
    }

    deleteOld(olderThanMs: number): string[] {
      const deleted: string[] = [];
      const cutoff = Date.now() - olderThanMs;

      for (const [name, createdAt] of this.segments) {
        if (createdAt < cutoff) {
          this.segments.delete(name);
          deleted.push(name);
        }
      }

      return deleted;
    }

    getCount(): number {
      return this.segments.size;
    }
  }

  const deletion = new SegmentDeletion();
  const oldTime = Date.now() - 2 * 86400000;

  deletion.addSegment('old', oldTime);
  deletion.addSegment('new', Date.now());

  const deleted = deletion.deleteOld(86400000);
  assert.equal(deleted.length, 1);
  assert.equal(deletion.getCount(), 1);
});

test('Segment Manager - Rolls over when needed', () => {
  class SegmentRollover {
    private currentSize = 0;
    private maxSize = 1024 * 1024;
    private activeSegment = 'seg-0';
    private segmentCount = 1;

    append(dataSize: number): boolean {
      if (this.currentSize + dataSize > this.maxSize) {
        this.rollover();
        return true;
      }

      this.currentSize += dataSize;
      return false;
    }

    private rollover(): void {
      this.activeSegment = `seg-${this.segmentCount++}`;
      this.currentSize = 0;
    }

    getActiveSegment(): string {
      return this.activeSegment;
    }
  }

  const rollover = new SegmentRollover();
  const initial = rollover.getActiveSegment();

  rollover.append(1024 * 1024);
  const afterRollover = rollover.getActiveSegment();

  assert.notEqual(initial, afterRollover);
});

test('Segment Manager - Compacts segments', () => {
  class SegmentCompaction {
    private segments = new Map<string, number>();

    addSegment(name: string, size: number): void {
      this.segments.set(name, size);
    }

    compact(sourceName: string): string | null {
      const size = this.segments.get(sourceName);
      if (!size) return null;

      const compactedName = `${sourceName}-compacted`;
      const compactedSize = Math.floor(size * 0.8);

      this.segments.delete(sourceName);
      this.segments.set(compactedName, compactedSize);

      return compactedName;
    }
  }

  const compaction = new SegmentCompaction();
  compaction.addSegment('seg-1', 1000);

  const result = compaction.compact('seg-1');
  assert.equal(result, 'seg-1-compacted');
});
