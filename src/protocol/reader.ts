/**
 * Binary protocol reader
 *
 * Reads various data types from a buffer in big-endian (network) byte order
 * with bounds checking and safe error handling
 */

import {
  BufferBoundsError,
  InvalidIntegerError,
  InvalidStringError,
} from './protocol-errors.js';
import { INTEGER_SIZES } from './constants.js';

/**
 * Binary reader for protocol messages
 *
 * Maintains position and provides typed read methods
 */
export class BinaryReader {
  private buffer: Buffer;
  private position: number = 0;

  constructor(buffer: Buffer) {
    this.buffer = buffer;
  }

  /**
   * Get current read position
   */
  getPosition(): number {
    return this.position;
  }

  /**
   * Get number of remaining bytes
   */
  getRemainingBytes(): number {
    return this.buffer.length - this.position;
  }

  /**
   * Check if there are unread bytes
   */
  hasRemaining(): boolean {
    return this.position < this.buffer.length;
  }

  /**
   * Check if exactly N bytes are available
   */
  private ensureBytes(count: number): void {
    if (this.position + count > this.buffer.length) {
      throw new BufferBoundsError('read', count, this.getRemainingBytes());
    }
  }

  /**
   * Read single byte (int8)
   */
  readInt8(): number {
    this.ensureBytes(INTEGER_SIZES.INT8);
    const value = this.buffer.readInt8(this.position);
    this.position += INTEGER_SIZES.INT8;
    return value;
  }

  /**
   * Read unsigned byte (uint8)
   */
  readUint8(): number {
    this.ensureBytes(INTEGER_SIZES.UINT8);
    const value = this.buffer.readUInt8(this.position);
    this.position += INTEGER_SIZES.UINT8;
    return value;
  }

  /**
   * Read 16-bit signed integer (big-endian)
   */
  readInt16(): number {
    this.ensureBytes(INTEGER_SIZES.INT16);
    const value = this.buffer.readInt16BE(this.position);
    this.position += INTEGER_SIZES.INT16;
    return value;
  }

  /**
   * Read 16-bit unsigned integer (big-endian)
   */
  readUint16(): number {
    this.ensureBytes(INTEGER_SIZES.UINT16);
    const value = this.buffer.readUInt16BE(this.position);
    this.position += INTEGER_SIZES.UINT16;
    return value;
  }

  /**
   * Read 32-bit signed integer (big-endian)
   */
  readInt32(): number {
    this.ensureBytes(INTEGER_SIZES.INT32);
    const value = this.buffer.readInt32BE(this.position);
    this.position += INTEGER_SIZES.INT32;
    return value;
  }

  /**
   * Read 32-bit unsigned integer (big-endian)
   */
  readUint32(): number {
    this.ensureBytes(INTEGER_SIZES.UINT32);
    const value = this.buffer.readUInt32BE(this.position);
    this.position += INTEGER_SIZES.UINT32;
    return value;
  }

  /**
   * Read 64-bit signed integer as bigint (big-endian)
   * Returns bigint to safely represent full range
   */
  readInt64(): bigint {
    this.ensureBytes(INTEGER_SIZES.INT64);
    const value = this.buffer.readBigInt64BE(this.position);
    this.position += INTEGER_SIZES.INT64;
    return value;
  }

  /**
   * Read 64-bit unsigned integer as bigint (big-endian)
   */
  readUint64(): bigint {
    this.ensureBytes(INTEGER_SIZES.INT64);
    const value = this.buffer.readBigUInt64BE(this.position);
    this.position += INTEGER_SIZES.INT64;
    return value;
  }

  /**
   * Read boolean (1 byte, 0=false, 1=true)
   */
  readBoolean(): boolean {
    const value = this.readUint8();
    return value !== 0;
  }

  /**
   * Read fixed-size byte array
   */
  readBytes(length: number): Buffer {
    if (length < 0) {
      throw new InvalidIntegerError(length, 0, Number.MAX_SAFE_INTEGER);
    }

    this.ensureBytes(length);
    const data = this.buffer.subarray(this.position, this.position + length);
    this.position += length;
    return Buffer.from(data); // Create copy to prevent external modifications
  }

  /**
   * Read UTF-8 string with length prefix (int16)
   * -1 length means null
   */
  readString(): string | null {
    const length = this.readInt16();

    if (length === -1) {
      return null;
    }

    if (length < 0) {
      throw new InvalidStringError(`Negative string length: ${length}`, { length });
    }

    if (length > 1024 * 1024) {
      // Sanity check: strings > 1MB are suspicious
      throw new InvalidStringError(`String length too large: ${length}`, { length });
    }

    this.ensureBytes(length);
    const str = this.buffer.toString('utf8', this.position, this.position + length);
    this.position += length;

    return str;
  }

  /**
   * Read raw bytes with int32 length prefix
   * -1 length means null
   */
  readBytes32(): Buffer | null {
    const length = this.readInt32();

    if (length === -1) {
      return null;
    }

    if (length < 0) {
      throw new InvalidIntegerError(length, 0, Number.MAX_SAFE_INTEGER);
    }

    if (length > 100 * 1024 * 1024) {
      // Sanity check: > 100MB
      throw new BufferBoundsError('read', length, this.getRemainingBytes());
    }

    return this.readBytes(length);
  }

  /**
   * Read array of strings with int32 count
   */
  readStringArray(): string[] {
    const count = this.readInt32();

    if (count < 0) {
      throw new InvalidIntegerError(count, 0, Number.MAX_SAFE_INTEGER);
    }

    if (count > 100000) {
      // Sanity check
      throw new InvalidIntegerError(count, 0, 100000);
    }

    const array: string[] = [];
    for (let i = 0; i < count; i++) {
      const str = this.readString();
      if (str === null) {
        throw new InvalidStringError('Null string in array at index ' + i);
      }
      array.push(str);
    }

    return array;
  }

  /**
   * Skip N bytes forward
   */
  skip(count: number): void {
    if (count < 0) {
      throw new InvalidIntegerError(count, 0, Number.MAX_SAFE_INTEGER);
    }

    this.ensureBytes(count);
    this.position += count;
  }

  /**
   * Reset to beginning
   */
  reset(): void {
    this.position = 0;
  }

  /**
   * Get remaining bytes as new Buffer
   */
  getRemaining(): Buffer {
    const remaining = this.buffer.subarray(this.position);
    return Buffer.from(remaining);
  }
}
