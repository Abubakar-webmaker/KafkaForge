/**
 * Metrics Module - Phase 10
 * Provides observability through metrics collection and aggregation
 * Features:
 * - Request metrics (count, latency, errors)
 * - Partition metrics (leader/replica state, offset tracking)
 * - Consumer group metrics (lag, offset, rebalance tracking)
 * - Broker metrics (uptime, connections, memory/storage)
 * - System metrics (memory usage, CPU, file handles)
 * - Replication metrics (ISR size, offset divergence)
 * - In-memory metrics collection with no external dependencies
 */

export * from './metrics-types.js';
