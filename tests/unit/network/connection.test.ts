/**
 * Connection Unit Tests
 * Tests single connection lifecycle, state management, and metrics
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, Socket } from 'node:net';
import { Connection } from '../../../src/network/connection.js';

test('Connection - Lifecycle and state', async (t) => {
  await t.test('initial state is OPEN', async () => {
    // Create a mock socket
    const server = createServer();
    let socket: Socket | undefined;

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        // Connect to trigger connection
        const client = new Socket();
        client.connect(server.address() as any, () => {
          socket = client;
          resolve();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);
        assert.strictEqual(conn.getState(), 'OPEN');
      });
    });

    server.close();
    socket?.destroy();
  });

  await t.test('getId returns unique connection id', async () => {
    const server = createServer();
    const ids: string[] = [];

    await new Promise<void>((resolve) => {
      let count = 0;
      server.listen(0, '127.0.0.1', () => {
        for (let i = 0; i < 2; i++) {
          const client = new Socket();
          client.connect(server.address() as any, () => {
            client.destroy();
          });
        }
        setTimeout(resolve, 100);
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);
        ids.push(conn.getId());
        count++;

        s.on('end', () => {
          if (count === 2) {
            assert.notStrictEqual(ids[0], ids[1]);
            server.close();
          }
        });

        s.destroy();
      });
    });
  });

  await t.test('connection ID format', async () => {
    const server = createServer();

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = new Socket();
        client.connect(server.address() as any, () => {
          client.destroy();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);
        const id = conn.getId();

        // ID should start with 'conn-'
        assert(id.startsWith('conn-'));

        // Should contain hex digits
        assert(/^conn-[0-9a-f-]+$/.test(id));

        s.destroy();
        server.close();
        resolve();
      });
    });
  });
});

test('Connection - Metrics tracking', async (t) => {
  await t.test('initial metrics are zero', async () => {
    const server = createServer();

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = new Socket();
        client.connect(server.address() as any, () => {
          client.destroy();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);

        assert.strictEqual(conn.getBytesReceived(), 0);
        assert.strictEqual(conn.getBytesSent(), 0);
        assert.strictEqual(conn.getRequestCount(), 0);

        s.destroy();
        server.close();
        resolve();
      });
    });
  });

  await t.test('metrics can be recorded', async () => {
    const server = createServer();

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = new Socket();
        client.connect(server.address() as any, () => {
          client.destroy();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);

        conn.recordBytesReceived(100);
        assert.strictEqual(conn.getBytesReceived(), 100);

        conn.recordBytesSent(50);
        assert.strictEqual(conn.getBytesSent(), 50);

        conn.recordRequest();
        assert.strictEqual(conn.getRequestCount(), 1);

        conn.recordRequest();
        assert.strictEqual(conn.getRequestCount(), 2);

        s.destroy();
        server.close();
        resolve();
      });
    });
  });

  await t.test('duration and idle time calculations', async () => {
    const server = createServer();

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = new Socket();
        client.connect(server.address() as any, () => {
          client.destroy();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);

        const createdAt = conn.getCreatedAt();
        assert(createdAt instanceof Date);

        // Duration should be small (just created)
        const duration = conn.getDurationMs();
        assert(duration >= 0);
        assert(duration < 100);

        // Idle time should be small too
        const idle = conn.getIdleTimeMs();
        assert(idle >= 0);
        assert(idle < 100);

        s.destroy();
        server.close();
        resolve();
      });
    });
  });
});

test('Connection - Remote address info', async (t) => {
  await t.test('gets remote address and port', async () => {
    const server = createServer();

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = new Socket();
        client.connect(server.address() as any, () => {
          client.destroy();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);

        const addr = conn.getRemoteAddress();
        assert(addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1');

        const port = conn.getRemotePort();
        assert(typeof port === 'number');
        assert(port > 0);

        s.destroy();
        server.close();
        resolve();
      });
    });
  });
});

test('Connection - State transitions', async (t) => {
  await t.test('isOpen returns true when OPEN', async () => {
    const server = createServer();

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = new Socket();
        client.connect(server.address() as any, () => {
          client.destroy();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);
        assert.strictEqual(conn.isOpen(), true);

        s.destroy();
        server.close();
        resolve();
      });
    });
  });

  await t.test('write returns boolean for backpressure', async () => {
    const server = createServer();

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = new Socket();
        client.connect(server.address() as any, () => {
          // Write small data
          client.write(Buffer.from([1, 2, 3]));
          client.destroy();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);

        // Small write should succeed
        const result = conn.write(Buffer.from([1, 2, 3]));
        assert.strictEqual(typeof result, 'boolean');

        s.destroy();
        server.close();
        resolve();
      });
    });
  });
});

test('Connection - Summary', async (t) => {
  await t.test('getSummary includes all metrics', async () => {
    const server = createServer();

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const client = new Socket();
        client.connect(server.address() as any, () => {
          client.destroy();
        });
      });

      server.on('connection', (s) => {
        const conn = new Connection(s);

        conn.recordBytesReceived(100);
        conn.recordBytesSent(50);
        conn.recordRequest();

        const summary = conn.getSummary();

        assert.strictEqual(summary.id, conn.getId());
        assert.strictEqual(summary.state, 'OPEN');
        assert.strictEqual(summary.bytesReceived, 100);
        assert.strictEqual(summary.bytesSent, 50);
        assert.strictEqual(summary.requestCount, 1);
        assert(typeof summary.durationMs === 'number');
        assert(typeof summary.idleTimeMs === 'number');

        s.destroy();
        server.close();
        resolve();
      });
    });
  });
});
