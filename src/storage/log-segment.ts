/**
 * LogSegment - Ek segment ko manage kare
 *
 * Phase 7: Log Segments & Storage Engine
 */

import fs from 'fs';
import path from 'path';
import type {
  StorageRecord,
  SegmentMetadata,
  LogSegment,
  OffsetIndexEntry,
  TimestampIndexEntry,
  StorageConfig,
} from './storage-types.js';
import { StorageError, validateStorageRecord } from './storage-types.js';

/**
 * LogSegment class - Single segment ka file I/O
 */
export class LogSegmentManager {
  private segment: LogSegment;
  private config: StorageConfig;
  private offsetIndex: Map<number, OffsetIndexEntry>;
  private timestampIndex: Map<number, TimestampIndexEntry>;
  private writeBuffer: Buffer[];
  private writeBufferSize: number;

  constructor(segment: LogSegment, config: StorageConfig) {
    this.segment = segment;
    this.config = config;
    this.offsetIndex = new Map();
    this.timestampIndex = new Map();
    this.writeBuffer = [];
    this.writeBufferSize = 0;
  }

  /**
   * Create karo naya segment
   */
  static async create(
    baseOffset: number,
    _topicName: string,
    _partitionId: number,
    baseDir: string,
    config: StorageConfig
  ): Promise<LogSegmentManager> {
    const segmentId = String(baseOffset).padStart(20, '0');
    const dataFile = path.join(baseDir, `${segmentId}.log`);
    const offsetIndexFile = path.join(baseDir, `${segmentId}.offset`);
    const timestampIndexFile = path.join(baseDir, `${segmentId}.timestamp`);

    // Ensure directory exists
    await fs.promises.mkdir(baseDir, { recursive: true });

    // Create empty files
    await fs.promises.writeFile(dataFile, Buffer.alloc(0));
    await fs.promises.writeFile(offsetIndexFile, Buffer.alloc(0));
    await fs.promises.writeFile(timestampIndexFile, Buffer.alloc(0));

    const metadata: SegmentMetadata = {
      segmentId,
      baseOffset,
      state: 'ACTIVE',
      createdAt: Date.now(),
      size: 0,
      recordCount: 0,
      maxTimestamp: -1,
      minTimestamp: -1,
      path: baseDir,
    };

    const segment: LogSegment = {
      metadata,
      dataFile,
      offsetIndexFile,
      timestampIndexFile,
      isActive: true,
    };

    return new LogSegmentManager(segment, config);
  }

  /**
   * Load karo existing segment from disk
   */
  static async load(
    segmentDir: string,
    baseOffset: number,
    config: StorageConfig
  ): Promise<LogSegmentManager> {
    const segmentId = String(baseOffset).padStart(20, '0');
    const dataFile = path.join(segmentDir, `${segmentId}.log`);
    const offsetIndexFile = path.join(segmentDir, `${segmentId}.offset`);
    const timestampIndexFile = path.join(segmentDir, `${segmentId}.timestamp`);

    // Check files exist
    if (!fs.existsSync(dataFile)) {
      throw new StorageError(
        `Data file not found: ${dataFile}`,
        'SEGMENT_NOT_FOUND',
        { dataFile }
      );
    }

    const stats = await fs.promises.stat(dataFile);
    const metadata: SegmentMetadata = {
      segmentId,
      baseOffset,
      state: 'INACTIVE',
      createdAt: stats.birthtime.getTime(),
      size: stats.size,
      recordCount: 0,
      maxTimestamp: -1,
      minTimestamp: -1,
      path: segmentDir,
    };

    const segment: LogSegment = {
      metadata,
      dataFile,
      offsetIndexFile,
      timestampIndexFile,
      isActive: false,
    };

    const manager = new LogSegmentManager(segment, config);
    await manager.loadIndexes();
    return manager;
  }

  /**
   * Load indexes from disk
   */
  private async loadIndexes(): Promise<void> {
    // Load offset index
    if (fs.existsSync(this.segment.offsetIndexFile)) {
      const data = await fs.promises.readFile(this.segment.offsetIndexFile);
      for (let i = 0; i < data.length; i += 12) {
        const relativeOffset = data.readUInt32BE(i);
        const filePosition = data.readUInt32BE(i + 4);
        this.offsetIndex.set(relativeOffset, { relativeOffset, filePosition });
      }
    }

    // Load timestamp index
    if (fs.existsSync(this.segment.timestampIndexFile)) {
      const data = await fs.promises.readFile(this.segment.timestampIndexFile);
      for (let i = 0; i < data.length; i += 16) {
        const relativeOffset = data.readUInt32BE(i);
        const timestamp = Number(data.readBigUInt64BE(i + 4));
        const filePosition = data.readUInt32BE(i + 12);
        this.timestampIndex.set(relativeOffset, {
          relativeOffset,
          timestamp,
          filePosition,
        });
      }
    }
  }

