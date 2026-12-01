/**
 * Binary protocol writer
 *
 * Writes various data types to a buffer in big-endian (network) byte order
 * with bounds checking and safe error handling
 */

import {
  InvalidIntegerError,
  InvalidStringError,
} from './protocol-errors.js';
import { INTEGER_RANGES, INTEGER_SIZES } from './constants.js';

/**
 * Binary writer for protocol messages
 *
 * Maintains a growing buffer and provides typed write methods
 */
export class BinaryWriter {
  private buffer: Buffer;
  private position: number = 0;

  constructor(initialSize: number = 256) {
    if (initialSize < 0) {
      throw new InvalidIntegerError(initialSize, 0, Number.MAX_SAFE_INTEGER);
    }

    this.buffer = Buffer.allocUnsafe(Math.max(1, initialSize));
  }

  /**
   * Get current write position
   */
  getPosition(): number {
    return this.position;
  }

  /**
   * Get allocated buffer size
   */
  getCapacity(): number {
    return this.buffer.length;
  }

  /**
   * Ensure buffer has at least N bytes of space from current position
   */
  private ensureCapacity(additionalBytes: number): void {
    if (additionalBytes < 0) {
      throw new InvalidIntegerError(additionalBytes, 0, Number.MAX_SAFE_INTEGER);
    }

    const required = this.position + additionalBytes;

    if (required <= this.buffer.length) {
      return; // Already have space
    }

    // Grow buffer: double size or required, whichever is larger
    let newSize = this.buffer.length * 2;
    if (newSize < required) {
      newSize = required;
    }

    // Safety check: don't allow unbounded growth
    if (newSize > 100 * 1024 * 1024) {
      throw new InvalidIntegerError(newSize, 0, 100 * 1024 * 1024);
    }

    const newBuffer = Buffer.allocUnsafe(newSize);
    this.buffer.copy(newBuffer, 0, 0, this.position);
    this.buffer = newBuffer;
  }

  /**
   * Write single byte (int8)
   */
  writeInt8(value: number): void {
    if (!Number.isInteger(value) || value < INTEGER_RANGES.INT8_MIN || value > INTEGER_RANGES.INT8_MAX) {
      throw new InvalidIntegerError(value, INTEGER_RANGES.INT8_MIN, INTEGER_RANGES.INT8_MAX);
    }

    this.ensureCapacity(INTEGER_SIZES.INT8);
    this.buffer.writeInt8(value, this.position);
    this.position += INTEGER_SIZES.INT8;
  }

  /**
   * Write unsigned byte (uint8)
   */
  writeUint8(value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > INTEGER_RANGES.UINT8_MAX) {
      throw new InvalidIntegerError(value, 0, INTEGER_RANGES.UINT8_MAX);
    }

