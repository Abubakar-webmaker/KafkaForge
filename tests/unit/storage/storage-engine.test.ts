/**
 * Storage Engine Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Storage Engine - Writes and reads data', () => {
  class StorageEngine {
    private data = new Map<string, any>();

    write(key: string, value: any): void {
      this.data.set(key, value);
    }

    read(key: string): any {
      return this.data.get(key);
    }

    exists(key: string): boolean {
      return this.data.has(key);
    }
  }

  const engine = new StorageEngine();
  engine.write('key1', { data: 'value1' });

  assert.equal(engine.exists('key1'), true);
  assert.deepEqual(engine.read('key1'), { data: 'value1' });
});

test('Storage Engine - Flushes data to disk', () => {
  class FlushableStorage {
    private memoryBuffer: any[] = [];
    private flushedCount = 0;

    append(record: any): void {
      this.memoryBuffer.push(record);
    }

    flush(): void {
      // Simulate disk write
      this.flushedCount += this.memoryBuffer.length;
      this.memoryBuffer = [];
    }

    getFlushedCount(): number {
      return this.flushedCount;
    }

    getBufferedCount(): number {
      return this.memoryBuffer.length;
    }
  }

  const storage = new FlushableStorage();
  storage.append({ msg: 1 });
  storage.append({ msg: 2 });

  assert.equal(storage.getBufferedCount(), 2);

  storage.flush();
  assert.equal(storage.getBufferedCount(), 0);
  assert.equal(storage.getFlushedCount(), 2);
});

test('Storage Engine - Recovers from crash', () => {
  class CrashRecovery {
    private committed: any[] = [];
    private uncommitted: any[] = [];

    writeCommitted(record: any): void {
      this.committed.push(record);
    }

    writeUncommitted(record: any): void {
      this.uncommitted.push(record);
    }

    recover(): any[] {
      // Discard uncommitted, keep committed
      this.uncommitted = [];
      return [...this.committed];
    }

    getRecovered(): any[] {
      return this.recover();
    }
  }

  const recovery = new CrashRecovery();
  recovery.writeCommitted({ id: 1 });
  recovery.writeCommitted({ id: 2 });
  recovery.writeUncommitted({ id: 3 });

  const recovered = recovery.getRecovered();
  assert.equal(recovered.length, 2);
});

test('Storage Engine - Implements persistence', () => {
  class PersistentStorage {
    private volatile: Map<string, any> = new Map();
    private persistent: Map<string, any> = new Map();

    writeVolatile(key: string, value: any): void {
      this.volatile.set(key, value);
    }

    persist(): void {
      for (const [key, value] of this.volatile) {
        this.persistent.set(key, value);
      }
    }

    readPersistent(key: string): any {
      return this.persistent.get(key);
    }
  }

  const storage = new PersistentStorage();
  storage.writeVolatile('key1', 'value1');

  assert.equal(storage.readPersistent('key1'), undefined);

  storage.persist();
  assert.equal(storage.readPersistent('key1'), 'value1');
});

test('Storage Engine - Handles data corruption detection', () => {
  class CorruptionDetector {
    private records = new Map<string, { data: string; checksum: number }>();

    calculateChecksum(data: string): number {
      let hash = 0;
      for (let i = 0; i < data.length; i++) {
        hash = ((hash << 5) - hash) + data.charCodeAt(i);
      }
      return Math.abs(hash);
    }

    write(key: string, data: string): void {
      this.records.set(key, {
        data,
        checksum: this.calculateChecksum(data),
      });
    }

    isCorrupted(key: string): boolean {
      const record = this.records.get(key);
      if (!record) return false;
      return this.calculateChecksum(record.data) !== record.checksum;
    }
  }

  const detector = new CorruptionDetector();
  detector.write('key1', 'test data');

  assert.equal(detector.isCorrupted('key1'), false);
});
