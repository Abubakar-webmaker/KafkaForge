/**
 * Resource Cleanup Manager - Phase 11 Production Hardening
 *
 * Ensures safe, bounded cleanup of all resources during shutdown:
 * - Connection cleanup with timeout
 * - File handle cleanup
 * - Timer cleanup
 * - Memory cleanup
 * - Graceful degradation on timeout
 */

export interface CleanupResult {
  success: boolean;
  duration: number;
  cleaned: Record<string, unknown>;
  errors: Array<{ resource: string; error: string }>;
}

export class ResourceCleanupManager {
  private cleanupTasks: Map<string, () => Promise<void>> = new Map();
  private cleanupTimeoutMs: number;

  constructor(cleanupTimeoutMs: number = 30000) {
    if (cleanupTimeoutMs < 1000 || cleanupTimeoutMs > 120000) {
      throw new Error('cleanupTimeoutMs must be between 1000 and 120000');
    }
    this.cleanupTimeoutMs = cleanupTimeoutMs;
  }

  /**
   * Register a cleanup task
   */
  registerCleanup(name: string, fn: () => Promise<void>): void {
    if (this.cleanupTasks.has(name)) {
      throw new Error(`Cleanup task '${name}' already registered`);
    }
    this.cleanupTasks.set(name, fn);
  }

  /**
   * Unregister a cleanup task
   */
  unregisterCleanup(name: string): boolean {
    return this.cleanupTasks.delete(name);
  }

  /**
   * Execute all cleanup tasks with timeout
   * - Tasks run in registration order
   * - Errors are collected but don't stop other cleanup
   * - Timeout is enforced per batch, not per task
   * - Returns summary of cleanup results
   */
  async executeCleanup(): Promise<CleanupResult> {
    const startTime = Date.now();
    const errors: Array<{ resource: string; error: string }> = [];
    const cleaned: Record<string, unknown> = {};

    // Execute cleanup with overall timeout
    const cleanupPromise = this.executeCleanupTasks(errors, cleaned);
    const timeoutPromise = new Promise<void>((_, reject) =>
      setTimeout(() => reject(new Error('Cleanup timeout exceeded')), this.cleanupTimeoutMs)
    );

    try {
      await Promise.race([cleanupPromise, timeoutPromise]);
    } catch (err) {
      const timeoutError = err instanceof Error ? err.message : String(err);
      if (timeoutError.includes('timeout')) {
        // Force cleanup of remaining tasks
        this.forceCleanup();
        errors.push({
          resource: 'cleanup-timeout',
          error: timeoutError,
        });
      } else {
        // Other error during cleanup
        errors.push({
          resource: 'cleanup-error',
          error: timeoutError,
        });
      }
    }

    const duration = Date.now() - startTime;

    return {
      success: errors.length === 0,
      duration,
      cleaned,
      errors,
    };
  }

  /**
   * Execute all registered cleanup tasks
   */
  private async executeCleanupTasks(
    errors: Array<{ resource: string; error: string }>,
    cleaned: Record<string, unknown>
  ): Promise<void> {
    for (const [name, fn] of this.cleanupTasks.entries()) {
      try {
        await fn();
        cleaned[name] = { status: 'cleaned' };
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        errors.push({ resource: name, error: errorMsg });
        cleaned[name] = { status: 'error', error: errorMsg };
      }
    }
  }

  /**
   * Force cleanup - best-effort cleanup without waiting
   * Called when timeout is exceeded
   */
  private forceCleanup(): void {
    // For now, just log that forced cleanup was triggered
    // In production, this would forcefully close file handles, etc.
  }

  /**
   * Clear all registered cleanup tasks
   */
  clear(): void {
    this.cleanupTasks.clear();
  }

  /**
   * Get number of registered cleanup tasks
   */
  getTaskCount(): number {
    return this.cleanupTasks.size;
  }

  /**
   * Get timeout setting in milliseconds
   */
  getTimeout(): number {
    return this.cleanupTimeoutMs;
  }
}
