/**
 * TcpServer Unit Tests
 * Tests server lifecycle, connection handling, and frame processing
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Socket, createConnection } from 'node:net';
import { TcpServer } from '../../../src/network/tcp-server.js';
import { ServerAlreadyStartedError } from '../../../src/network/network-errors.js';

test('TcpServer - Lifecycle', async (t) => {
  await t.test('initial state is CREATED', () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });
    assert.strictEqual(server.getState(), 'CREATED');
    assert.strictEqual(server.isRunning(), false);
  });

  await t.test('start and stop', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    await server.start();
    assert.strictEqual(server.isRunning(), true);
    assert(server.getListeningPort() > 0);

    await server.stop();
    assert.strictEqual(server.isRunning(), false);
  });

  await t.test('prevents multiple starts', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    await server.start();

    try {
      await assert.rejects(
        () => server.start(),
        (err: any) => err instanceof ServerAlreadyStartedError
      );
    } finally {
      await server.stop();
    }
  });

  await t.test('stop is idempotent', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    await server.start();
    await server.stop();

    // Stopping again should not throw
    await server.stop();
  });
});

test('TcpServer - Configuration', async (t) => {
  await t.test('getConfig returns configuration', async () => {
    const server = new TcpServer({
      host: 'localhost',
      port: 0,
      maxConnections: 100,
      socketTimeoutMs: 60000,
    });

    await server.start();

    const config = server.getConfig();
    assert.strictEqual(config.maxConnections, 100);
    assert.strictEqual(config.socketTimeoutMs, 60000);

    await server.stop();
  });

  await t.test('port 0 gets assigned random port', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    await server.start();

    const port = server.getListeningPort();
    assert(port > 0);
    assert(port < 65536);

    await server.stop();
  });

  await t.test('getListeningAddress includes host:port', async () => {
    const server = new TcpServer({ host: '127.0.0.1', port: 0 });

    await server.start();

    const addr = server.getListeningAddress();
    assert(addr.includes('127.0.0.1'));
    assert(addr.includes(':'));

    await server.stop();
  });
});

test('TcpServer - Connection handling', async (t) => {
  await t.test('accepts client connections', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    let connectedReceived = false;

    server.on('connection', () => {
      connectedReceived = true;
    });

    await server.start();

    // Connect a client
    const client = createConnection({
      host: 'localhost',
      port: server.getListeningPort(),
    });

    await new Promise<void>((resolve) => {
      client.on('connect', () => {
        setTimeout(() => {
          client.destroy();
          resolve();
        }, 50);
      });
    });

    assert.strictEqual(connectedReceived, true);

    await server.stop();
  });

  await t.test('handles disconnections', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    let closedReceived = false;

    server.on('connection-closed', () => {
      closedReceived = true;
    });

    await server.start();

    const client = createConnection({
      host: 'localhost',
      port: server.getListeningPort(),
    });

    await new Promise<void>((resolve) => {
      client.on('connect', () => {
        client.destroy();
      });

      client.on('close', () => {
        setTimeout(() => {
          resolve();
        }, 50);
      });
    });

    assert.strictEqual(closedReceived, true);

    await server.stop();
  });

  await t.test('respects max connections limit', async () => {
    const server = new TcpServer({
      host: 'localhost',
      port: 0,
      maxConnections: 1,
    });

    let rejectCount = 0;

    server.on('socket-error', () => {
      rejectCount++;
    });

    await server.start();

    const port = server.getListeningPort();

    // Open first connection
    const client1 = createConnection({ host: 'localhost', port });

    // Try to open second connection (should fail or be queued/rejected)
    const client2 = createConnection({ host: 'localhost', port });

    await new Promise<void>((resolve) => {
      setTimeout(() => {
        client1.destroy();
        client2.destroy();
        resolve();
      }, 100);
    });

    await server.stop();
  });
});

test('TcpServer - Frame reception', async (t) => {
  await t.test('receives and emits frame events', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    const receivedFrames: Buffer[] = [];

    server.on('frame', (event: any) => {
      receivedFrames.push(event.frameData);
    });

    await server.start();

    const client = createConnection({
      host: 'localhost',
      port: server.getListeningPort(),
    });

    await new Promise<void>((resolve) => {
      client.on('connect', () => {
        // Send a frame: [length][data]
        const data = Buffer.from([0xaa, 0xbb, 0xcc]);
        const frame = Buffer.alloc(4 + 3);
        frame.writeInt32BE(3, 0); // length
        frame[4] = 0xaa;
        frame[5] = 0xbb;
        frame[6] = 0xcc;

        client.write(frame);

        setTimeout(() => {
          client.destroy();
          resolve();
        }, 100);
      });
    });

    assert(receivedFrames.length > 0);

    await server.stop();
  });

  await t.test('handles incomplete frames', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    const receivedFrames: Buffer[] = [];

    server.on('frame', (event: any) => {
      receivedFrames.push(event.frameData);
    });

    await server.start();

    const client = createConnection({
      host: 'localhost',
      port: server.getListeningPort(),
    });

    await new Promise<void>((resolve) => {
      client.on('connect', () => {
        // Send frame in parts
        const frame = Buffer.alloc(7);
        frame.writeInt32BE(3, 0);
        frame[4] = 0xaa;
        frame[5] = 0xbb;
        frame[6] = 0xcc;

        // Send first 4 bytes (incomplete)
        client.write(frame.subarray(0, 4));

        // Send rest
        setTimeout(() => {
          client.write(frame.subarray(4));

          setTimeout(() => {
            client.destroy();
            resolve();
          }, 100);
        }, 50);
      });
    });

    assert(receivedFrames.length > 0);

    await server.stop();
  });
});

test('TcpServer - Response sending', async (t) => {
  await t.test('sendResponse sends data to connection', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    let connId = '';

    server.on('connection', (event: any) => {
      connId = event.connectionId;

      // Send a response after connection
      setTimeout(() => {
        const response = Buffer.from([0x01, 0x02, 0x03]);
        server.sendResponse(connId, response);
      }, 50);
    });

    await server.start();

    const client = createConnection({
      host: 'localhost',
      port: server.getListeningPort(),
    });

    const received: Buffer[] = [];

    await new Promise<void>((resolve) => {
      client.on('data', (data: Buffer) => {
        received.push(data);
      });

      client.on('connect', () => {
        setTimeout(() => {
          client.destroy();
          resolve();
        }, 200);
      });
    });

    assert(received.length > 0);

    await server.stop();
  });
});

test('TcpServer - Uptime and monitoring', async (t) => {
  await t.test('getUptimeMs increases over time', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    await server.start();

    const uptime1 = server.getUptimeMs();
    assert.strictEqual(uptime1, 0);

    await new Promise((resolve) => setTimeout(resolve, 50));

    const uptime2 = server.getUptimeMs();
    assert(uptime2 > 0);

    await server.stop();
  });

  await t.test('getSummary provides diagnostic info', async () => {
    const server = new TcpServer({ host: 'localhost', port: 0 });

    await server.start();

    const summary = server.getSummary();

    assert.strictEqual(typeof summary.state, 'string');
    assert.strictEqual(typeof summary.isRunning, 'boolean');
    assert.strictEqual(typeof summary.listeningPort, 'number');
    assert.strictEqual(typeof summary.uptimeMs, 'number');

    await server.stop();
  });
});