  /**
   * Append karo records
   */
  async append(records: StorageRecord[]): Promise<{ offset: number; count: number }> {
    if (!this.segment.isActive) {
      throw new StorageError(
        'Cannot append to inactive segment',
        'SEGMENT_INACTIVE',
        { segmentId: this.segment.metadata.segmentId }
      );
    }

    if (records.length === 0) {
      return { offset: this.segment.metadata.baseOffset + this.segment.metadata.recordCount, count: 0 };
    }

    // Validate all records
    for (const record of records) {
      if (!validateStorageRecord(record)) {
        throw new StorageError('Invalid record', 'INVALID_RECORD', { record });
      }
    }

    const fileHandle = await fs.promises.open(this.segment.dataFile, 'a');
    try {
      let currentPosition = (await fs.promises.stat(this.segment.dataFile)).size;
      const startOffset = this.segment.metadata.baseOffset + this.segment.metadata.recordCount;

      for (let i = 0; i < records.length; i++) {
        const record = records[i];
        if (!record) continue;
        
        const buffer = this.serializeRecord(record);

        // Add to write buffer
        this.writeBuffer.push(buffer);
        this.writeBufferSize += buffer.length;

        // Add to indexes (sparse indexing)
        const relativeOffset = this.segment.metadata.recordCount + i;
        if (this.writeBufferSize % this.config.indexIntervalBytes === 0) {
          this.offsetIndex.set(relativeOffset, {
            relativeOffset,
            filePosition: currentPosition,
          });
          this.timestampIndex.set(relativeOffset, {
            relativeOffset,
            timestamp: record.timestamp,
            filePosition: currentPosition,
          });
        }

        // Update metadata
        this.segment.metadata.recordCount++;
        this.segment.metadata.size += buffer.length;
        if (record.timestamp > this.segment.metadata.maxTimestamp) {
          this.segment.metadata.maxTimestamp = record.timestamp;
        }
        if (this.segment.metadata.minTimestamp === -1 || record.timestamp < this.segment.metadata.minTimestamp) {
          this.segment.metadata.minTimestamp = record.timestamp;
        }

        currentPosition += buffer.length;
      }

      // Write buffered data
      const combined = Buffer.concat(this.writeBuffer);
      await fileHandle.write(combined, 0, combined.length);

      // Flush based on policy
      if (this.config.fsyncPolicy === 'always') {
        await fileHandle.sync();
      }

      this.writeBuffer = [];
      this.writeBufferSize = 0;

      return {
        offset: startOffset,
        count: records.length,
      };
    } finally {
      await fileHandle.close();
    }
  }

  /**
   * Read karo records by offset range
   */
  async read(
    fromOffset: number,
    maxBytes: number = 1024 * 1024
  ): Promise<{ records: StorageRecord[]; nextOffset: number }> {
    const relativeOffset = fromOffset - this.segment.metadata.baseOffset;

    if (relativeOffset < 0 || relativeOffset >= this.segment.metadata.recordCount) {
      return { records: [], nextOffset: fromOffset };
    }

    const data = await fs.promises.readFile(this.segment.dataFile);
    const records: StorageRecord[] = [];
    let bytesRead = 0;
    let currentPosition = this.findPosition(relativeOffset);

    while (currentPosition < data.length && bytesRead < maxBytes) {
      if (currentPosition + 4 > data.length) break;

      const recordSize = data.readUInt32BE(currentPosition);
      if (currentPosition + 4 + recordSize > data.length) break;

      const recordBuffer = data.slice(currentPosition + 4, currentPosition + 4 + recordSize);
      const record = this.deserializeRecord(recordBuffer, fromOffset + records.length);

      records.push(record);
      bytesRead += 4 + recordSize;
      currentPosition += 4 + recordSize;
    }

    return {
      records,
      nextOffset: fromOffset + records.length,
    };
  }

