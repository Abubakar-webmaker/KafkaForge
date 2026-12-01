/**
 * BinaryWriter Unit Tests
 * Tests all write methods, buffer growth, and edge cases
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BinaryWriter } from '../../../src/protocol/writer.js';
import { InvalidIntegerError, InvalidStringError } from '../../../src/protocol/protocol-errors.js';

test('BinaryWriter - Integer types', async (t) => {
  await t.test('writeInt8 and readback', () => {
    const writer = new BinaryWriter(10);
    writer.writeInt8(127);
    writer.writeInt8(-128);
    writer.writeInt8(0);

    const buf = writer.getBuffer();
    assert.strictEqual(buf[0], 127);
    assert.strictEqual(buf[1], 128); // -128 as unsigned
    assert.strictEqual(buf[2], 0);
  });

  await t.test('writeUint8', () => {
    const writer = new BinaryWriter(10);
    writer.writeUint8(0);
    writer.writeUint8(255);
    writer.writeUint8(128);

    const buf = writer.getBuffer();
    assert.strictEqual(buf[0], 0);
    assert.strictEqual(buf[1], 255);
    assert.strictEqual(buf[2], 128);
  });

  await t.test('writeInt16 big-endian', () => {
    const writer = new BinaryWriter(10);
    writer.writeInt16(0);
    writer.writeInt16(32767);
    writer.writeInt16(-32768);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readInt16BE(0), 0);
    assert.strictEqual(buf.readInt16BE(2), 32767);
    assert.strictEqual(buf.readInt16BE(4), -32768);
  });

  await t.test('writeUint16 big-endian', () => {
    const writer = new BinaryWriter(10);
    writer.writeUint16(0);
    writer.writeUint16(65535);
    writer.writeUint16(32768);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readUint16BE(0), 0);
    assert.strictEqual(buf.readUint16BE(2), 65535);
    assert.strictEqual(buf.readUint16BE(4), 32768);
  });

  await t.test('writeInt32 big-endian', () => {
    const writer = new BinaryWriter(20);
    writer.writeInt32(0);
    writer.writeInt32(2147483647);
    writer.writeInt32(-2147483648);
    writer.writeInt32(-1);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readInt32BE(0), 0);
    assert.strictEqual(buf.readInt32BE(4), 2147483647);
    assert.strictEqual(buf.readInt32BE(8), -2147483648);
    assert.strictEqual(buf.readInt32BE(12), -1);
  });

  await t.test('writeUint32 big-endian', () => {
    const writer = new BinaryWriter(20);
    writer.writeUint32(0);
    writer.writeUint32(4294967295);
    writer.writeUint32(2147483648);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readUint32BE(0), 0);
    assert.strictEqual(buf.readUint32BE(4), 4294967295);
    assert.strictEqual(buf.readUint32BE(8), 2147483648);
  });

  await t.test('writeInt64 with bigint', () => {
    const writer = new BinaryWriter(30);
    writer.writeInt64(0n);
    writer.writeInt64(9223372036854775807n);
    writer.writeInt64(-1n);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readBigInt64BE(0), 0n);
    assert.strictEqual(buf.readBigInt64BE(8), 9223372036854775807n);
    assert.strictEqual(buf.readBigInt64BE(16), -1n);
  });

  await t.test('writeUint64 with bigint', () => {
    const writer = new BinaryWriter(30);
    writer.writeUint64(0n);
    writer.writeUint64(18446744073709551615n);
    writer.writeUint64(9223372036854775807n);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readBigUInt64BE(0), 0n);
    assert.strictEqual(buf.readBigUInt64BE(8), 18446744073709551615n);
    assert.strictEqual(buf.readBigUInt64BE(16), 9223372036854775807n);
  });
});

test('BinaryWriter - Boolean and bytes', async (t) => {
  await t.test('writeBoolean - true and false', () => {
    const writer = new BinaryWriter(10);
    writer.writeBoolean(true);
    writer.writeBoolean(false);
    writer.writeBoolean(true);

    const buf = writer.getBuffer();
    assert.strictEqual(buf[0], 1);
    assert.strictEqual(buf[1], 0);
    assert.strictEqual(buf[2], 1);
  });

  await t.test('writeBytes - copies data', () => {
    const writer = new BinaryWriter(10);
    const data = Buffer.from([0x01, 0x02, 0x03]);
    writer.writeBytes(data);

    const buf = writer.getBuffer();
    assert.deepStrictEqual(buf.subarray(0, 3), data);
  });

  await t.test('writeBytes - with Uint8Array', () => {
    const writer = new BinaryWriter(10);
    const data = new Uint8Array([0xaa, 0xbb, 0xcc]);
    writer.writeBytes(data);

    const buf = writer.getBuffer();
    assert.strictEqual(buf[0], 0xaa);
    assert.strictEqual(buf[1], 0xbb);
    assert.strictEqual(buf[2], 0xcc);
  });
});

test('BinaryWriter - Strings', async (t) => {
  await t.test('writeString - simple ASCII', () => {
    const writer = new BinaryWriter(20);
    writer.writeString('hello');

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readInt16BE(0), 5); // length
    assert.strictEqual(buf.toString('utf8', 2, 7), 'hello');
  });

  await t.test('writeString - UTF-8 multibyte', () => {
    const writer = new BinaryWriter(50);
    writer.writeString('你好');

    const buf = writer.getBuffer();
    const length = buf.readInt16BE(0);
    assert.strictEqual(length, 6); // 2 Chinese chars = 6 bytes
    assert.strictEqual(buf.toString('utf8', 2, 2 + length), '你好');
  });

  await t.test('writeString - null', () => {
    const writer = new BinaryWriter(10);
    writer.writeString(null);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readInt16BE(0), -1);
  });

  await t.test('writeString - empty string', () => {
    const writer = new BinaryWriter(10);
    writer.writeString('');

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readInt16BE(0), 0);
  });

  await t.test('writeStringArray - multiple strings', () => {
    const writer = new BinaryWriter(50);
    writer.writeStringArray(['hello', 'world']);

    const buf = writer.getBuffer();
    let offset = 0;

    const count = buf.readInt32BE(offset);
    assert.strictEqual(count, 2);
    offset += 4;

    const len1 = buf.readInt16BE(offset);
    assert.strictEqual(len1, 5);
    offset += 2;
    assert.strictEqual(buf.toString('utf8', offset, offset + 5), 'hello');
    offset += 5;

    const len2 = buf.readInt16BE(offset);
    assert.strictEqual(len2, 5);
    offset += 2;
    assert.strictEqual(buf.toString('utf8', offset, offset + 5), 'world');
  });

  await t.test('writeStringArray - empty array', () => {
    const writer = new BinaryWriter(10);
    writer.writeStringArray([]);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readInt32BE(0), 0);
  });

  await t.test('writeStringArray - with null strings', () => {
    const writer = new BinaryWriter(50);
    writer.writeStringArray(['hello', null, 'world']);

    const buf = writer.getBuffer();
    let offset = 0;

    const count = buf.readInt32BE(offset);
    assert.strictEqual(count, 3);
    offset += 4;

    // First string
    offset += 2 + 5;

    // Null string
    assert.strictEqual(buf.readInt16BE(offset), -1);
    offset += 2;

    // Third string
    offset += 2 + 5;
  });
});

test('BinaryWriter - Buffer growth', async (t) => {
  await t.test('automatically grows when capacity exceeded', () => {
    const writer = new BinaryWriter(5); // Start small
    for (let i = 0; i < 100; i++) {
      writer.writeInt32(i);
    }

    const buf = writer.getBuffer();
    assert(buf.length >= 400); // At least 100 * 4 bytes
  });

  await t.test('writes correct data after growth', () => {
    const writer = new BinaryWriter(1); // Force growth immediately
    writer.writeInt32(0x12345678);
    writer.writeUint16(0xabcd);

    const buf = writer.getBuffer();
    assert.strictEqual(buf.readInt32BE(0), 0x12345678);
    assert.strictEqual(buf.readUint16BE(4), 0xabcd);
  });

  await t.test('reset clears position', () => {
    const writer = new BinaryWriter(100);
    writer.writeInt32(999);
    writer.writeInt16(888);

    assert(writer.getBuffer().length > 0);

    writer.reset();
    assert.strictEqual(writer.getBuffer().length, 0);
  });
});

test('BinaryWriter - Integer range validation', async (t) => {
  await t.test('throws on int8 overflow', () => {
    const writer = new BinaryWriter(10);
    assert.throws(
      () => writer.writeInt8(128),
      (err: any) => err instanceof InvalidIntegerError
    );
  });

  await t.test('throws on int8 underflow', () => {
    const writer = new BinaryWriter(10);
    assert.throws(
      () => writer.writeInt8(-129),
      (err: any) => err instanceof InvalidIntegerError
    );
  });

  await t.test('throws on uint16 overflow', () => {
    const writer = new BinaryWriter(10);
    assert.throws(
      () => writer.writeUint16(65536),
      (err: any) => err instanceof InvalidIntegerError
    );
  });

  await t.test('throws on int64 overflow with bigint', () => {
    const writer = new BinaryWriter(50);
    const tooLarge = 9223372036854775807n + 1n;

    assert.throws(
      () => writer.writeInt64(tooLarge),
      (err: any) => err instanceof InvalidIntegerError
    );
  });
});

test('BinaryWriter - Complex scenarios', async (t) => {
  await t.test('writes Kafka-style request header', () => {
    const writer = new BinaryWriter(100);
    writer.writeInt16(18); // API_VERSIONS
    writer.writeInt16(0); // version
    writer.writeInt32(1); // correlation_id
    writer.writeString('client-1');

    const buf = writer.getBuffer();
    let offset = 0;

    assert.strictEqual(buf.readInt16BE(offset), 18);
    offset += 2;
    assert.strictEqual(buf.readInt16BE(offset), 0);
    offset += 2;
    assert.strictEqual(buf.readInt32BE(offset), 1);
    offset += 4;
    assert.strictEqual(buf.readInt16BE(offset), 8); // length
    offset += 2;
    assert.strictEqual(buf.toString('utf8', offset, offset + 8), 'client-1');
  });

  await t.test('mixed write operations', () => {
    const writer = new BinaryWriter(50);
    writer.writeInt16(100);
    writer.writeBoolean(true);
    writer.writeString('test');
    writer.writeInt32(999);

    const buf = writer.getBuffer();
    assert(buf.length > 0);

    // Verify can read it back
    let offset = 0;
    assert.strictEqual(buf.readInt16BE(offset), 100);
  });
});
