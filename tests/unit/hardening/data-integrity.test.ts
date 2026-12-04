/**
 * Data Integrity Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Data Integrity - Checksums detect corruption', () => {
  class ChecksumValidator {
    calculateChecksum(data: string): number {
      let hash = 0;
      for (let i = 0; i < data.length; i++) {
        hash = ((hash << 5) - hash) + data.charCodeAt(i);
        hash = hash & hash; // Convert to 32-bit integer
      }
      return Math.abs(hash);
    }

    verify(data: string, checksum: number): boolean {
      return this.calculateChecksum(data) === checksum;
    }
  }

  const validator = new ChecksumValidator();
  const data = 'test data';
  const checksum = validator.calculateChecksum(data);

  assert.equal(validator.verify(data, checksum), true);
  assert.equal(validator.verify('corrupted', checksum), false);
});

test('Data Integrity - CRC validation', () => {
  class CRCValidator {
    calculateCRC(data: string): string {
      // Simple CRC (not cryptographically secure)
      let crc = 0xFFFF;
      for (let i = 0; i < data.length; i++) {
        crc ^= data.charCodeAt(i);
        for (let j = 0; j < 8; j++) {
          crc = (crc & 1) ? (crc >> 1) ^ 0xA001 : crc >> 1;
        }
      }
      return crc.toString(16);
    }

    verify(data: string, expectedCrc: string): boolean {
      return this.calculateCRC(data) === expectedCrc;
    }
  }

  const validator = new CRCValidator();
  const data = 'message';
  const crc = validator.calculateCRC(data);

  assert.equal(validator.verify(data, crc), true);
  assert.equal(validator.verify('changed', crc), false);
});

test('Data Integrity - Prevents double-write', () => {
  class DoubleWriteDetector {
    private written = new Set<string>();

    canWrite(key: string): boolean {
      if (this.written.has(key)) {
        return false;
      }
      return true;
    }

    markWritten(key: string) {
      this.written.add(key);
    }
  }

  const detector = new DoubleWriteDetector();

  assert.equal(detector.canWrite('key1'), true);
  detector.markWritten('key1');
  assert.equal(detector.canWrite('key1'), false);
});

test('Data Integrity - Log truncation safety', () => {
  class LogTruncationSafety {
    private log: string[] = [];
    private committedOffset = -1;

    append(entry: string) {
      this.log.push(entry);
    }

    commit(offset: number) {
      if (offset >= 0 && offset < this.log.length) {
        this.committedOffset = offset;
      }
    }

    truncate(offset: number) {
      // Can only truncate beyond committed point
      if (offset > this.committedOffset) {
        this.log = this.log.slice(0, offset);
      }
    }

    getLogSize() {
      return this.log.length;
    }
  }

  const safety = new LogTruncationSafety();
  safety.append('a');
  safety.append('b');
  safety.append('c');

  safety.commit(1);
  assert.equal(safety.getLogSize(), 3);

  safety.truncate(2);
  assert.equal(safety.getLogSize(), 2);
});
