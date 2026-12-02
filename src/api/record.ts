/**
 * Record model aur serialization
 *
 * Kafka-compatible record structure
 * Supports key, value, headers, aur timestamps
 */

import { BinaryReader } from '../protocol/reader.js';
import { BinaryWriter } from '../protocol/writer.js';

/**
 * Record header - metadata with key-value pairs
 */
export interface RecordHeader {
  key: string | null;
  value: Buffer | null;
}

/**
 * Individual record/message
 *
 * Features:
 * - Binary-safe key aur value
 * - Headers support
 * - Timestamp tracking
 * - Offset assignment
 */
export interface Record {
  key: Buffer | null;
  value: Buffer | null;
  headers: RecordHeader[];
  timestamp: number; // milliseconds
  offset?: number; // assigned by broker
}

/**
 * Encode record to buffer
 *
 * Wire format:
 * - key: bytes (null indicator + length + data)
 * - value: bytes (null indicator + length + data)
 * - headers_count: int32
 * - headers: array of header
 * - timestamp: int64
 */
export function encodeRecord(record: Record): Buffer {
  const writer = new BinaryWriter();

  // Encode key
  if (record.key === null) {
    writer.writeInt32(-1); // null indicator
  } else {
    writer.writeInt32(record.key.length);
    writer.writeBytes(record.key);
  }

  // Encode value
  if (record.value === null) {
    writer.writeInt32(-1); // null indicator
  } else {
    writer.writeInt32(record.value.length);
    writer.writeBytes(record.value);
  }

  // Encode headers
  writer.writeInt32(record.headers.length);
  for (const header of record.headers) {
    writer.writeString(header.key);
    if (header.value === null) {
      writer.writeInt32(-1);
    } else {
      writer.writeInt32(header.value.length);
      writer.writeBytes(header.value);
    }
  }

  // Encode timestamp
  writer.writeInt64(BigInt(record.timestamp));

  return writer.getBuffer();
}

/**
 * Decode record from buffer
 */
export function decodeRecord(buffer: Buffer): {
  record: Record;
  bytesRead: number;
} {
  const reader = new BinaryReader(buffer);
  const startPos = reader.getPosition();

  // Decode key
  const keyLength = reader.readInt32();
  const key = keyLength === -1 ? null : reader.readBytes(keyLength);

  // Decode value
  const valueLength = reader.readInt32();
  const value = valueLength === -1 ? null : reader.readBytes(valueLength);

  // Decode headers
  const headersCount = reader.readInt32();
  const headers: RecordHeader[] = [];
  for (let i = 0; i < headersCount; i++) {
    const headerKey = reader.readString();
    const headerValueLength = reader.readInt32();
    const headerValue = headerValueLength === -1 ? null : reader.readBytes(headerValueLength);
    headers.push({ key: headerKey, value: headerValue });
  }

  // Decode timestamp
  const timestamp = Number(reader.readInt64());

  const record: Record = {
    key,
    value,
    headers,
    timestamp,
  };

  return {
    record,
    bytesRead: reader.getPosition() - startPos,
  };
}

/**
 * Validate record
 */
export function validateRecord(record: Record): boolean {
  if (!record) return false;
  if (typeof record.timestamp !== 'number' || record.timestamp < 0) return false;
  if (record.key !== null && !Buffer.isBuffer(record.key)) return false;
  if (record.value !== null && !Buffer.isBuffer(record.value)) return false;
  if (!Array.isArray(record.headers)) return false;

  return true;
}

/**
 * Calculate record size in bytes
 */
export function calculateRecordSize(record: Record): number {
  let size = 0;

  // Key
  size += 4; // length field
  if (record.key !== null) {
    size += record.key.length;
  }

  // Value
  size += 4; // length field
  if (record.value !== null) {
    size += record.value.length;
  }

  // Headers
  size += 4; // count field
  for (const header of record.headers) {
    size += 4; // key length
    size += (header.key?.length ?? 0); // key data
    size += 4; // value length
    if (header.value !== null) {
      size += header.value.length;
    }
  }

  // Timestamp
  size += 8; // int64

  return size;
}
