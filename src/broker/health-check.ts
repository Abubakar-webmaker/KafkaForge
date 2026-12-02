/**
 * Health Check - Broker health and readiness
 *
 * Phase 10: Performance, Security & Advanced Features
 */

/**
 * Health status
 */
export type HealthStatus = 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY' | 'STARTING' | 'STOPPING';

/**
 * Health check result
 */
export interface HealthCheckResult {
  status: HealthStatus;
  message: string;
  timestamp: number;
  checks: Map<string, { status: boolean; details?: string }>;
}

/**
 * Broker state
 */
export type BrokerState = 'STARTING' | 'RUNNING' | 'RECOVERING' | 'STOPPING' | 'STOPPED';

/**
 * Health Checker
 */
export class HealthChecker {
  private status: HealthStatus;
  private brokerState: BrokerState;
  private checks: Map<string, () => Promise<boolean>>;
  private lastCheckTime: number;
  private checkInterval: number;

  constructor() {
    this.status = 'STARTING';
    this.brokerState = 'STARTING';
    this.checks = new Map();
    this.lastCheckTime = Date.now();
    this.checkInterval = 10000; // 10 seconds
  }

  /**
   * Register health check
   */
  registerCheck(name: string, check: () => Promise<boolean>): void {
    this.checks.set(name, check);
  }

  /**
   * Run all checks
   */
  async performChecks(): Promise<HealthCheckResult> {
    const results = new Map<string, { status: boolean; details?: string }>();

    for (const [name, check] of this.checks) {
      try {
        const passed = await check();
        results.set(name, { status: passed });
      } catch (error) {
        results.set(name, { status: false, details: error instanceof Error ? error.message : String(error) });
      }
    }

    // Determine overall status
    const allPassed = Array.from(results.values()).every((r) => r.status);
    const someFailed = Array.from(results.values()).some((r) => !r.status);

    let status: HealthStatus;
    if (this.brokerState !== 'RUNNING') {
      status = this.brokerState === 'STARTING' ? 'STARTING' : 'STOPPING';
    } else if (allPassed) {
      status = 'HEALTHY';
    } else if (someFailed) {
      status = 'DEGRADED';
    } else {
      status = 'UNHEALTHY';
    }

    this.status = status;
    this.lastCheckTime = Date.now();

    return {
      status,
      message: this.getStatusMessage(status),
      timestamp: Date.now(),
      checks: results,
    };
  }

  /**
   * Set broker state
   */
  setBrokerState(state: BrokerState): void {
    this.brokerState = state;

    if (state === 'RUNNING') {
      this.status = 'HEALTHY';
    } else if (state === 'STARTING') {
      this.status = 'STARTING';
    } else if (state === 'STOPPING' || state === 'STOPPED') {
      this.status = 'STOPPING';
    }
  }

  /**
   * Get current status
   */
  getStatus(): HealthStatus {
    return this.status;
  }

  /**
   * Get broker state
   */
  getBrokerState(): BrokerState {
    return this.brokerState;
  }

  /**
   * Check if ready
   */
  isReady(): boolean {
    return this.status === 'HEALTHY' && this.brokerState === 'RUNNING';
  }

  /**
   * Check if alive
   */
  isAlive(): boolean {
    return this.status !== 'UNHEALTHY' && this.brokerState !== 'STOPPED';
  }

  /**
   * Get status message
   */
  private getStatusMessage(status: HealthStatus): string {
    switch (status) {
      case 'HEALTHY':
        return 'All systems operational';
      case 'DEGRADED':
        return 'Some systems degraded';
      case 'UNHEALTHY':
        return 'Critical systems failing';
      case 'STARTING':
        return 'Broker starting up';
      case 'STOPPING':
        return 'Broker shutting down';
      default:
        return 'Unknown status';
    }
  }
}
