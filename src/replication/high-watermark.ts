/**
 * High Watermark Management
 *
 * Tracks committed offsets and replicated data boundaries.
 *
 * Key Concepts:
 * - HW (High Watermark): Minimum replicated offset across all in-sync replicas
 * - LEO (Log End Offset): Latest offset on leader
 * - Committed Offset: Offset consumers can safely read up to (usually equals HW)
 *
 * Safety Rules:
 * - HW can only advance (monotonically increasing)
 * - HW <= LEO (always)
 * - Consumers read up to committed offset only
 * - HW calculated as minimum ISR member's offset
 */

import { OffsetValidationError } from './replication-errors.js';
import type { HighWatermarkState, Replica, ISRMetadata } from './types.js';

/**
 * High Watermark Manager
 *
 * Manages high watermark calculation and advancement.
 */
export class HighWatermarkManager {
  private hw: number = 0; // High watermark (committed)
  private leo: number = 0; // Log end offset (leader)
  private committedOffset: number = 0;
  private hwAdvancedAt: number = Date.now();
  private hwAdvanceHistory: Array<{ offset: number; timestamp: number }> = [];

  /**
   * Initialize with starting offset
   */
  initialize(startOffset: number = 0): void {
    this.hw = startOffset;
    this.leo = startOffset;
    this.committedOffset = startOffset;
    this.hwAdvancedAt = Date.now();
  }

  /**
   * Update leader log end offset
   *
   * LEO is the latest offset the leader has appended.
   * LEO can jump ahead but HW follows ISR replicas.
   */
  updateLEO(offset: number): void {
    if (offset < this.leo) {
      throw new OffsetValidationError(offset, this.leo, Number.MAX_SAFE_INTEGER, {
        reason: 'LEO cannot decrease',
      });
    }

    this.leo = offset;
  }

  /**
   * Calculate and potentially advance high watermark
   *
   * HW is the minimum offset across all in-sync replicas.
   * This ensures all data at HW is replicated to all ISR members.
   *
   * @param replicas - All replicas with current state
   * @param isr - Current ISR metadata
   * @returns true if HW advanced, false otherwise
   */
  advanceHighWatermark(replicas: Replica[], isr: ISRMetadata): boolean {
    if (isr.replicas.size === 0) {
      return false;
    }

    // Find minimum offset among ISR replicas
    let minOffset = this.leo;
    let foundISRMember = false;

    for (const replica of replicas) {
      if (isr.replicas.has(replica.replicaId)) {
        minOffset = Math.min(minOffset, replica.logEndOffset);
        foundISRMember = true;
      }
    }

    if (!foundISRMember) {
      return false;
    }

    // HW can only advance up to LEO
    const potentialHW = Math.min(minOffset, this.leo);

    if (potentialHW > this.hw) {
      this.hw = potentialHW;
      this.committedOffset = this.hw;
      this.hwAdvancedAt = Date.now();

      this.hwAdvanceHistory.push({
        offset: this.hw,
        timestamp: this.hwAdvancedAt,
      });

      return true;
    }

    return false;
  }

  /**
   * Get current high watermark
   */
  getHighWatermark(): number {
    return this.hw;
  }

  /**
   * Get current log end offset
   */
  getLogEndOffset(): number {
    return this.leo;
  }

  /**
   * Get committed offset for consumers
   */
  getCommittedOffset(): number {
    return this.committedOffset;
  }

  /**
   * Get high watermark state snapshot
   */
  getState(): HighWatermarkState {
    return {
      hw: this.hw,
      leo: this.leo,
      committedOffset: this.committedOffset,
      hwAdvancedAt: this.hwAdvancedAt,
    };
  }

  /**
   * Validate offset is within committed range
   *
   * Consumers can only read offsets up to committed offset.
   *
   * @throws {OffsetValidationError}
   */
  validateConsumerOffset(requestedOffset: number): boolean {
    if (requestedOffset < 0) {
      throw new OffsetValidationError(requestedOffset, 0, this.committedOffset, {
        reason: 'Offset cannot be negative',
      });
    }

    if (requestedOffset > this.committedOffset) {
      return false; // Cannot read beyond committed offset
    }

    return true;
  }

  /**
   * Get time since last HW advancement
   */
  getTimeSinceLastAdvance(): number {
    return Date.now() - this.hwAdvancedAt;
  }

  /**
   * Get HW advancement history
   */
  getAdvancementHistory(): Array<{ offset: number; timestamp: number }> {
    return [...this.hwAdvanceHistory];
  }

  /**
   * Calculate replication lag
   *
   * Difference between leader's LEO and committed HW.
   * Higher lag means less data is replicated.
   */
  getReplicationLag(): number {
    return this.leo - this.hw;
  }

  /**
   * Get HW metrics
   */
  getMetrics() {
    return {
      highWatermark: this.hw,
      logEndOffset: this.leo,
      committedOffset: this.committedOffset,
      replicationLag: this.getReplicationLag(),
      timeSinceAdvance: this.getTimeSinceLastAdvance(),
      advanceCount: this.hwAdvanceHistory.length,
    };
  }

  /**
   * Reset HW state (for testing)
   */
  reset(): void {
    this.hw = 0;
    this.leo = 0;
    this.committedOffset = 0;
    this.hwAdvancedAt = Date.now();
    this.hwAdvanceHistory = [];
  }

  /**
   * Force set offsets (for recovery/testing)
   */
  forceSetOffsets(hw: number, leo: number): void {
    if (hw > leo) {
      throw new OffsetValidationError(hw, 0, leo, {
        reason: 'HW cannot exceed LEO',
      });
    }

    this.hw = hw;
    this.leo = leo;
    this.committedOffset = hw;
  }
}
