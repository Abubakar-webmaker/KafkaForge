/**
 * Performance Module - Phase 10
 * Provides resource limiting, quota enforcement, and performance optimization
 * Features:
 * - Per-client request size limits (max 100MB)
 * - Per-client message size limits (max 1MB)
 * - Per-client batch size limits (max 100k messages)
 * - Per-client connection limits (max 10)
 * - Request timeout enforcement (default 30s)
 * - In-flight request limiting (max 1000)
 * - Backpressure detection and throttling
 * - Time-window based quota tracking (1-second windows)
 * - Thread-safe quota management
 */

export * from './resource-limiter.js';