    this.ensureCapacity(INTEGER_SIZES.UINT8);
    this.buffer.writeUInt8(value, this.position);
    this.position += INTEGER_SIZES.UINT8;
  }

  /**
   * Write 16-bit signed integer (big-endian)
   */
  writeInt16(value: number): void {
    if (!Number.isInteger(value) || value < INTEGER_RANGES.INT16_MIN || value > INTEGER_RANGES.INT16_MAX) {
      throw new InvalidIntegerError(value, INTEGER_RANGES.INT16_MIN, INTEGER_RANGES.INT16_MAX);
    }

    this.ensureCapacity(INTEGER_SIZES.INT16);
    this.buffer.writeInt16BE(value, this.position);
    this.position += INTEGER_SIZES.INT16;
  }

  /**
   * Write 16-bit unsigned integer (big-endian)
   */
  writeUint16(value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > INTEGER_RANGES.UINT16_MAX) {
      throw new InvalidIntegerError(value, 0, INTEGER_RANGES.UINT16_MAX);
    }

    this.ensureCapacity(INTEGER_SIZES.UINT16);
    this.buffer.writeUInt16BE(value, this.position);
    this.position += INTEGER_SIZES.UINT16;
  }

  /**
   * Write 32-bit signed integer (big-endian)
   */
  writeInt32(value: number): void {
    if (!Number.isInteger(value) || value < INTEGER_RANGES.INT32_MIN || value > INTEGER_RANGES.INT32_MAX) {
      throw new InvalidIntegerError(value, INTEGER_RANGES.INT32_MIN, INTEGER_RANGES.INT32_MAX);
    }

    this.ensureCapacity(INTEGER_SIZES.INT32);
    this.buffer.writeInt32BE(value, this.position);
    this.position += INTEGER_SIZES.INT32;
  }

  /**
   * Write 32-bit unsigned integer (big-endian)
   */
  writeUint32(value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > INTEGER_RANGES.UINT32_MAX) {
      throw new InvalidIntegerError(value, 0, INTEGER_RANGES.UINT32_MAX);
    }

    this.ensureCapacity(INTEGER_SIZES.UINT32);
    this.buffer.writeUInt32BE(value, this.position);
    this.position += INTEGER_SIZES.UINT32;
  }

  /**
   * Write 64-bit signed integer from bigint (big-endian)
   */
  writeInt64(value: bigint): void {
    if (value < INTEGER_RANGES.INT64_MIN || value > INTEGER_RANGES.INT64_MAX) {
      throw new InvalidIntegerError(value, INTEGER_RANGES.INT64_MIN, INTEGER_RANGES.INT64_MAX);
    }

    this.ensureCapacity(INTEGER_SIZES.INT64);
    this.buffer.writeBigInt64BE(value, this.position);
    this.position += INTEGER_SIZES.INT64;
  }

  /**
   * Write 64-bit unsigned integer from bigint (big-endian)
   */
  writeUint64(value: bigint): void {
    if (value < 0n || value > INTEGER_RANGES.UINT64_MAX) {
      throw new InvalidIntegerError(value, 0n, INTEGER_RANGES.UINT64_MAX);
    }

    this.ensureCapacity(INTEGER_SIZES.INT64);
    this.buffer.writeBigUInt64BE(value, this.position);
    this.position += INTEGER_SIZES.INT64;
  }

  /**
   * Write boolean (1 byte, false=0, true=1)
   */
  writeBoolean(value: boolean): void {
    this.writeUint8(value ? 1 : 0);
  }

  /**
   * Write raw bytes
   */
  writeBytes(data: Buffer | Uint8Array): void {
    this.ensureCapacity(data.length);
    this.buffer.set(data, this.position);
    this.position += data.length;
  }

  /**
   * Write UTF-8 string with int16 length prefix
   * null value writes -1 as length
   */
  writeString(value: string | null): void {
    if (value === null) {
      this.writeInt16(-1);
      return;
    }

    const bytes = Buffer.from(value, 'utf8');

    if (bytes.length > INTEGER_RANGES.INT16_MAX) {
      throw new InvalidStringError(`String too long: ${bytes.length} bytes`, {
        length: bytes.length,
      });
    }

    this.writeInt16(bytes.length);
    this.writeBytes(bytes);
  }

  /**
   * Write raw bytes with int32 length prefix
   * null value writes -1 as length
   */
  writeBytes32(data: Buffer | Uint8Array | null): void {
    if (data === null) {
      this.writeInt32(-1);
      return;
    }

    if (data.length > INTEGER_RANGES.INT32_MAX) {
      throw new InvalidIntegerError(data.length, 0, INTEGER_RANGES.INT32_MAX);
    }

    this.writeInt32(data.length);
    this.writeBytes(data);
  }

  /**
   * Write array of strings with int32 count
   */
  writeStringArray(values: string[]): void {
    if (values.length > INTEGER_RANGES.INT32_MAX) {
      throw new InvalidIntegerError(values.length, 0, INTEGER_RANGES.INT32_MAX);
    }

    this.writeInt32(values.length);

    for (const str of values) {
      this.writeString(str);
    }
  }

  /**
   * Get the written data as a buffer
   * Returns a copy to prevent external modifications
   */
  getBuffer(): Buffer {
    return Buffer.from(this.buffer.subarray(0, this.position));
  }

  /**
   * Get the written data view without copying
   */
  getBufferUnsafe(): Buffer {
    return this.buffer.subarray(0, this.position);
  }

  /**
   * Reset to beginning
   */
  reset(): void {
    this.position = 0;
  }

  /**
   * Clear buffer and reset
   */
  clear(): void {
    this.position = 0;
    // Don't deallocate buffer, just reset position
  }
}
