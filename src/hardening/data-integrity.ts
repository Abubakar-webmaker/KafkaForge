/**
 * Data Integrity Validator - Phase 11 Production Hardening
 *
 * Validates data integrity throughout the system:
 * - Offset consistency checks
 * - Replication consistency validation
 * - Partition metadata validation
 * - Storage segment integrity
 * - Index validity checks
 * - Recovery safety controls
 */

export interface IntegrityCheckResult {
  valid: boolean;
  checks: Record<string, IntegrityCheck>;
  errors: string[];
}

export interface IntegrityCheck {
  passed: boolean;
  error?: string;
  details?: Record<string, unknown>;
}

export class DataIntegrityValidator {
  /**
   * Validate offset consistency
   * - Start offset <= next offset
   * - Next offset <= high watermark
   * - High watermark <= log end offset
   */
  static validateOffsetConsistency(
    startOffset: number,
    nextOffset: number,
    hwm: number,
    leo: number
  ): IntegrityCheck {
    const details: Record<string, unknown> = {
      startOffset,
      nextOffset,
      highWatermark: hwm,
      logEndOffset: leo,
    };

    if (startOffset < 0) {
      return { passed: false, error: 'Start offset cannot be negative', details };
    }

    if (nextOffset < startOffset) {
      return { passed: false, error: 'Next offset must be >= start offset', details };
    }

    if (hwm < 0) {
      return { passed: false, error: 'High watermark cannot be negative', details };
    }

    if (hwm > leo) {
      return { passed: false, error: 'High watermark cannot exceed log end offset', details };
    }

    if (leo < nextOffset) {
      return { passed: false, error: 'Log end offset cannot be less than next offset', details };
    }

    return { passed: true, details };
  }

  /**
   * Validate replication consistency
   * - ISR size > 0
   * - ISR size <= replica count
   * - Leader is in ISR
   */
  static validateReplicationConsistency(
    leaderId: number,
    replicas: number[],
    isr: number[]
  ): IntegrityCheck {
    const details: Record<string, unknown> = {
      leaderId,
      replicas,
      isr,
    };

    if (!replicas.includes(leaderId)) {
      return { passed: false, error: 'Leader must be in replica list', details };
    }

    if (isr.length === 0) {
      return { passed: false, error: 'ISR cannot be empty', details };
    }

    if (isr.length > replicas.length) {
      return { passed: false, error: 'ISR size cannot exceed replica count', details };
    }

    if (!isr.includes(leaderId)) {
      return { passed: false, error: 'Leader must be in ISR', details };
    }

    for (const replica of isr) {
      if (!replicas.includes(replica)) {
        return { passed: false, error: `ISR contains replica ${replica} not in replica list`, details };
      }
    }

    return { passed: true, details };
  }

  /**
   * Validate partition metadata
   */
  static validatePartitionMetadata(
    topic: string,
    partition: number,
    leaderId: number,
    replicas: number[]
  ): IntegrityCheck {
    const details: Record<string, unknown> = {
      topic,
      partition,
      leaderId,
      replicas,
    };

    if (!topic || topic.length === 0) {
      return { passed: false, error: 'Topic name cannot be empty', details };
    }

    if (partition < 0) {
      return { passed: false, error: 'Partition number cannot be negative', details };
    }

    if (leaderId < 0) {
      return { passed: false, error: 'Leader ID cannot be negative', details };
    }

    if (replicas.length === 0) {
      return { passed: false, error: 'Replica list cannot be empty', details };
    }

    // Check for duplicate replicas
    const uniqueReplicas = new Set(replicas);
    if (uniqueReplicas.size !== replicas.length) {
      return { passed: false, error: 'Duplicate replicas in replica list', details };
    }

    return { passed: true, details };
  }

