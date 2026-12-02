/**
 * API module exports
 *
 * Phase 5: Produce aur Fetch APIs
 */

// Record types
export type {
  RecordHeader,
  Record,
} from './record.js';

export {
  encodeRecord,
  decodeRecord,
  validateRecord,
  calculateRecordSize,
} from './record.js';

// Record batch types
export type {
  BatchAttributes,
  RecordBatch,
} from './record-batch.js';

export {
  encodeBatch,
  decodeBatch,
  validateBatch,
  calculateBatchSize,
} from './record-batch.js';

// Produce API types
export type {
  ProduceTopicData,
  ProducePartitionData,
  ProduceRequest,
  ProducePartitionResponse,
  ProduceTopicResponse,
  ProduceResponse,
} from './produce-types.js';

export {
  validateProduceRequest,
  encodeProduceRequest,
  decodeProduceRequest,
  encodeProduceResponse,
  ProduceErrorCode,
} from './produce-types.js';

// Fetch API types
export type {
  FetchTopicData,
  FetchPartitionData,
  FetchRequest,
  FetchedRecord,
  FetchPartitionResponse,
  FetchTopicResponse,
  FetchResponse,
} from './fetch-types.js';

export {
  validateFetchRequest,
  encodeFetchRequest,
  decodeFetchRequest,
  encodeFetchResponse,
  FetchErrorCode,
} from './fetch-types.js';

// Handlers
export {
  ProduceHandler,
  getProduceErrorMessage,
} from './produce-handler.js';

export {
  FetchHandler,
  getFetchErrorMessage,
} from './fetch-handler.js';
