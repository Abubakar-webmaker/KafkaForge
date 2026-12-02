/**
 * Operational Readiness - Phase 11 Production Hardening
 *
 * Tracks broker operational state and readiness:
 * - Broker readiness (can serve requests)
 * - Component health aggregation
 * - Startup diagnostics
 * - Operational metrics
 * - Request serving readiness
 */

export type ReadinessState = 'STARTING' | 'READY' | 'DRAINING' | 'NOT_READY' | 'UNHEALTHY';

export interface ComponentHealth {
  name: string;
  healthy: boolean;
  lastCheck: Date;
  details: Record<string, unknown>;
}

export interface ReadinessInfo {
  state: ReadinessState;
  ready: boolean;
  startupTimeMs: number;
  componentHealth: Record<string, ComponentHealth>;
  lastTransition: Date;
  diagnostics: Record<string, unknown>;
}

export class OperationalReadinessManager {
  private state: ReadinessState = 'STARTING';
  private startTime: Date;
  private lastTransitionTime: Date;
  private componentHealth: Map<string, ComponentHealth> = new Map();
  private diagnostics: Record<string, unknown> = {};

  constructor() {
    this.startTime = new Date();
    this.lastTransitionTime = new Date();
  }

  /**
   * Register a component for health tracking
   */
  registerComponent(name: string): void {
    if (this.componentHealth.has(name)) {
      throw new Error(`Component '${name}' already registered`);
    }

    this.componentHealth.set(name, {
      name,
      healthy: false,
      lastCheck: new Date(),
      details: {},
    });
  }

  /**
   * Report component health
   */
  reportComponentHealth(name: string, healthy: boolean, details?: Record<string, unknown>): void {
    let component = this.componentHealth.get(name);

    if (!component) {
      component = {
        name,
        healthy,
        lastCheck: new Date(),
        details: details || {},
      };
      this.componentHealth.set(name, component);
    } else {
      component.healthy = healthy;
      component.lastCheck = new Date();
      component.details = details || {};
    }

    // Auto-update readiness based on component health
    this.updateReadiness();
  }

  /**
   * Transition to new readiness state
   */
  transitionTo(newState: ReadinessState, diagnostics?: Record<string, unknown>): void {
    if (this.state === newState) {
      return; // No change needed
    }

    // Validate transitions
    const validTransitions: Record<ReadinessState, ReadinessState[]> = {
      STARTING: ['READY', 'NOT_READY', 'UNHEALTHY'],
      READY: ['DRAINING', 'UNHEALTHY', 'NOT_READY'],
      DRAINING: ['NOT_READY', 'UNHEALTHY'],
      NOT_READY: ['READY', 'UNHEALTHY', 'STARTING'],
      UNHEALTHY: ['NOT_READY', 'STARTING'],
    };

    if (!validTransitions[this.state].includes(newState)) {
      throw new Error(`Invalid transition from ${this.state} to ${newState}`);
    }

    this.state = newState;
    this.lastTransitionTime = new Date();

    if (diagnostics) {
      this.diagnostics = diagnostics;
    }
  }

  /**
   * Get current readiness state
   */
  getState(): ReadinessState {
    return this.state;
  }

  /**
   * Check if broker is ready to serve requests
   */
  isReady(): boolean {
    return this.state === 'READY';
  }

  /**
   * Check if any component is unhealthy
   */
  isHealthy(): boolean {
    for (const component of this.componentHealth.values()) {
      if (!component.healthy) {
        return false;
      }
    }
    return true;
  }

  /**
   * Get all component health status
   */
  getComponentHealth(): Record<string, ComponentHealth> {
    const result: Record<string, ComponentHealth> = {};
    for (const [name, health] of this.componentHealth.entries()) {
      result[name] = { ...health };
    }
    return result;
  }

  /**
   * Get readiness info
   */
  getReadinessInfo(): ReadinessInfo {
    return {
      state: this.state,
      ready: this.isReady(),
      startupTimeMs: Date.now() - this.startTime.getTime(),
      componentHealth: this.getComponentHealth(),
      lastTransition: new Date(this.lastTransitionTime),
      diagnostics: { ...this.diagnostics },
    };
  }

  /**
   * Get diagnostics for startup verification
   */
  getStartupDiagnostics(): Record<string, unknown> {
    return {
      state: this.state,
      startupTimeMs: Date.now() - this.startTime.getTime(),
      uptime: Date.now() - this.startTime.getTime(),
      componentCount: this.componentHealth.size,
      healthyComponents: Array.from(this.componentHealth.values()).filter(c => c.healthy).length,
      components: Array.from(this.componentHealth.values()).map(c => ({
        name: c.name,
        healthy: c.healthy,
        lastCheck: c.lastCheck.toISOString(),
      })),
      ...this.diagnostics,
    };
  }

  /**
   * Report readiness as HTTP status (for health check endpoints)
   */
  getHTTPStatus(): { status: number; message: string } {
    switch (this.state) {
      case 'READY':
        return { status: 200, message: 'OK' };
      case 'STARTING':
        return { status: 503, message: 'Service Unavailable - Starting' };
      case 'DRAINING':
        return { status: 503, message: 'Service Unavailable - Draining' };
      case 'NOT_READY':
        return { status: 503, message: 'Service Unavailable - Not Ready' };
      case 'UNHEALTHY':
        return { status: 503, message: 'Service Unavailable - Unhealthy' };
      default:
        return { status: 500, message: 'Unknown State' };
    }
  }

  /**
   * Automatically update readiness based on component health
   * @private
   */
  private updateReadiness(): void {
    // If in STARTING or UNHEALTHY, don't auto-update
    if (this.state === 'STARTING' || this.state === 'UNHEALTHY') {
      return;
    }

    // Check if all components are healthy
    const allHealthy = Array.from(this.componentHealth.values()).every(c => c.healthy);

    if (this.state === 'READY' && !allHealthy) {
      this.state = 'UNHEALTHY';
      this.lastTransitionTime = new Date();
    } else if (this.state === 'NOT_READY' && allHealthy) {
      // Don't auto-transition back to READY - require explicit transition
    }
  }

  /**
   * Reset to initial state (for testing)
   */
  reset(): void {
    this.state = 'STARTING';
    this.startTime = new Date();
    this.lastTransitionTime = new Date();
    this.componentHealth.clear();
    this.diagnostics = {};
  }
}
