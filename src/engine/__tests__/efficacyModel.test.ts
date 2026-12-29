import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EFFICACY_CURVE,
  computeEfficacyFactor,
  generateEfficacyCurveSeries,
} from '../efficacyModel';

describe('DEFAULT_EFFICACY_CURVE', () => {
  it('matches the calibrated Prairie brush/pasture curve parameters', () => {
    expect(DEFAULT_EFFICACY_CURVE).toEqual({
      minEfficacy: 0.45,
      maxEfficacy: 0.96,
      refMinGpa: 1.0,
      k: 0.42,
    });
  });
});

describe('computeEfficacyFactor', () => {
  it('matches the calibrated curve at 2, 3, 5, 8 and 10 GPA', () => {
    const at2 = computeEfficacyFactor(2);
    expect(at2.source).toBe('model');
    expect(at2.factor).toBeCloseTo(0.6249, 4);
    expect(at2.factor * 100).toBeCloseTo(62.5, 1);
    expect(computeEfficacyFactor(3).factor).toBeCloseTo(0.7398, 4);
    expect(computeEfficacyFactor(5).factor).toBeCloseTo(0.8649, 4);
    expect(computeEfficacyFactor(8).factor).toBeCloseTo(0.9330, 4);
    expect(computeEfficacyFactor(10).factor).toBeCloseTo(0.9484, 4);
    expect(computeEfficacyFactor(10).source).toBe('model');
  });

  it('returns factor 0 for null, zero or negative GPA', () => {
    expect(computeEfficacyFactor(null)).toEqual({ factor: 0, source: 'model' });
    expect(computeEfficacyFactor(0)).toEqual({ factor: 0, source: 'model' });
    expect(computeEfficacyFactor(-3)).toEqual({ factor: 0, source: 'model' });
    expect(computeEfficacyFactor(Number.NaN)).toEqual({ factor: 0, source: 'model' });
  });

  it('honors and clamps a manual override percentage', () => {
    expect(computeEfficacyFactor(5, 80)).toEqual({ factor: 0.8, source: 'override' });
    expect(computeEfficacyFactor(null, 150)).toEqual({ factor: 1, source: 'override' });
    expect(computeEfficacyFactor(12, -10)).toEqual({ factor: 0, source: 'override' });
    expect(computeEfficacyFactor(5, 0)).toEqual({ factor: 0, source: 'override' });
    // Override takes precedence over the model curve when present.
    expect(computeEfficacyFactor(2, 90).source).toBe('override');
    expect(computeEfficacyFactor(2, 90).factor).toBe(0.9);
  });

  it('supports custom curve parameters', () => {
    const custom = { minEfficacy: 0.5, maxEfficacy: 1.0, refMinGpa: 0, k: 0.5 };
    expect(computeEfficacyFactor(0.0001, null, custom).factor).toBeGreaterThan(0.5);
    expect(computeEfficacyFactor(2, null, custom).factor).toBeCloseTo(
      0.5 + 0.5 * (1 - Math.exp(-1)),
      8,
    );
  });
});

describe('generateEfficacyCurveSeries', () => {
  it('produces a monotonically increasing 1-12 GPA series in 0.5 increments', () => {
    const series = generateEfficacyCurveSeries();
    expect(series).toHaveLength(23);
    expect(series[0]).toEqual({ gpa: 1, efficacyPct: 45 });
    expect(series[series.length - 1]!.gpa).toBe(12);

    for (let i = 1; i < series.length; i++) {
      expect(series[i]!.gpa).toBeCloseTo(series[i - 1]!.gpa + 0.5, 6);
      expect(series[i]!.efficacyPct).toBeGreaterThan(series[i - 1]!.efficacyPct);
    }

    expect(series.find((p) => p.gpa === 2)!.efficacyPct).toBeCloseTo(62.5, 1);
    expect(series.find((p) => p.gpa === 3)!.efficacyPct).toBeCloseTo(74.0, 1);
    expect(series.find((p) => p.gpa === 5)!.efficacyPct).toBeCloseTo(86.5, 1);
    expect(series.find((p) => p.gpa === 8)!.efficacyPct).toBeCloseTo(93.3, 1);
    expect(series.find((p) => p.gpa === 10)!.efficacyPct).toBeCloseTo(94.8, 1);
  });

  it('respects custom maxGpa and enforces safe step bounds', () => {
    const series = generateEfficacyCurveSeries(4, 1);
    expect(series.map((p) => p.gpa)).toEqual([1, 2, 3, 4]);
    expect(series[3]!.efficacyPct).toBeCloseTo(81.5, 1);

    const clamped = generateEfficacyCurveSeries(2, 0.01);
    expect(clamped[1]!.gpa).toBe(1.25);
  });
});
