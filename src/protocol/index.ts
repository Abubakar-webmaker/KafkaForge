/**
 * Protocol layer public exports
 *
 * Binary protocol implementation for KafkaForge
 */

// Constants
export { PROTOCOL_CONSTANTS, BYTE_ORDER, INTEGER_SIZES, INTEGER_RANGES, API_VERSION_CONSTANTS, CONNECTION_CONSTANTS } from './constants.js';

// API Keys and Versioning
export { ApiKey, SUPPORTED_APIS, isApiKeySupported, getApiVersionRange, isApiVersionSupported, getApiName } from './api-keys.js';

// Protocol Errors
export {
  PROTOCOL_ERROR_CODES,
  type ProtocolErrorCode,
  ProtocolError,
  FrameSizeError,
  TruncatedFrameError,
  UnsupportedApiVersionError,
  UnsupportedApiKeyError,
  BufferBoundsError,
  InvalidIntegerError,
  InvalidStringError,
  isProtocolError,
} from './protocol-errors.js';

// Binary Reader/Writer
export { BinaryReader } from './reader.js';
export { BinaryWriter } from './writer.js';

// Frame structures
export {
  type RequestHeader,
  type ResponseHeader,
  decodeRequestHeader,
  encodeRequestHeader,
  encodeResponseHeader,
  encodeFrame,
  type DecodeFrameResult,
  tryDecodeFrame,
} from './frame.js';

// Metadata API
export {
  decodeMetadataRequest,
  encodeMetadataResponse,
  buildMetadataResponse,
  type MetadataRequest,
  type MetadataResponse,
  type BrokerMetadata,
  type MetadataTopic,
  type MetadataPartition,
} from './metadata.js';
