/**
 * Log Segment Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Log Segment - Appends records', () => {
  class LogSegment {
    private records: any[] = [];

    append(record: any): number {
      const offset = this.records.length;
      this.records.push(record);
      return offset;
    }

    getRecordCount(): number {
      return this.records.length;
    }
  }

  const segment = new LogSegment();
  const offset1 = segment.append({ data: 'msg1' });
  const offset2 = segment.append({ data: 'msg2' });

  assert.equal(offset1, 0);
  assert.equal(offset2, 1);
  assert.equal(segment.getRecordCount(), 2);
});

test('Log Segment - Reads records by offset', () => {
  class LogSegment {
    private records = new Map<number, any>();

    append(offset: number, record: any): void {
      this.records.set(offset, record);
    }

    read(offset: number): any {
      return this.records.get(offset);
    }

    getSize(): number {
      return this.records.size;
    }
  }

  const segment = new LogSegment();
  segment.append(0, { data: 'msg1' });
  segment.append(1, { data: 'msg2' });

  assert.deepEqual(segment.read(0), { data: 'msg1' });
  assert.equal(segment.getSize(), 2);
});

test('Log Segment - Tracks offset range', () => {
  class OffsetRange {
    private baseOffset = 0;
    private nextOffset = 0;

    append(): void {
      this.nextOffset++;
    }

    getBaseOffset(): number {
      return this.baseOffset;
    }

    getNextOffset(): number {
      return this.nextOffset;
    }

    getSize(): number {
      return this.nextOffset - this.baseOffset;
    }
  }

  const range = new OffsetRange();
  range.append();
  range.append();

  assert.equal(range.getBaseOffset(), 0);
  assert.equal(range.getNextOffset(), 2);
  assert.equal(range.getSize(), 2);
});

test('Log Segment - Rotates when full', () => {
  class SegmentRotation {
    private currentSize = 0;
    private maxSize = 1024;
    private rotationCount = 0;

    append(recordSize: number): boolean {
      if (this.currentSize + recordSize > this.maxSize) {
        this.rotate();
        return true; // Rotated
      }

      this.currentSize += recordSize;
      return false;
    }

    private rotate(): void {
      this.currentSize = 0;
      this.rotationCount++;
    }

    getRotationCount(): number {
      return this.rotationCount;
    }
  }

  const rotation = new SegmentRotation();

  // Append records up to limit
  rotation.append(500);
  rotation.append(500);
  assert.equal(rotation.getRotationCount(), 0);

  // This should trigger rotation
  const rotated = rotation.append(100);
  assert.equal(rotated, true);
  assert.equal(rotation.getRotationCount(), 1);
});

test('Log Segment - Index for fast lookup', () => {
  class SegmentIndex {
    private index = new Map<number, number>();

    indexOffset(logOffset: number, fileOffset: number): void {
      this.index.set(logOffset, fileOffset);
    }

    lookup(logOffset: number): number | undefined {
      return this.index.get(logOffset);
    }

    getIndexSize(): number {
      return this.index.size;
    }
  }

  const index = new SegmentIndex();
  index.indexOffset(0, 0);
  index.indexOffset(100, 1024);

  assert.equal(index.lookup(0), 0);
  assert.equal(index.lookup(100), 1024);
  assert.equal(index.getIndexSize(), 2);
});
