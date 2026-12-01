/**
 * BinaryReader Unit Tests
 * Tests all read methods, edge cases, and error handling
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BinaryReader } from '../../../src/protocol/reader.js';
import {
  BufferBoundsError,
  InvalidIntegerError,
  InvalidStringError,
} from '../../../src/protocol/protocol-errors.js';

test('BinaryReader - Basic integer types', async (t) => {
  await t.test('readInt8 - positive and negative', () => {
    const buf = Buffer.from([0x7f, 0x80, 0x00, 0xff]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readInt8(), 127);
    assert.strictEqual(reader.readInt8(), -128);
    assert.strictEqual(reader.readInt8(), 0);
    assert.strictEqual(reader.readInt8(), -1);
  });

  await t.test('readUint8 - unsigned values', () => {
    const buf = Buffer.from([0x00, 0x7f, 0x80, 0xff]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readUint8(), 0);
    assert.strictEqual(reader.readUint8(), 127);
    assert.strictEqual(reader.readUint8(), 128);
    assert.strictEqual(reader.readUint8(), 255);
  });

  await t.test('readInt16 - big-endian', () => {
    const buf = Buffer.from([0x00, 0x00, 0x7f, 0xff, 0x80, 0x00, 0xff, 0xff]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readInt16(), 0);
    assert.strictEqual(reader.readInt16(), 32767);
    assert.strictEqual(reader.readInt16(), -32768);
    assert.strictEqual(reader.readInt16(), -1);
  });

  await t.test('readUint16 - big-endian', () => {
    const buf = Buffer.from([0x00, 0x00, 0x7f, 0xff, 0x80, 0x00, 0xff, 0xff]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readUint16(), 0);
    assert.strictEqual(reader.readUint16(), 32767);
    assert.strictEqual(reader.readUint16(), 32768);
    assert.strictEqual(reader.readUint16(), 65535);
  });

  await t.test('readInt32 - big-endian', () => {
    const buf = Buffer.from([
      0x00, 0x00, 0x00, 0x00, // 0
      0x7f, 0xff, 0xff, 0xff, // 2147483647
      0x80, 0x00, 0x00, 0x00, // -2147483648
      0xff, 0xff, 0xff, 0xff, // -1
    ]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readInt32(), 0);
    assert.strictEqual(reader.readInt32(), 2147483647);
    assert.strictEqual(reader.readInt32(), -2147483648);
    assert.strictEqual(reader.readInt32(), -1);
  });

  await t.test('readUint32 - big-endian', () => {
    const buf = Buffer.from([
      0x00, 0x00, 0x00, 0x00, // 0
      0x7f, 0xff, 0xff, 0xff, // 2147483647
      0x80, 0x00, 0x00, 0x00, // 2147483648
      0xff, 0xff, 0xff, 0xff, // 4294967295
    ]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readUint32(), 0);
    assert.strictEqual(reader.readUint32(), 2147483647);
    assert.strictEqual(reader.readUint32(), 2147483648);
    assert.strictEqual(reader.readUint32(), 4294967295);
  });

  await t.test('readInt64 - returns bigint', () => {
    const buf = Buffer.from([
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // 0n
      0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, // max safe
      0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, // -1n
    ]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readInt64(), 0n);
    assert.strictEqual(reader.readInt64(), 9223372036854775807n);
    assert.strictEqual(reader.readInt64(), -1n);
  });

  await t.test('readUint64 - returns bigint', () => {
    const buf = Buffer.from([
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // 0n
      0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, // 9223372036854775807n
      0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, // 18446744073709551615n
    ]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readUint64(), 0n);
    assert.strictEqual(reader.readUint64(), 9223372036854775807n);
    assert.strictEqual(reader.readUint64(), 18446744073709551615n);
  });
});

test('BinaryReader - Boolean and bytes', async (t) => {
  await t.test('readBoolean - 0 and 1', () => {
    const buf = Buffer.from([0x00, 0x01, 0x00, 0x01]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readBoolean(), false);
    assert.strictEqual(reader.readBoolean(), true);
    assert.strictEqual(reader.readBoolean(), false);
    assert.strictEqual(reader.readBoolean(), true);
  });

  await t.test('readBytes - fixed length', () => {
    const buf = Buffer.from([0x01, 0x02, 0x03, 0x04, 0x05]);
    const reader = new BinaryReader(buf);

    const b1 = reader.readBytes(2);
    assert.deepStrictEqual(b1, Buffer.from([0x01, 0x02]));

    const b2 = reader.readBytes(3);
    assert.deepStrictEqual(b2, Buffer.from([0x03, 0x04, 0x05]));
  });

  await t.test('readBytes - zero length', () => {
    const buf = Buffer.from([0x01, 0x02]);
    const reader = new BinaryReader(buf);

    const b = reader.readBytes(0);
    assert.deepStrictEqual(b, Buffer.alloc(0));
  });
});

test('BinaryReader - Strings', async (t) => {
  await t.test('readString - simple ASCII', () => {
    // Format: int16 length + bytes
    const buf = Buffer.from([
      0x00, 0x05, // length = 5
      0x68, 0x65, 0x6c, 0x6c, 0x6f, // "hello"
    ]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readString(), 'hello');
  });

  await t.test('readString - UTF-8', () => {
    const str = '你好'; // 2 Chinese characters = 6 bytes in UTF-8
    const buf = Buffer.alloc(2 + 6);
    buf.writeInt16BE(6, 0);
    buf.write(str, 2, 'utf8');

    const reader = new BinaryReader(buf);
    assert.strictEqual(reader.readString(), str);
  });

  await t.test('readString - null (length -1)', () => {
    const buf = Buffer.from([0xff, 0xff]); // -1
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readString(), null);
  });

  await t.test('readString - empty string (length 0)', () => {
    const buf = Buffer.from([0x00, 0x00]); // 0
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.readString(), '');
  });

  await t.test('readStringArray - multiple strings', () => {
    const buf = Buffer.alloc(100);
    let offset = 0;

    // Write array count
    buf.writeInt32BE(2, offset);
    offset += 4;

    // Write string 1
    buf.writeInt16BE(5, offset);
    offset += 2;
    buf.write('hello', offset, 'utf8');
    offset += 5;

    // Write string 2
    buf.writeInt16BE(5, offset);
    offset += 2;
    buf.write('world', offset, 'utf8');
    offset += 5;

    const reader = new BinaryReader(buf.subarray(0, offset));
    const arr = reader.readStringArray();

    assert.deepStrictEqual(arr, ['hello', 'world']);
  });

  await t.test('readStringArray - empty array', () => {
    const buf = Buffer.from([0x00, 0x00, 0x00, 0x00]); // count = 0
    const reader = new BinaryReader(buf);

    assert.deepStrictEqual(reader.readStringArray(), []);
  });
});

test('BinaryReader - Position and bounds', async (t) => {
  await t.test('getPosition - tracks offset', () => {
    const buf = Buffer.from([0x01, 0x02, 0x03, 0x04]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.getPosition(), 0);
    reader.readInt8();
    assert.strictEqual(reader.getPosition(), 1);
    reader.readInt16();
    assert.strictEqual(reader.getPosition(), 3);
    reader.readInt8();
    assert.strictEqual(reader.getPosition(), 4);
  });

  await t.test('getRemainingBytes - decreases correctly', () => {
    const buf = Buffer.from([0x01, 0x02, 0x03, 0x04]);
    const reader = new BinaryReader(buf);

    assert.strictEqual(reader.getRemainingBytes(), 4);
    reader.readInt8();
    assert.strictEqual(reader.getRemainingBytes(), 3);
    reader.readInt16();
    assert.strictEqual(reader.getRemainingBytes(), 1);
  });
});

test('BinaryReader - Error handling', async (t) => {
  await t.test('throws BufferBoundsError on read past end', () => {
    const buf = Buffer.from([0x01]);
    const reader = new BinaryReader(buf);

    assert.throws(
      () => reader.readInt16(),
      (err: any) => err instanceof BufferBoundsError
    );
  });

  await t.test('throws on empty buffer', () => {
    const buf = Buffer.alloc(0);
    const reader = new BinaryReader(buf);

    assert.throws(
      () => reader.readInt8(),
      (err: any) => err instanceof BufferBoundsError
    );
  });

  await t.test('throws on invalid string length', () => {
    const buf = Buffer.from([0x00, 0x05]); // Says 5 bytes but only 0 available
    const reader = new BinaryReader(buf);

    assert.throws(
      () => reader.readString(),
      (err: any) => err instanceof BufferBoundsError
    );
  });

  await t.test('throws on negative string length (not -1)', () => {
    const buf = Buffer.from([0x80, 0x00]); // -32768 (not -1)
    const reader = new BinaryReader(buf);

    assert.throws(
      () => reader.readString(),
      (err: any) => err instanceof InvalidStringError
    );
  });
});

test('BinaryReader - Integration scenarios', async (t) => {
  await t.test('reads mixed types in sequence', () => {
    const buf = Buffer.alloc(100);
    let offset = 0;

    buf.writeInt16BE(100, offset);
    offset += 2;
    buf.writeInt32BE(999999, offset);
    offset += 4;
    buf.writeInt8(42, offset);
    offset += 1;
    buf[offset] = 1; // true
    offset += 1;

    const reader = new BinaryReader(buf.subarray(0, offset));
    assert.strictEqual(reader.readInt16(), 100);
    assert.strictEqual(reader.readInt32(), 999999);
    assert.strictEqual(reader.readInt8(), 42);
    assert.strictEqual(reader.readBoolean(), true);
  });

  await t.test('reset position', () => {
    const buf = Buffer.from([0x01, 0x02, 0x03]);
    const reader = new BinaryReader(buf);

    reader.readInt8();
    reader.readInt8();
    assert.strictEqual(reader.getPosition(), 2);

    reader.reset();
    assert.strictEqual(reader.getPosition(), 0);
    assert.strictEqual(reader.readInt8(), 1);
  });

  await t.test('skip bytes', () => {
    const buf = Buffer.from([0x01, 0x02, 0x03, 0x04, 0x05]);
    const reader = new BinaryReader(buf);

    reader.skip(2);
    assert.strictEqual(reader.getPosition(), 2);
    assert.strictEqual(reader.readInt8(), 3);
  });
});
