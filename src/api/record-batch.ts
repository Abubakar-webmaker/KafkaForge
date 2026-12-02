/**
 * Record batch - collection of records with metadata
 *
 * Batch structure:
 * - Base offset
 * - Batch size
 * - Records array
 * - Attributes (compression, timestamp type, etc.)
 */

import type { Record } from './record.js';
import type { RecordHeader } from './record.js';
import { validateRecord } from './record.js';
import { BinaryReader } from '../protocol/reader.js';
import { BinaryWriter } from '../protocol/writer.js';

/**
 * Record batch attributes
 */
export interface BatchAttributes {
  compression: 'none' | 'gzip' | 'snappy' | 'lz4';
  timestampType: 'create' | 'append';
  isControlBatch: boolean;
}

/**
 * Record batch
 *
 * Features:
 * - Base offset for batch
 * - Multiple records
 * - Batch size tracking
 * - Timestamp metadata
 */
export interface RecordBatch {
  baseOffset: number;
  records: Record[];
  attributes: BatchAttributes;
  producerId?: number | undefined;
  producerEpoch?: number | undefined;
  firstSequence?: number | undefined;
  maxTimestamp?: number | undefined;
}

/**
 * Encode record batch to buffer
 *
 * Wire format:
 * - base_offset: int64
 * - batch_length: int32 (excluding offset and length fields)
 * - partition_leader_epoch: int32
 * - magic: int8 (version)
 * - crc: int32 (calculated)
 * - attributes: int16
 * - last_offset_delta: int32
 * - first_timestamp: int64
 * - max_timestamp: int64
 * - producer_id: int64
 * - producer_epoch: int16
 * - base_sequence: int32
 * - record_count: int32
 * - records: array of encoded records
 */
export function encodeBatch(batch: RecordBatch): Buffer {
  const writer = new BinaryWriter();

  // Write batch header
  writer.writeInt64(BigInt(batch.baseOffset));

  // Create inner batch writer for length calculation
  const innerWriter = new BinaryWriter();

  // Partition leader epoch (0 for now)
  innerWriter.writeInt32(0);

  // Magic version (2 for record batch format)
  innerWriter.writeInt8(2);

  // CRC placeholder (will update later)
  const crcPos = innerWriter.getPosition();
  innerWriter.writeInt32(0);

  // Attributes
  const attributes = encodeAttributes(batch.attributes);
  innerWriter.writeInt16(attributes);

  // Last offset delta
  innerWriter.writeInt32(batch.records.length > 0 ? batch.records.length - 1 : 0);

  // First timestamp
  const firstTimestamp = batch.records.length > 0 ? batch.records[0]!.timestamp : Date.now();
  innerWriter.writeInt64(BigInt(firstTimestamp));

  // Max timestamp
  const maxTimestamp = batch.maxTimestamp ?? (batch.records.length > 0 ? Math.max(...batch.records.map(r => r.timestamp)) : firstTimestamp);
  innerWriter.writeInt64(BigInt(maxTimestamp));

  // Producer ID
  innerWriter.writeInt64(BigInt(batch.producerId ?? -1));

  // Producer epoch
  innerWriter.writeInt16(batch.producerEpoch ?? -1);

  // Base sequence
  innerWriter.writeInt32(batch.firstSequence ?? 0);

  // Record count
  innerWriter.writeInt32(batch.records.length);

  // Encode records
  for (let i = 0; i < batch.records.length; i++) {
    const record = batch.records[i]!;
    // Add offset delta
    innerWriter.writeInt32(i);
    // Add timestamp delta (relative to batch first timestamp)
    innerWriter.writeInt64(BigInt(record.timestamp - firstTimestamp));
    // Add key length
    if (record.key === null) {
      innerWriter.writeInt32(-1);
    } else {
      innerWriter.writeInt32(record.key.length);
      innerWriter.writeBytes(record.key);
    }
    // Add value length
    if (record.value === null) {
      innerWriter.writeInt32(-1);
    } else {
      innerWriter.writeInt32(record.value.length);
      innerWriter.writeBytes(record.value);
    }
    // Add headers count and headers
    innerWriter.writeInt32(record.headers.length);
    for (const header of record.headers) {
      innerWriter.writeString(header.key);
      if (header.value === null) {
        innerWriter.writeInt32(-1);
      } else {
        innerWriter.writeInt32(header.value.length);
        innerWriter.writeBytes(header.value);
      }
    }
  }

  // Calculate CRC on inner batch content
  const innerBatchBuffer = innerWriter.getBuffer();
  const crcBuffer = innerBatchBuffer.subarray(4); // Skip crc placeholder
  const crc32 = calculateCrc32(crcBuffer);

  // Update CRC
  innerBatchBuffer.writeInt32BE(crc32, crcPos);

  // Write batch length
  writer.writeInt32(innerBatchBuffer.length);

  // Write inner batch
  writer.writeBytes(innerBatchBuffer);

  return writer.getBuffer();
}

/**
 * Decode record batch from buffer
 */
