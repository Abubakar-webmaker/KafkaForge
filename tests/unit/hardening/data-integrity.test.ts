import { describe, it, expect } from '@jest/globals';
import { DataIntegrityValidator } from '../../../src/hardening/data-integrity';

describe('DataIntegrityValidator', () => {
  describe('Offset Consistency Validation', () => {
    it('should validate correct offset consistency', () => {
      const result = DataIntegrityValidator.validateOffsetConsistency(0, 100, 100, 100);
      expect(result.passed).toBe(true);
    });

    it('should reject negative start offset', () => {
      const result = DataIntegrityValidator.validateOffsetConsistency(-1, 100, 100, 100);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('negative');
    });

    it('should reject next offset less than start offset', () => {
      const result = DataIntegrityValidator.validateOffsetConsistency(100, 50, 100, 100);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Next offset');
    });

    it('should reject hwm greater than leo', () => {
      const result = DataIntegrityValidator.validateOffsetConsistency(0, 100, 150, 100);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('High watermark');
    });

    it('should reject leo less than next offset', () => {
      const result = DataIntegrityValidator.validateOffsetConsistency(0, 100, 50, 50);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Log end offset');
    });

    it('should include details in result', () => {
      const result = DataIntegrityValidator.validateOffsetConsistency(0, 100, 100, 100);
      expect(result.details).toBeDefined();
      expect(result.details.startOffset).toBe(0);
      expect(result.details.highWatermark).toBe(100);
    });
  });

  describe('Replication Consistency Validation', () => {
    it('should validate correct replication consistency', () => {
      const result = DataIntegrityValidator.validateReplicationConsistency(1, [1, 2, 3], [1, 2, 3]);
      expect(result.passed).toBe(true);
    });

    it('should reject leader not in replica list', () => {
      const result = DataIntegrityValidator.validateReplicationConsistency(5, [1, 2, 3], [1, 2, 3]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Leader must be in replica list');
    });

    it('should reject empty ISR', () => {
      const result = DataIntegrityValidator.validateReplicationConsistency(1, [1, 2, 3], []);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('ISR cannot be empty');
    });

    it('should reject ISR exceeding replica count', () => {
      const result = DataIntegrityValidator.validateReplicationConsistency(1, [1, 2], [1, 2, 3]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('ISR size');
    });

    it('should reject leader not in ISR', () => {
      const result = DataIntegrityValidator.validateReplicationConsistency(1, [1, 2, 3], [2, 3]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Leader must be in ISR');
    });

    it('should reject ISR with replicas not in replica list', () => {
      const result = DataIntegrityValidator.validateReplicationConsistency(1, [1, 2, 3], [1, 2, 5]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('not in replica list');
    });
  });

  describe('Partition Metadata Validation', () => {
    it('should validate correct partition metadata', () => {
      const result = DataIntegrityValidator.validatePartitionMetadata('orders', 0, 1, [1, 2, 3]);
      expect(result.passed).toBe(true);
    });

    it('should reject empty topic name', () => {
      const result = DataIntegrityValidator.validatePartitionMetadata('', 0, 1, [1, 2, 3]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Topic');
    });

    it('should reject negative partition', () => {
      const result = DataIntegrityValidator.validatePartitionMetadata('orders', -1, 1, [1, 2, 3]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Partition');
    });

    it('should reject negative leader ID', () => {
      const result = DataIntegrityValidator.validatePartitionMetadata('orders', 0, -1, [1, 2, 3]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Leader');
    });

    it('should reject empty replica list', () => {
      const result = DataIntegrityValidator.validatePartitionMetadata('orders', 0, 1, []);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Replica list');
    });

    it('should reject duplicate replicas', () => {
      const result = DataIntegrityValidator.validatePartitionMetadata('orders', 0, 1, [1, 2, 2]);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Duplicate');
    });
  });

  describe('Segment Integrity Validation', () => {
    it('should validate correct segment integrity', () => {
      const result = DataIntegrityValidator.validateSegmentIntegrity(0, 1024, 100);
      expect(result.passed).toBe(true);
    });

    it('should reject negative segment offset', () => {
      const result = DataIntegrityValidator.validateSegmentIntegrity(-1, 1024, 100);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('negative');
    });

    it('should reject zero segment size', () => {
      const result = DataIntegrityValidator.validateSegmentIntegrity(0, 0, 100);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('positive');
    });

    it('should reject negative segment size', () => {
      const result = DataIntegrityValidator.validateSegmentIntegrity(0, -1024, 100);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('positive');
    });

    it('should reject max offset less than segment offset', () => {
      const result = DataIntegrityValidator.validateSegmentIntegrity(100, 1024, 50);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('Max offset');
    });
  });

  describe('Index Integrity Validation', () => {
    it('should validate correct index integrity', () => {
      const result = DataIntegrityValidator.validateIndexIntegrity(10, 100, 0);
      expect(result.passed).toBe(true);
    });

    it('should reject negative index entry count', () => {
      const result = DataIntegrityValidator.validateIndexIntegrity(-1, 100, 0);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('negative');
    });

    it('should reject index entries exceeding segment entries', () => {
      const result = DataIntegrityValidator.validateIndexIntegrity(150, 100, 0);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('exceed');
    });

    it('should allow index entries equal to segment entries', () => {
      const result = DataIntegrityValidator.validateIndexIntegrity(101, 100, 0);
      expect(result.passed).toBe(true);
    });
  });

  describe('Recovery Safety Validation', () => {
    it('should validate safe recovery state', () => {
      const result = DataIntegrityValidator.validateRecoverySafety(1, [1, 2, 3], []);
      expect(result.passed).toBe(true);
    });

    it('should reject with no leader elected', () => {
      const result = DataIntegrityValidator.validateRecoverySafety(-1, [1, 2, 3], []);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('No leader');
    });

    it('should reject with empty ISR', () => {
      const result = DataIntegrityValidator.validateRecoverySafety(1, [], []);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('ISR is empty');
    });

    it('should reject too many offline replicas', () => {
      const result = DataIntegrityValidator.validateRecoverySafety(1, [1, 2], [3, 4], 1);
      expect(result.passed).toBe(false);
      expect(result.error).toContain('offline');
    });

    it('should allow acceptable offline replicas', () => {
      const result = DataIntegrityValidator.validateRecoverySafety(1, [1, 2, 3], [4], 2);
      expect(result.passed).toBe(true);
    });
  });

  describe('Comprehensive Checks', () => {
    it('should run comprehensive integrity checks', () => {
      const result = DataIntegrityValidator.runComprehensiveChecks(
        { start: 0, next: 100, hwm: 100, leo: 100 },
        { leaderId: 1, replicas: [1, 2, 3], isr: [1, 2, 3] },
        { topic: 'orders', partition: 0, leaderId: 1, replicas: [1, 2, 3] },
        { offset: 0, size: 1024, maxOffset: 100 }
      );

      expect(result.valid).toBe(true);
      expect(result.checks.offsetConsistency.passed).toBe(true);
      expect(result.checks.replicationConsistency.passed).toBe(true);
      expect(result.checks.partitionMetadata.passed).toBe(true);
      expect(result.checks.segmentIntegrity.passed).toBe(true);
    });

    it('should detect failures in comprehensive checks', () => {
      const result = DataIntegrityValidator.runComprehensiveChecks(
        { start: 0, next: 100, hwm: 150, leo: 100 }, // hwm > leo = invalid
        { leaderId: 1, replicas: [1, 2, 3], isr: [1, 2, 3] },
        { topic: 'orders', partition: 0, leaderId: 1, replicas: [1, 2, 3] }
      );

      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('should include segment check when provided', () => {
      const result = DataIntegrityValidator.runComprehensiveChecks(
        { start: 0, next: 100, hwm: 100, leo: 100 },
        { leaderId: 1, replicas: [1, 2, 3], isr: [1, 2, 3] },
        { topic: 'orders', partition: 0, leaderId: 1, replicas: [1, 2, 3] },
        { offset: 0, size: 1024, maxOffset: 100 }
      );

      expect(result.checks.segmentIntegrity).toBeDefined();
    });

    it('should not require segment check', () => {
      const result = DataIntegrityValidator.runComprehensiveChecks(
        { start: 0, next: 100, hwm: 100, leo: 100 },
        { leaderId: 1, replicas: [1, 2, 3], isr: [1, 2, 3] },
        { topic: 'orders', partition: 0, leaderId: 1, replicas: [1, 2, 3] }
      );

      expect(result.valid).toBe(true);
      expect(result.checks.segmentIntegrity).toBeUndefined();
    });
  });
});
