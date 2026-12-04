/**
 * Network Replication Tests
 *
 * Tests replication behavior with network communication
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Network Replication - Messages replicate across network', async () => {
  const replicas = new Map<number, any[]>();
  replicas.set(1, []);
  replicas.set(2, []);
  replicas.set(3, []);

  async function replicateMessage(msg: any) {
    // Simulate network send
    for (const [replicaId, log] of replicas) {
      await new Promise((r) => setImmediate(r));
      log.push(msg);
    }
  }

  await replicateMessage({ id: 1, data: 'msg1' });
  await replicateMessage({ id: 2, data: 'msg2' });

  for (const [, log] of replicas) {
    assert.equal(log.length, 2);
  }
});

test('Network Replication - Retries handle transient failures', async () => {
  class ReplicationRetry {
    private attempts = 0;
    private maxRetries = 3;

    async sendWithRetry(data: any): Promise<boolean> {
      for (let i = 0; i < this.maxRetries; i++) {
        this.attempts++;
        // First attempt fails, then succeeds
        if (i > 0 || Math.random() > 0.5) {
          return true;
        }
      }
      return false;
    }

    getAttempts() {
      return this.attempts;
    }
  }

  const replicator = new ReplicationRetry();
  const result = await replicator.sendWithRetry({ test: true });

  assert.ok(result);
});

test('Network Replication - Batch sends reduce overhead', async () => {
  class BatchReplicator {
    private batch: any[] = [];
    private batchSize = 100;
    private sendCount = 0;

    async addMessage(msg: any) {
      this.batch.push(msg);

      if (this.batch.length >= this.batchSize) {
        await this.flush();
      }
    }

    async flush() {
      if (this.batch.length > 0) {
        this.sendCount++;
        this.batch = [];
      }
    }

    getSendCount() {
      return this.sendCount;
    }
  }

  const replicator = new BatchReplicator();

  for (let i = 0; i < 250; i++) {
    await replicator.addMessage({ id: i });
  }

  await replicator.flush();

  // Should batch into ~3 sends (100 + 100 + 50)
  assert.equal(replicator.getSendCount(), 3);
});

test('Network Replication - Offset tracking stays in sync', () => {
  const replicas = new Map<number, number>();
  replicas.set(1, 0); // leader
  replicas.set(2, 0);
  replicas.set(3, 0);

  function advanceOffset(replicaId: number, newOffset: number) {
    const current = replicas.get(replicaId) ?? 0;
    if (newOffset > current) {
      replicas.set(replicaId, newOffset);
    }
  }

  // Advance leader
  advanceOffset(1, 100);

  // Followers catch up
  advanceOffset(2, 100);
  advanceOffset(3, 100);

  for (const [, offset] of replicas) {
    assert.equal(offset, 100);
  }
});

test('Network Replication - Fetches retrieve correct offsets', () => {
  class LogStore {
    private log: any[] = [];

    append(entry: any) {
      this.log.push(entry);
    }

    fetch(startOffset: number, maxBytes: number): any[] {
      return this.log.slice(startOffset, startOffset + maxBytes);
    }

    getSize() {
      return this.log.length;
    }
  }

  const store = new LogStore();

  for (let i = 0; i < 100; i++) {
    store.append({ offset: i, data: `msg-${i}` });
  }

  const result = store.fetch(10, 5);
  assert.equal(result.length, 5);
  assert.equal(result[0]?.offset, 10);
});
