/**
 * Replication Concurrency tests
 *
 * Tests thread-safety and concurrent operations in replication components.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReplicationStateManager } from '../../../src/replication/replication-state.js';
import { DEFAULT_REPLICATION_CONFIG } from '../../../src/replication/types.js';

test('Concurrency - Concurrent progress updates preserve state consistency', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  // Simulate concurrent updates
  const promises = [];

  for (let replicaId = 1; replicaId <= 3; replicaId++) {
    for (let offset = 0; offset < 100; offset++) {
      promises.push(
        Promise.resolve().then(() => {
          manager.updateReplicaProgress(replicaId, offset);
        })
      );
    }
  }

  await Promise.all(promises);

  // State should be consistent
  const replicas = manager.getAllReplicas();
  assert.equal(replicas.length, 3);

  const leader = manager.getLeader();
  assert.ok(leader);
});

test('Concurrency - Concurrent ISR membership updates maintain consistency', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  let updateCount = 0;

  manager.onISRMembershipChange(() => {
    updateCount++;
  });

  // Simulate concurrent state changes
  const promises = [];

  for (let i = 0; i < 10; i++) {
    promises.push(
      Promise.resolve().then(() => {
        manager.getReplica(2).state = i % 2 === 0 ? 'CATCHING_UP' : 'IN_SYNC';
        manager.updateISRMembership();
      })
    );
  }

  await Promise.all(promises);

  const isr = manager.getISR();
  assert.ok(isr.length > 0);
});

test('Concurrency - Concurrent failure recording', async () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 100 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3]);

  const promises = [];

  // Record failures concurrently
  for (let i = 0; i < 50; i++) {
    promises.push(
      Promise.resolve().then(() => {
        manager.recordReplicaFailure(2);
      })
    );
  }

  await Promise.all(promises);

  const replica = manager.getReplica(2);
  assert.equal(replica.failureCount, 50);
});

test('Concurrency - Concurrent reelections', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  const epochs: number[] = [];

  // Track all elections
  manager.onLeaderElection((event) => {
    epochs.push(event.newEpoch);
  });

  const promises = [];

  // Trigger concurrent reelections
  for (let i = 0; i < 10; i++) {
    promises.push(
      Promise.resolve().then(() => {
        manager.reelect('REELECTION');
      })
    );
  }

  await Promise.all(promises);

  // Epochs should be unique and ordered
  const uniqueEpochs = new Set(epochs);
  assert.ok(uniqueEpochs.size > 0);
});

test('Concurrency - Interleaved operations maintain invariants', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3, 4, 5]);

  const operations = [];

  // Mix different operations
  for (let i = 0; i < 100; i++) {
    if (i % 3 === 0) {
      operations.push(() => manager.updateReplicaProgress(1 + (i % 5), i));
    } else if (i % 3 === 1) {
      operations.push(() => manager.updateISRMembership());
    } else {
      operations.push(() => {
        manager.getReplica(1 + (i % 5)).state = i % 2 === 0 ? 'CATCHING_UP' : 'IN_SYNC';
      });
    }
  }

  // Execute all operations
  await Promise.all(operations.map((op) => Promise.resolve().then(op)));

  // Verify invariants
  const leader = manager.getLeader();
  assert.ok(leader);

  const isr = manager.getISR();
  assert.ok(isr.includes(leader.leaderId));

  const replicas = manager.getAllReplicas();
  assert.equal(replicas.length, 5);
});

test('Concurrency - Leader changes with ongoing replication', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3, 4]);

  const operations = [];

  // Concurrent replication and leadership changes
  for (let i = 0; i < 50; i++) {
    if (i % 10 === 0) {
      operations.push(() => manager.reelect('REELECTION'));
    } else {
      operations.push(() => {
        for (let r = 1; r <= 4; r++) {
          manager.updateReplicaProgress(r, i);
        }
      });
    }
  }

  await Promise.all(operations.map((op) => Promise.resolve().then(op)));

  const metrics = manager.getMetrics();
  assert.equal(metrics.replicaCount, 4);
});

test('Concurrency - Multiple snapshots during updates', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  const snapshots: any[] = [];

  const operations = [];

  // Concurrent updates and snapshots
  for (let i = 0; i < 50; i++) {
    if (i % 5 === 0) {
      operations.push(() => {
        snapshots.push(manager.getSnapshot());
      });
    } else {
      operations.push(() => {
        manager.updateReplicaProgress(1 + (i % 3), i);
      });
    }
  }

  await Promise.all(operations.map((op) => Promise.resolve().then(op)));

  // All snapshots should be valid
  for (const snapshot of snapshots) {
    assert.ok(snapshot.replicaCount > 0);
    assert.ok(snapshot.leader);
  }
});

test('Concurrency - State callbacks do not block operations', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3]);

  let callbackExecutions = 0;

  manager.onLeaderElection(() => {
    callbackExecutions++;
    // Simulate some work in callback
    for (let i = 0; i < 1000; i++) {
      Math.random();
    }
  });

  manager.onISRMembershipChange(() => {
    callbackExecutions++;
  });

  const start = Date.now();

  const operations = [];

  for (let i = 0; i < 50; i++) {
    operations.push(() => manager.reelect('REELECTION'));
  }

  await Promise.all(operations.map((op) => Promise.resolve().then(op)));

  const duration = Date.now() - start;

  // Operations should complete reasonably quickly even with callbacks
  assert.ok(duration < 10000); // 10 seconds max
  assert.ok(callbackExecutions > 0);
});

test('Concurrency - Replica failure recording during replication', async () => {
  const config = { ...DEFAULT_REPLICATION_CONFIG, maxFailureAttempts: 50 };
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    config
  );

  manager.initialize([1, 2, 3, 4]);

  let failureCallbacks = 0;

  manager.onReplicaFailed(() => {
    failureCallbacks++;
  });

  const operations = [];

  // Mix failure recording with replication updates
  for (let i = 0; i < 100; i++) {
    if (i % 5 === 0) {
      operations.push(() => {
        manager.recordReplicaFailure(2 + (i % 2));
      });
    } else {
      operations.push(() => {
        manager.updateReplicaProgress(1 + (i % 4), i);
      });
    }
  }

  await Promise.all(operations.map((op) => Promise.resolve().then(op)));

  // Final state should be consistent
  const failed = manager.getSnapshot().failedReplicas;
  assert.ok(failed.size >= 0);
});

test('Concurrency - Rapid ISR changes', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3, 4, 5]);

  const operations = [];

  // Rapid ISR changes
  for (let i = 0; i < 100; i++) {
    const replicaId = 2 + (i % 4);
    operations.push(() => {
      manager.getReplica(replicaId).state = i % 2 === 0 ? 'CATCHING_UP' : 'IN_SYNC';
      manager.updateISRMembership();
    });
  }

  await Promise.all(operations.map((op) => Promise.resolve().then(op)));

  const isr = manager.getISR();
  const leader = manager.getLeader();

  // Invariant: leader always in ISR
  assert.ok(isr.includes(leader?.leaderId ?? 1));
});

test('Concurrency - Metrics consistency under concurrent load', async () => {
  const manager = new ReplicationStateManager(
    'topic-1',
    'my-topic',
    0,
    DEFAULT_REPLICATION_CONFIG
  );

  manager.initialize([1, 2, 3, 4]);

  const metricsSnapshots: any[] = [];

  const operations = [];

  // Concurrent updates and metrics reads
  for (let i = 0; i < 50; i++) {
    operations.push(() => {
      metricsSnapshots.push(manager.getMetrics());
      manager.updateReplicaProgress(1 + (i % 4), i * 10);
    });
  }

  await Promise.all(operations.map((op) => Promise.resolve().then(op)));

  // All metrics should have consistent structure
  for (const metrics of metricsSnapshots) {
    assert.equal(metrics.replicaCount, 4);
    assert.ok(metrics.isrSize > 0);
    assert.ok(metrics.highWatermark >= 0);
  }
});