  /**
   * Find file position for offset using index
   */
  private findPosition(relativeOffset: number): number {
    // Look for entry in offset index
    const entries = Array.from(this.offsetIndex.entries()).sort((a, b) => a[0] - b[0]);
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      if (entry && entry[0] <= relativeOffset) {
        return entry[1].filePosition;
      }
    }
    return 0; // Start from beginning if no index entry
  }

  /**
   * Serialize record to buffer
   */
  private serializeRecord(record: StorageRecord): Buffer {
    const keyLen = record.key ? record.key.length : -1;
    const valueLen = record.value ? record.value.length : -1;
    const headersLen = record.headers.length;

    // Calculate total size
    let size = 4 + 4 + 8 + 4; // offset + keyLen + timestamp + headersLen
    size += keyLen > 0 ? keyLen : 0;
    size += valueLen > 0 ? valueLen : 0;
    for (const header of record.headers) {
      size += 4 + header.key.length + 4 + (header.value ? header.value.length : 0);
    }

    const buffer = Buffer.allocUnsafe(size);
    let offset = 0;

    buffer.writeUInt32BE(record.offset, offset);
    offset += 4;

    buffer.writeUInt32BE(keyLen, offset);
    offset += 4;
    if (record.key) {
      record.key.copy(buffer, offset);
      offset += record.key.length;
    }

    buffer.writeUInt32BE(valueLen, offset);
    offset += 4;
    if (record.value) {
      record.value.copy(buffer, offset);
      offset += record.value.length;
    }

    buffer.writeBigUInt64BE(BigInt(record.timestamp), offset);
    offset += 8;

    buffer.writeUInt32BE(headersLen, offset);
    offset += 4;

    for (const header of record.headers) {
      buffer.writeUInt32BE(header.key.length, offset);
      offset += 4;
      buffer.write(header.key, offset);
      offset += header.key.length;

      const valueLen = header.value ? header.value.length : -1;
      buffer.writeUInt32BE(valueLen, offset);
      offset += 4;
      if (header.value) {
        header.value.copy(buffer, offset);
        offset += header.value.length;
      }
    }

    return buffer;
  }

  /**
   * Deserialize record from buffer
   */
  private deserializeRecord(buffer: Buffer, _offset: number): StorageRecord {
    let pos = 0;

    const _recordOffset = buffer.readUInt32BE(pos);
    pos += 4;

    const keyLen = buffer.readUInt32BE(pos);
    pos += 4;
    const key = keyLen > 0 ? buffer.slice(pos, pos + keyLen) : null;
    pos += Math.max(keyLen, 0);

    const valueLen = buffer.readUInt32BE(pos);
    pos += 4;
    const value = valueLen > 0 ? buffer.slice(pos, pos + valueLen) : null;
    pos += Math.max(valueLen, 0);

    const timestamp = Number(buffer.readBigUInt64BE(pos));
    pos += 8;

    const headersLen = buffer.readUInt32BE(pos);
    pos += 4;

    const headers: Array<{ key: string; value: Buffer | null }> = [];
    for (let i = 0; i < headersLen; i++) {
      const keyLen = buffer.readUInt32BE(pos);
      pos += 4;
      const key = buffer.toString('utf8', pos, pos + keyLen);
      pos += keyLen;

      const valueLen = buffer.readUInt32BE(pos);
      pos += 4;
      const value = valueLen > 0 ? buffer.slice(pos, pos + valueLen) : null;
      pos += Math.max(valueLen, 0);

      headers.push({ key, value });
    }

    return {
      offset: _recordOffset,
      key,
      value,
      timestamp,
      headers,
    };
  }

  /**
   * Flush indexes to disk
   */
  async flushIndexes(): Promise<void> {
    // Write offset index
    const offsetIndexBuffer = Buffer.allocUnsafe(this.offsetIndex.size * 12);
    let pos = 0;
    for (const [_relativeOffset, entry] of this.offsetIndex) {
      offsetIndexBuffer.writeUInt32BE(entry.relativeOffset, pos);
      offsetIndexBuffer.writeUInt32BE(entry.filePosition, pos + 4);
      pos += 12;
    }
    await fs.promises.writeFile(this.segment.offsetIndexFile, offsetIndexBuffer);

    // Write timestamp index
    const timestampIndexBuffer = Buffer.allocUnsafe(this.timestampIndex.size * 16);
    pos = 0;
    for (const [_relativeOffset, entry] of this.timestampIndex) {
      timestampIndexBuffer.writeUInt32BE(entry.relativeOffset, pos);
      timestampIndexBuffer.writeBigUInt64BE(BigInt(entry.timestamp), pos + 4);
      timestampIndexBuffer.writeUInt32BE(entry.filePosition, pos + 12);
      pos += 16;
    }
    await fs.promises.writeFile(this.segment.timestampIndexFile, timestampIndexBuffer);
  }

  /**
   * Check karo segment ko roll karna hai
   */
  shouldRoll(): boolean {
    if (!this.segment.isActive) return false;

    const now = Date.now();
    const ageMs = now - this.segment.metadata.createdAt;

    return (
      this.segment.metadata.size >= this.config.segmentSizeBytes ||
      ageMs >= this.config.segmentRollTimeMs
    );
  }

  /**
   * Close karo segment (make inactive)
   */
  async close(): Promise<void> {
    if (this.segment.isActive) {
      await this.flushIndexes();
      this.segment.isActive = false;
      this.segment.metadata.state = 'INACTIVE';
      this.segment.metadata.rolledAt = Date.now();
    }
  }

  /**
   * Delete karo segment files
   */
  async delete(): Promise<void> {
    await Promise.all([
      fs.promises.unlink(this.segment.dataFile).catch(() => {}),
      fs.promises.unlink(this.segment.offsetIndexFile).catch(() => {}),
      fs.promises.unlink(this.segment.timestampIndexFile).catch(() => {}),
    ]);
    this.segment.metadata.state = 'DELETED';
    this.segment.metadata.deletedAt = Date.now();
  }

  /**
   * Get segment metadata
   */
  getMetadata(): SegmentMetadata {
    return this.segment.metadata;
  }

  /**
   * Get segment info
   */
  getSegment(): LogSegment {
    return this.segment;
  }
}
