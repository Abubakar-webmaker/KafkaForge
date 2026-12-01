/**
 * Protocol-level errors
 *
 * These errors represent protocol violations, decoding failures,
 * and invalid frame/message structures
 */

import { BaseError } from '../errors/base-error.js';

/**
 * Error codes for protocol-level errors
 */
export const PROTOCOL_ERROR_CODES = {
  // Framing errors
  FRAME_TOO_LARGE: 'PROTO_ERR_001',
  FRAME_TOO_SMALL: 'PROTO_ERR_002',
  NEGATIVE_FRAME_LENGTH: 'PROTO_ERR_003',
  TRUNCATED_FRAME: 'PROTO_ERR_004',
  INVALID_FRAME_STRUCTURE: 'PROTO_ERR_005',

  // Decoding errors
  DECODE_ERROR: 'PROTO_ERR_006',
  INVALID_HEADER: 'PROTO_ERR_007',
  INVALID_BODY: 'PROTO_ERR_008',

  // API version errors
  UNSUPPORTED_API_KEY: 'PROTO_ERR_009',
  UNSUPPORTED_API_VERSION: 'PROTO_ERR_010',

  // Buffer errors
  BUFFER_UNDERFLOW: 'PROTO_ERR_011',
  BUFFER_OVERFLOW: 'PROTO_ERR_012',
  INVALID_STRING: 'PROTO_ERR_013',

  // Reader/Writer errors
  INVALID_INTEGER_RANGE: 'PROTO_ERR_014',
  ALLOCATION_ERROR: 'PROTO_ERR_015',

  // Connection protocol errors
  MALFORMED_REQUEST: 'PROTO_ERR_016',
  MALFORMED_RESPONSE: 'PROTO_ERR_017',
} as const;

export type ProtocolErrorCode = typeof PROTOCOL_ERROR_CODES[keyof typeof PROTOCOL_ERROR_CODES];

/**
 * Base protocol error
 */
export class ProtocolError extends BaseError {
  constructor(
    message: string,
    code: ProtocolErrorCode,
    context: Record<string, unknown> = {},
    cause?: Error
  ) {
    super(message, code, 'operational', context, cause);
    Object.setPrototypeOf(this, ProtocolError.prototype);
  }
}

/**
 * Frame size validation error
 */
export class FrameSizeError extends ProtocolError {
  constructor(
    message: string,
    frameSize: number,
    maxSize: number,
    cause?: Error
  ) {
    super(
      message,
      frameSize < 0 ? PROTOCOL_ERROR_CODES.NEGATIVE_FRAME_LENGTH : PROTOCOL_ERROR_CODES.FRAME_TOO_LARGE,
      { frameSize, maxSize },
      cause
    );
    Object.setPrototypeOf(this, FrameSizeError.prototype);
  }
}

/**
 * Truncated frame error
 */
export class TruncatedFrameError extends ProtocolError {
  constructor(expectedBytes: number, receivedBytes: number, cause?: Error) {
    super(
      `Truncated frame: expected ${expectedBytes} bytes, got ${receivedBytes}`,
      PROTOCOL_ERROR_CODES.TRUNCATED_FRAME,
      { expectedBytes, receivedBytes },
      cause
    );
    Object.setPrototypeOf(this, TruncatedFrameError.prototype);
  }
}

/**
 * API version not supported error
 */
export class UnsupportedApiVersionError extends ProtocolError {
  constructor(apiKey: number, requestedVersion: number, maxVersion: number, cause?: Error) {
    super(
      `API key ${apiKey} version ${requestedVersion} is not supported (max: ${maxVersion})`,
      PROTOCOL_ERROR_CODES.UNSUPPORTED_API_VERSION,
      { apiKey, requestedVersion, maxVersion },
      cause
    );
    Object.setPrototypeOf(this, UnsupportedApiVersionError.prototype);
  }
}

/**
 * API key not supported error
 */
export class UnsupportedApiKeyError extends ProtocolError {
  constructor(apiKey: number, cause?: Error) {
    super(
      `API key ${apiKey} is not supported`,
      PROTOCOL_ERROR_CODES.UNSUPPORTED_API_KEY,
      { apiKey },
      cause
    );
    Object.setPrototypeOf(this, UnsupportedApiKeyError.prototype);
  }
}

/**
 * Buffer bounds error
 */
export class BufferBoundsError extends ProtocolError {
  constructor(operation: string, required: number, available: number, cause?: Error) {
    super(
      `${operation}: buffer underflow (need ${required} bytes, have ${available})`,
      PROTOCOL_ERROR_CODES.BUFFER_UNDERFLOW,
      { operation, required, available },
      cause
    );
    Object.setPrototypeOf(this, BufferBoundsError.prototype);
  }
}

/**
 * Invalid integer range error
 */
export class InvalidIntegerError extends ProtocolError {
  constructor(value: number | bigint, min: number | bigint, max: number | bigint, cause?: Error) {
    super(
      `Integer ${value} out of range [${min}, ${max}]`,
      PROTOCOL_ERROR_CODES.INVALID_INTEGER_RANGE,
      { value: String(value), min: String(min), max: String(max) },
      cause
    );
    Object.setPrototypeOf(this, InvalidIntegerError.prototype);
  }
}

/**
 * Invalid string error (UTF-8 decoding, length, etc.)
 */
export class InvalidStringError extends ProtocolError {
  constructor(reason: string, context: Record<string, unknown> = {}, cause?: Error) {
    super(reason, PROTOCOL_ERROR_CODES.INVALID_STRING, context, cause);
    Object.setPrototypeOf(this, InvalidStringError.prototype);
  }
}

/**
 * Type guard to check if error is protocol error
 */
export function isProtocolError(error: unknown): error is ProtocolError {
  return error instanceof ProtocolError;
}
