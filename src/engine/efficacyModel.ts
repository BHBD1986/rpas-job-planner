import type { EfficacyCurveParams, EfficacyPoint } from '../types/results';

/**
 * Default Prairie pasture brush/herbicide coverage-efficacy curve (US GPA).
 * Calibrated roughly to: 2 GPA ~62.5%, 3 GPA ~74%, 5 GPA ~86.5%, 8 GPA ~93.3%, 10 GPA ~94.8%.
 */
export const DEFAULT_EFFICACY_CURVE: EfficacyCurveParams = {
  minEfficacy: 0.45,
  maxEfficacy: 0.96,
  refMinGpa: 1.0,
  k: 0.42,
};

export interface EfficacyResult {
  /** Efficacy multiplier in [0, 1]. */
  factor: number;
  source: 'model' | 'override';
}

export function computeEfficacyFactor(
  waterVolumeGpa: number | null,
  manualOverridePct?: number | null,
  curveParams: EfficacyCurveParams = DEFAULT_EFFICACY_CURVE,
): EfficacyResult {
  if (
    manualOverridePct !== null &&
    manualOverridePct !== undefined &&
    Number.isFinite(manualOverridePct)
  ) {
    const clamped = Math.min(100, Math.max(0, manualOverridePct));
    return { factor: clamped / 100, source: 'override' };
  }

  if (waterVolumeGpa === null || !Number.isFinite(waterVolumeGpa) || waterVolumeGpa <= 0) {
    return { factor: 0, source: 'model' };
  }

  const raw =
    curveParams.minEfficacy +
    (curveParams.maxEfficacy - curveParams.minEfficacy) *
      (1 - Math.exp(-curveParams.k * (waterVolumeGpa - curveParams.refMinGpa)));
  const clamped = Math.min(1, Math.max(0, raw));
  return { factor: clamped, source: 'model' };
}

export function generateEfficacyCurveSeries(
  maxGpa = 12,
  stepGpa = 0.5,
  curveParams: EfficacyCurveParams = DEFAULT_EFFICACY_CURVE,
): EfficacyPoint[] {
  const safeMax = Math.max(1, maxGpa);
  const safeStep = Math.max(0.25, stepGpa);
  const points: EfficacyPoint[] = [];

  for (let gpa = 1; gpa <= safeMax + 1e-9; gpa += safeStep) {
    const roundedGpa = Math.round(gpa * 100) / 100;
    const { factor } = computeEfficacyFactor(roundedGpa, null, curveParams);
    points.push({
      gpa: roundedGpa,
      efficacyPct: Math.round(factor * 1000) / 10,
    });
  }

  return points;
}
