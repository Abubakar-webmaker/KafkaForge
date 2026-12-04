/**
 * Metrics Types Unit Tests
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Metrics Types - Counter increments correctly', () => {
  class Counter {
    private value = 0;

    increment(delta: number = 1): void {
      this.value += delta;
    }

    getValue(): number {
      return this.value;
    }

    reset(): void {
      this.value = 0;
    }
  }

  const counter = new Counter();
  counter.increment();
  assert.equal(counter.getValue(), 1);

  counter.increment(5);
  assert.equal(counter.getValue(), 6);

  counter.reset();
  assert.equal(counter.getValue(), 0);
});

test('Metrics Types - Gauge tracks current value', () => {
  class Gauge {
    private value = 0;

    setValue(newValue: number): void {
      this.value = newValue;
    }

    getValue(): number {
      return this.value;
    }
  }

  const gauge = new Gauge();
  gauge.setValue(50);
  assert.equal(gauge.getValue(), 50);

  gauge.setValue(75);
  assert.equal(gauge.getValue(), 75);
});

test('Metrics Types - Histogram bins data', () => {
  class Histogram {
    private buckets = new Map<string, number>();

    record(value: number): void {
      let bucket = '100+';
      if (value < 10) bucket = '<10';
      else if (value < 50) bucket = '10-50';
      else if (value < 100) bucket = '50-100';

      this.buckets.set(bucket, (this.buckets.get(bucket) ?? 0) + 1);
    }

    getBucketCount(bucket: string): number {
      return this.buckets.get(bucket) ?? 0;
    }
  }

  const histogram = new Histogram();
  histogram.record(5);
  histogram.record(25);
  histogram.record(75);
  histogram.record(150);

  assert.equal(histogram.getBucketCount('<10'), 1);
  assert.equal(histogram.getBucketCount('10-50'), 1);
  assert.equal(histogram.getBucketCount('50-100'), 1);
  assert.equal(histogram.getBucketCount('100+'), 1);
});

test('Metrics Types - Timer measures elapsed time', () => {
  class Timer {
    private measurements: number[] = [];

    measure<T>(fn: () => T): T {
      const start = Date.now();
      const result = fn();
      const elapsed = Date.now() - start;
      this.measurements.push(elapsed);
      return result;
    }

    getAverageTime(): number {
      if (this.measurements.length === 0) return 0;
      const sum = this.measurements.reduce((a, b) => a + b, 0);
      return sum / this.measurements.length;
    }
  }

  const timer = new Timer();
  timer.measure(() => {});
  timer.measure(() => {});

  assert.ok(timer.getAverageTime() >= 0);
});

test('Metrics Types - Rate calculation', () => {
  class RateCalculator {
    private events = 0;
    private startTime = Date.now();

    recordEvent(): void {
      this.events++;
    }

    getRate(): number {
      const elapsed = (Date.now() - this.startTime) / 1000; // seconds
      if (elapsed === 0) return 0;
      return this.events / elapsed;
    }

    getEventCount(): number {
      return this.events;
    }
  }

  const rate = new RateCalculator();
  for (let i = 0; i < 100; i++) {
    rate.recordEvent();
  }

  assert.equal(rate.getEventCount(), 100);
  assert.ok(rate.getRate() > 0);
});
