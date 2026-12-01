/**
 * Frame Codec Unit Tests
 * Tests request/response header encoding/decoding and frame parsing
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeRequestHeader,
  encodeRequestHeader,
  encodeResponseHeader,
  encodeFrame,
  tryDecodeFrame,
} from '../../../src/protocol/frame.js';
import {
  UnsupportedApiKeyError,
  UnsupportedApiVersionError,
  BufferBoundsError,
  InvalidIntegerError,
} from '../../../src/protocol/protocol-errors.js';
import { ApiKey } from '../../../src/protocol/api-keys.js';

test('Frame - Request header encoding/decoding', async (t) => {
  await t.test('encodes and decodes request header', () => {
    const header = {
      apiKey: ApiKey.API_VERSIONS,
      apiVersion: 1,
      correlationId: 42,
      clientId: 'test-client',
    };

    const encoded = encodeRequestHeader(header);
    const buf = Buffer.alloc(100);
    encoded.copy(buf);

    const { header: decoded } = decodeRequestHeader(buf);

    assert.strictEqual(decoded.apiKey, ApiKey.API_VERSIONS);
    assert.strictEqual(decoded.apiVersion, 1);
    assert.strictEqual(decoded.correlationId, 42);
    assert.strictEqual(decoded.clientId, 'test-client');
  });

  await t.test('handles null clientId', () => {
    const header = {
      apiKey: ApiKey.METADATA,
      apiVersion: 0,
      correlationId: 1,
      clientId: null,
    };

    const encoded = encodeRequestHeader(header);
    const buf = Buffer.alloc(100);
    encoded.copy(buf);

    const { header: decoded } = decodeRequestHeader(buf);
    assert.strictEqual(decoded.clientId, null);
  });

  await t.test('returns bodyStartOffset', () => {
    const header = {
      apiKey: ApiKey.PRODUCE,
      apiVersion: 0,
      correlationId: 1,
      clientId: 'client',
    };

    const encoded = encodeRequestHeader(header);
    const buf = Buffer.alloc(100);
    encoded.copy(buf);

    const { bodyStartOffset } = decodeRequestHeader(buf);
    assert(bodyStartOffset > 0);
  });
});

test('Frame - Request header validation', async (t) => {
  await t.test('rejects unsupported API key', () => {
    // Create buffer with invalid API key (99 = not supported)
    const buf = Buffer.alloc(20);
    buf.writeInt16BE(99, 0); // Invalid API key
    buf.writeInt16BE(0, 2);
    buf.writeInt32BE(1, 4);
    buf.writeInt16BE(-1, 8); // null clientId

    assert.throws(
      () => decodeRequestHeader(buf),
      (err: any) => err instanceof UnsupportedApiKeyError
    );
  });

  await t.test('rejects unsupported API version', () => {
    const buf = Buffer.alloc(20);
    buf.writeInt16BE(ApiKey.API_VERSIONS, 0);
    buf.writeInt16BE(99, 2); // Version 99 not supported
    buf.writeInt32BE(1, 4);
    buf.writeInt16BE(-1, 8); // null clientId

    assert.throws(
      () => decodeRequestHeader(buf),
      (err: any) => err instanceof UnsupportedApiVersionError
    );
  });

  await t.test('throws on truncated header', () => {
    const buf = Buffer.from([0x00]); // Only 1 byte
    assert.throws(
      () => decodeRequestHeader(buf),
      (err: any) => err instanceof BufferBoundsError
    );
  });
});

test('Frame - Response header', async (t) => {
  await t.test('encodes response header', () => {
    const header = {
      correlationId: 42,
      errorCode: 0,
    };

    const encoded = encodeResponseHeader(header);
    assert.strictEqual(encoded.length, 6); // int32 + int16

    assert.strictEqual(encoded.readInt32BE(0), 42);
    assert.strictEqual(encoded.readInt16BE(4), 0);
  });

  await t.test('encodes error response', () => {
    const header = {
      correlationId: 1,
      errorCode: 2, // OFFSET_OUT_OF_RANGE
    };

    const encoded = encodeResponseHeader(header);
    assert.strictEqual(encoded.readInt16BE(4), 2);
  });
});

test('Frame - Encoding with length prefix', async (t) => {
  await t.test('encodeFrame adds 4-byte length prefix', () => {
    const payload = Buffer.from([0x01, 0x02, 0x03]);
    const framed = encodeFrame(payload);

    // Should be: [4-byte length][payload]
    assert.strictEqual(framed.length, 4 + 3);
    assert.strictEqual(framed.readInt32BE(0), 3); // Length is 3
    assert.deepStrictEqual(framed.subarray(4), payload);
  });

  await t.test('frame length is correct for large data', () => {
    const payload = Buffer.alloc(1000);
    const framed = encodeFrame(payload);

    assert.strictEqual(framed.readInt32BE(0), 1000);
    assert.strictEqual(framed.length, 1004);
  });

  await t.test('rejects frame too small', () => {
    const tiny = Buffer.from([0x01]);
    assert.throws(
      () => encodeFrame(tiny),
      (err: any) => err instanceof InvalidIntegerError
    );
  });

  await t.test('rejects frame too large (32MB limit)', () => {
    const huge = Buffer.alloc(33 * 1024 * 1024); // 33MB
    assert.throws(
      () => encodeFrame(huge),
      (err: any) => err instanceof InvalidIntegerError
    );
  });
});

test('Frame - Incremental frame detection', async (t) => {
  await t.test('detects incomplete frame', () => {
    // Only 2 bytes, need 4 for length
    const buf = Buffer.from([0x00, 0x00]);
    const result = tryDecodeFrame(buf);

    assert.strictEqual(result.isComplete, false);
    assert.strictEqual(result.totalBytesNeeded, 4);
  });

  await t.test('detects incomplete payload', () => {
    // Says 10 bytes payload but only 5 available
    const buf = Buffer.alloc(9);
    buf.writeInt32BE(10, 0);

    const result = tryDecodeFrame(buf);
    assert.strictEqual(result.isComplete, false);
    assert.strictEqual(result.totalBytesNeeded, 14); // 4 + 10
  });

  await t.test('detects complete frame', () => {
    // Complete frame: [length=3][payload]
    const buf = Buffer.from([0x00, 0x00, 0x00, 0x03, 0xaa, 0xbb, 0xcc]);
    const result = tryDecodeFrame(buf);

    assert.strictEqual(result.isComplete, true);
    assert.strictEqual(result.frameLength, 3);
    assert.deepStrictEqual(result.frameData, Buffer.from([0xaa, 0xbb, 0xcc]));
    assert.strictEqual(result.totalBytesNeeded, 7);
  });

  await t.test('handles offset parameter', () => {
    // Frame at offset 5
    const buf = Buffer.alloc(20);
    buf.writeInt32BE(3, 5);
    buf[9] = 0xaa;
    buf[10] = 0xbb;
    buf[11] = 0xcc;

    const result = tryDecodeFrame(buf, 5);

    assert.strictEqual(result.isComplete, true);
    assert.strictEqual(result.frameLength, 3);
  });

  await t.test('rejects negative frame length', () => {
    const buf = Buffer.from([0xff, 0xff, 0xff, 0xff]); // -1
    assert.throws(
      () => tryDecodeFrame(buf),
      (err: any) => err instanceof InvalidIntegerError
    );
  });

  await t.test('rejects oversized frame', () => {
    // Frame says 100MB
    const buf = Buffer.alloc(4);
    buf.writeInt32BE(100 * 1024 * 1024, 0);

    assert.throws(
      () => tryDecodeFrame(buf),
      (err: any) => err instanceof InvalidIntegerError
    );
  });
});

test('Frame - Multiple frames in buffer', async (t) => {
  await t.test('detects first complete frame', () => {
    // Two frames: [len=2][aa,bb][len=2][cc,dd]
    const buf = Buffer.alloc(14);
    let offset = 0;

    buf.writeInt32BE(2, offset);
    offset += 4;
    buf[offset++] = 0xaa;
    buf[offset++] = 0xbb;

    buf.writeInt32BE(2, offset);
    offset += 4;
    buf[offset++] = 0xcc;
    buf[offset++] = 0xdd;

    const result = tryDecodeFrame(buf, 0);

    assert.strictEqual(result.isComplete, true);
    assert.deepStrictEqual(result.frameData, Buffer.from([0xaa, 0xbb]));

    // Second frame at offset 8
    const result2 = tryDecodeFrame(buf, 8);
    assert.strictEqual(result2.isComplete, true);
    assert.deepStrictEqual(result2.frameData, Buffer.from([0xcc, 0xdd]));
  });
});

test('Frame - Integration: request encoding/decoding cycle', async (t) => {
  await t.test('round-trip request header through frame', () => {
    // Create request
    const request = {
      apiKey: ApiKey.METADATA,
      apiVersion: 1,
      correlationId: 123,
      clientId: 'producer-1',
    };

    // Encode header
    const headerBuf = encodeRequestHeader(request);

    // Create frame
    const framedBuf = encodeFrame(headerBuf);

    // Detect frame
    const frameResult = tryDecodeFrame(framedBuf);
    assert.strictEqual(frameResult.isComplete, true);

    // Decode header back
    const decodedRequest = decodeRequestHeader(frameResult.frameData);
    assert.strictEqual(decodedRequest.header.apiKey, ApiKey.METADATA);
    assert.strictEqual(decodedRequest.header.apiVersion, 1);
    assert.strictEqual(decodedRequest.header.correlationId, 123);
    assert.strictEqual(decodedRequest.header.clientId, 'producer-1');
  });

  await t.test('frame detection with realistic TCP chunk', () => {
    // Simulate receiving data in chunks
    const request = {
      apiKey: ApiKey.PRODUCE,
      apiVersion: 0,
      correlationId: 1,
      clientId: null,
    };

    const encoded = encodeRequestHeader(request);
    const framed = encodeFrame(encoded);

    // Receive first part (incomplete)
    const chunk1 = framed.subarray(0, 6);
    let result = tryDecodeFrame(chunk1);
    assert.strictEqual(result.isComplete, false);

    // Receive rest
    const totalBuf = framed;
    result = tryDecodeFrame(totalBuf);
    assert.strictEqual(result.isComplete, true);
  });
});
