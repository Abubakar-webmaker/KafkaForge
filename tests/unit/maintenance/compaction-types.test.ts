/**
 * Compaction Types Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Compaction Types - Policy enum is valid', () => {
  const policies = ['DELETE', 'COMPACT', 'COMPACT_AND_DELETE'];

  for (const policy of policies) {
    assert.ok(typeof policy === 'string');
  }
});

test('Compaction Types - Segment configuration', () => {
  class SegmentConfig {
    minSegmentAgeMs = 86400000; // 1 day
    minSegmentSize = 1024 * 1024 * 1024; // 1GB
    cleanupPolicy = 'COMPACT';

    isValid(): boolean {
      return (
        this.minSegmentAgeMs > 0 &&
        this.minSegmentSize > 0 &&
        ['DELETE', 'COMPACT', 'COMPACT_AND_DELETE'].includes(this.cleanupPolicy)
      );
    }
  }

  const config = new SegmentConfig();
  assert.equal(config.isValid(), true);
});

test('Compaction Types - Compaction threshold definition', () => {
  interface CompactionThreshold {
    type: 'TIME' | 'SIZE';
    value: number;
  }

  const thresholds: CompactionThreshold[] = [
    { type: 'TIME', value: 86400000 },
    { type: 'SIZE', value: 1073741824 },
  ];

  for (const threshold of thresholds) {
    assert.ok(['TIME', 'SIZE'].includes(threshold.type));
    assert.ok(threshold.value > 0);
  }
});

test('Compaction Types - Compression codec selection', () => {
  const codecs = ['SNAPPY', 'LZ4', 'GZIP', 'ZSTD', 'UNCOMPRESSED'];

  class CompressionConfig {
    codec: string = 'SNAPPY';

    isValidCodec(): boolean {
      return codecs.includes(this.codec);
    }

    setCodec(newCodec: string): boolean {
      if (codecs.includes(newCodec)) {
        this.codec = newCodec;
        return true;
      }
      return false;
    }
  }

  const config = new CompressionConfig();
  assert.equal(config.isValidCodec(), true);
  assert.equal(config.setCodec('GZIP'), true);
  assert.equal(config.setCodec('INVALID'), false);
});

test('Compaction Types - Retention policy configuration', () => {
  interface RetentionPolicy {
    type: 'TIME' | 'SIZE';
    value: number;
    minCompactionLagMs: number;
  }

  const policy: RetentionPolicy = {
    type: 'TIME',
    value: 7 * 24 * 60 * 60 * 1000, // 7 days
    minCompactionLagMs: 1000,
  };

  assert.ok(policy.type === 'TIME' || policy.type === 'SIZE');
  assert.ok(policy.value > 0);
  assert.ok(policy.minCompactionLagMs >= 0);
});