export function decodeBatch(buffer: Buffer): {
  batch: RecordBatch;
  bytesRead: number;
} {
  const reader = new BinaryReader(buffer);
  const startPos = reader.getPosition();

  // Read base offset
  const baseOffset = Number(reader.readInt64());

  // Read batch length
  reader.readInt32();

  // Read partition leader epoch
  reader.readInt32();

  // Read magic version
  const magic = reader.readInt8();
  if (magic !== 2) {
    throw new Error(`Unsupported batch format: ${magic}`);
  }

  // Read CRC (verify if needed)
  reader.readInt32();

  // Read attributes
  const attributesRaw = reader.readInt16();
  const attributes = decodeAttributes(attributesRaw);

  // Read last offset delta
  reader.readInt32();

  // Read first timestamp
  const firstTimestamp = Number(reader.readInt64());

  // Read max timestamp
  const maxTimestamp = Number(reader.readInt64());

  // Read producer ID
  const producerId = Number(reader.readInt64());

  // Read producer epoch
  const producerEpoch = reader.readInt16();

  // Read base sequence
  const firstSequence = reader.readInt32();

  // Read record count
  const recordCount = reader.readInt32();

  // Decode records
  const records: Record[] = [];
  for (let i = 0; i < recordCount; i++) {
    // Read offset delta
    reader.readInt32();

    // Read timestamp delta
    const timeDelta = Number(reader.readInt64());
    const recordTimestamp = firstTimestamp + timeDelta;

    // Read key
    const keyLength = reader.readInt32();
    const key = keyLength === -1 ? null : reader.readBytes(keyLength);

    // Read value
    const valueLength = reader.readInt32();
    const value = valueLength === -1 ? null : reader.readBytes(valueLength);

    // Read headers
    const headersCount = reader.readInt32();
    const headers: RecordHeader[] = [];
    for (let j = 0; j < headersCount; j++) {
      const headerKey = reader.readString();
      const headerValueLength = reader.readInt32();
      const headerValue = headerValueLength === -1 ? null : reader.readBytes(headerValueLength);
      headers.push({ key: headerKey, value: headerValue });
    }

    records.push({
      key,
      value,
      headers,
      timestamp: recordTimestamp,
    });
  }

  const batch: RecordBatch = {
    baseOffset,
    records,
    attributes,
    producerId: producerId === -1 ? undefined : producerId,
    producerEpoch: producerEpoch === -1 ? undefined : producerEpoch,
    firstSequence: firstSequence === 0 ? undefined : firstSequence,
    maxTimestamp,
  };

  return {
    batch,
    bytesRead: reader.getPosition() - startPos,
  };
}

/**
 * Encode batch attributes to int16
 */
function encodeAttributes(attrs: BatchAttributes): number {
  let value = 0;

  // Compression codec (bits 0-2)
  const compressionMap: { [key: string]: number } = {
    'none': 0,
    'gzip': 1,
    'snappy': 2,
    'lz4': 3,
  };
  value |= compressionMap[attrs.compression] ?? 0;

  // Timestamp type (bit 3)
  if (attrs.timestampType === 'append') {
    value |= 0x08;
  }

  // Control batch flag (bit 5)
  if (attrs.isControlBatch) {
    value |= 0x20;
  }

  return value;
}

/**
 * Decode batch attributes from int16
 */
function decodeAttributes(value: number): BatchAttributes {
  const compressionMap: { [key: number]: string } = {
    0: 'none',
    1: 'gzip',
    2: 'snappy',
    3: 'lz4',
  };

  const compression = compressionMap[value & 0x07] ?? 'none';
  const timestampType = (value & 0x08) ? 'append' : 'create';
  const isControlBatch = !!(value & 0x20);

  return {
    compression: compression as any,
    timestampType: timestampType as any,
    isControlBatch,
  };
}

/**
 * Calculate CRC32 (simplified for now)
 */
function calculateCrc32(data: Buffer): number {
  // Simplified CRC32 implementation
  // In production, use proper CRC32 library
  let crc = 0xffffffff;

  for (let i = 0; i < data.length; i++) {
    crc = crc ^ data[i]!;
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Validate record batch
 */
export function validateBatch(batch: RecordBatch): boolean {
  if (!batch) return false;
  if (typeof batch.baseOffset !== 'number' || batch.baseOffset < 0) return false;
  if (!Array.isArray(batch.records)) return false;
  if (!batch.attributes) return false;

  // Validate all records
  for (const record of batch.records) {
    if (!validateRecord(record)) return false;
  }

  return true;
}

/**
 * Calculate batch size in bytes
 */
export function calculateBatchSize(batch: RecordBatch): number {
  // Rough estimate - actual size from encoded buffer
  let size = 8 + 4; // base offset + batch length

  // Batch header
  size += 4 + 1 + 4 + 2 + 4 + 8 + 8 + 8 + 2 + 4 + 4;

  // Records
  for (const record of batch.records) {
    size += 4 + 8; // offset delta + timestamp delta
    size += 4 + (record.key?.length ?? 0); // key
    size += 4 + (record.value?.length ?? 0); // value
    size += 4; // headers count
    for (const header of record.headers) {
      size += 4 + (header.key?.length ?? 0) + 4 + (header.value?.length ?? 0);
    }
  }

  return size;
}
