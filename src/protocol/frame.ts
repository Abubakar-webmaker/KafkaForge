/**
 * Frame structure definitions
 *
 * Request and response frame headers following Kafka's wire protocol
 */

import { BinaryReader } from './reader.js';
import { BinaryWriter } from './writer.js';
import {
  UnsupportedApiKeyError,
  UnsupportedApiVersionError,
  InvalidIntegerError,
  BufferBoundsError,
} from './protocol-errors.js';
import { ApiKey, isApiKeySupported, isApiVersionSupported } from './api-keys.js';
import { PROTOCOL_CONSTANTS } from './constants.js';

/**
 * Request header (all requests start with this)
 *
 * Request wire format:
 * - api_key: int16
 * - api_version: int16
 * - correlation_id: int32
 * - client_id: string (nullable)
 */
export interface RequestHeader {
  apiKey: ApiKey;
  apiVersion: number;
  correlationId: number;
  clientId: string | null;
}

/**
 * Response header (all responses start with this)
 *
 * Response wire format:
 * - correlation_id: int32
 * - error_code: int16 (0 = no error)
 */
export interface ResponseHeader {
  correlationId: number;
  errorCode: number;
}

/**
 * Decode request header from buffer
 *
 * @throws Various protocol errors if format is invalid
 */
export function decodeRequestHeader(buffer: Buffer): {
  header: RequestHeader;
  bodyStartOffset: number;
} {
  if (buffer.length < PROTOCOL_CONSTANTS.MIN_REQUEST_HEADER_SIZE) {
    throw new BufferBoundsError('decodeRequestHeader', PROTOCOL_CONSTANTS.MIN_REQUEST_HEADER_SIZE, buffer.length);
  }

  const reader = new BinaryReader(buffer);

  // Read header fields
  const apiKeyRaw = reader.readInt16();
  const apiVersion = reader.readInt16();
  const correlationId = reader.readInt32();
  const clientId = reader.readString();

  // Validate API key
  if (!isApiKeySupported(apiKeyRaw)) {
    throw new UnsupportedApiKeyError(apiKeyRaw);
  }

  const apiKey = apiKeyRaw as ApiKey;

  // Validate API version
  if (!isApiVersionSupported(apiKey, apiVersion)) {
    throw new UnsupportedApiVersionError(apiKey, apiVersion, 0); // maxVersion would need lookup
  }

  if (correlationId < 0 || correlationId > 2147483647) {
    throw new InvalidIntegerError(correlationId, 0, 2147483647);
  }

  const header: RequestHeader = {
    apiKey,
    apiVersion,
    correlationId,
    clientId,
  };

  return {
    header,
    bodyStartOffset: reader.getPosition(),
  };
}

/**
 * Encode request header to buffer
 */
export function encodeRequestHeader(header: RequestHeader): Buffer {
  const writer = new BinaryWriter(PROTOCOL_CONSTANTS.MIN_REQUEST_HEADER_SIZE + (header.clientId?.length ?? 0) + 10);

  writer.writeInt16(header.apiKey);
  writer.writeInt16(header.apiVersion);
  writer.writeInt32(header.correlationId);
  writer.writeString(header.clientId);

  return writer.getBuffer();
}

/**
 * Encode response header to buffer
 */
export function encodeResponseHeader(header: ResponseHeader): Buffer {
  const writer = new BinaryWriter(6); // int32 + int16

  writer.writeInt32(header.correlationId);
  writer.writeInt16(header.errorCode);

  return writer.getBuffer();
}

/**
 * Encode frame with length prefix
 *
 * Frame = [length: int32][data: bytes]
 * Length does NOT include the 4-byte length field itself
 */
export function encodeFrame(data: Buffer): Buffer {
  if (data.length < PROTOCOL_CONSTANTS.MIN_FRAME_SIZE) {
    throw new InvalidIntegerError(data.length, PROTOCOL_CONSTANTS.MIN_FRAME_SIZE, PROTOCOL_CONSTANTS.MAX_FRAME_SIZE);
  }

  if (data.length > PROTOCOL_CONSTANTS.MAX_FRAME_SIZE) {
    throw new InvalidIntegerError(data.length, PROTOCOL_CONSTANTS.MIN_FRAME_SIZE, PROTOCOL_CONSTANTS.MAX_FRAME_SIZE);
  }

  const frame = Buffer.allocUnsafe(PROTOCOL_CONSTANTS.FRAME_LENGTH_SIZE + data.length);

  // Write frame length (big-endian int32)
  frame.writeInt32BE(data.length, 0);

  // Write data
  data.copy(frame, PROTOCOL_CONSTANTS.FRAME_LENGTH_SIZE);

  return frame;
}

/**
 * Result of trying to decode a frame from a buffer
 */
export interface DecodeFrameResult {
  frameLength: number;
  frameData: Buffer;
  totalBytesNeeded: number;
  isComplete: boolean;
}

/**
 * Try to decode frame from buffer
 *
 * Returns info about whether a complete frame is available,
 * how much data we have, and what we need
 */
export function tryDecodeFrame(buffer: Buffer, offset: number = 0): DecodeFrameResult {
  const availableBytes = buffer.length - offset;

  // Need at least 4 bytes for frame length
  if (availableBytes < PROTOCOL_CONSTANTS.FRAME_LENGTH_SIZE) {
    return {
      frameLength: 0,
      frameData: Buffer.alloc(0),
      totalBytesNeeded: PROTOCOL_CONSTANTS.FRAME_LENGTH_SIZE,
      isComplete: false,
    };
  }

  // Read frame length
  const frameLength = buffer.readInt32BE(offset);

  // Validate frame length
  if (frameLength < PROTOCOL_CONSTANTS.MIN_FRAME_SIZE) {
    throw new InvalidIntegerError(frameLength, PROTOCOL_CONSTANTS.MIN_FRAME_SIZE, PROTOCOL_CONSTANTS.MAX_FRAME_SIZE);
  }

  if (frameLength > PROTOCOL_CONSTANTS.MAX_FRAME_SIZE) {
    throw new InvalidIntegerError(frameLength, PROTOCOL_CONSTANTS.MIN_FRAME_SIZE, PROTOCOL_CONSTANTS.MAX_FRAME_SIZE);
  }

  const totalBytesNeeded = PROTOCOL_CONSTANTS.FRAME_LENGTH_SIZE + frameLength;

  // Check if we have the complete frame
  if (availableBytes < totalBytesNeeded) {
    return {
      frameLength,
      frameData: Buffer.alloc(0),
      totalBytesNeeded,
      isComplete: false,
    };
  }

  // We have complete frame
  const frameData = buffer.subarray(
    offset + PROTOCOL_CONSTANTS.FRAME_LENGTH_SIZE,
    offset + totalBytesNeeded
  );

  return {
    frameLength,
    frameData: Buffer.from(frameData),
    totalBytesNeeded,
    isComplete: true,
  };
}