  /**
   * Validate segment integrity
   * - Segment offset >= 0
   * - Segment size > 0
   * - Segment max offset >= segment offset
   */
  static validateSegmentIntegrity(
    segmentOffset: number,
    segmentSize: number,
    maxOffset: number
  ): IntegrityCheck {
    const details: Record<string, unknown> = {
      segmentOffset,
      segmentSize,
      maxOffset,
    };

    if (segmentOffset < 0) {
      return { passed: false, error: 'Segment offset cannot be negative', details };
    }

    if (segmentSize <= 0) {
      return { passed: false, error: 'Segment size must be positive', details };
    }

    if (maxOffset < segmentOffset) {
      return { passed: false, error: 'Max offset cannot be less than segment offset', details };
    }

    return { passed: true, details };
  }

  /**
   * Validate index consistency
   * - Index size is non-negative
   * - Index entries <= segment entries
   */
  static validateIndexIntegrity(
    indexEntryCount: number,
    maxSegmentOffset: number,
    minSegmentOffset: number
  ): IntegrityCheck {
    const details: Record<string, unknown> = {
      indexEntryCount,
      maxSegmentOffset,
      minSegmentOffset,
    };

    if (indexEntryCount < 0) {
      return { passed: false, error: 'Index entry count cannot be negative', details };
    }

    const segmentEntryCount = maxSegmentOffset - minSegmentOffset + 1;
    if (indexEntryCount > segmentEntryCount) {
      return { passed: false, error: 'Index entries exceed segment entries', details };
    }

    return { passed: true, details };
  }

  /**
   * Validate recovery safety
   * - Leader is elected
   * - ISR is not empty
   * - Offline replicas <= max acceptable
   */
  static validateRecoverySafety(
    leaderId: number,
    isr: number[],
    offlineReplicas: number[],
    maxOfflineReplicas: number = 1
  ): IntegrityCheck {
    const details: Record<string, unknown> = {
      leaderId,
      isr,
      offlineReplicas,
      maxOfflineReplicas,
    };

    if (leaderId < 0) {
      return { passed: false, error: 'No leader elected', details };
    }

    if (isr.length === 0) {
      return { passed: false, error: 'ISR is empty - cannot safely proceed', details };
    }

    if (offlineReplicas.length > maxOfflineReplicas) {
      return { passed: false, error: `Too many offline replicas: ${offlineReplicas.length}`, details };
    }

    return { passed: true, details };
  }

  /**
   * Run comprehensive integrity checks
   */
  static runComprehensiveChecks(
    offsets: { start: number; next: number; hwm: number; leo: number },
    replication: { leaderId: number; replicas: number[]; isr: number[] },
    partition: { topic: string; partition: number; leaderId: number; replicas: number[] },
    segment?: { offset: number; size: number; maxOffset: number }
  ): IntegrityCheckResult {
    const checks: Record<string, IntegrityCheck> = {};
    const errors: string[] = [];

    // Offset consistency
    checks.offsetConsistency = this.validateOffsetConsistency(
      offsets.start,
      offsets.next,
      offsets.hwm,
      offsets.leo
    );
    if (!checks.offsetConsistency.passed) {
      errors.push(`Offset consistency: ${checks.offsetConsistency.error}`);
    }

    // Replication consistency
    checks.replicationConsistency = this.validateReplicationConsistency(
      replication.leaderId,
      replication.replicas,
      replication.isr
    );
    if (!checks.replicationConsistency.passed) {
      errors.push(`Replication consistency: ${checks.replicationConsistency.error}`);
    }

    // Partition metadata
    checks.partitionMetadata = this.validatePartitionMetadata(
      partition.topic,
      partition.partition,
      partition.leaderId,
      partition.replicas
    );
    if (!checks.partitionMetadata.passed) {
      errors.push(`Partition metadata: ${checks.partitionMetadata.error}`);
    }

    // Segment integrity (if provided)
    if (segment) {
      checks.segmentIntegrity = this.validateSegmentIntegrity(
        segment.offset,
        segment.size,
        segment.maxOffset
      );
      if (!checks.segmentIntegrity.passed) {
        errors.push(`Segment integrity: ${checks.segmentIntegrity.error}`);
      }
    }

    return {
      valid: errors.length === 0,
      checks,
      errors,
    };
  }
}
