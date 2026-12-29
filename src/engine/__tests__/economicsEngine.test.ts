import { describe, expect, it } from 'vitest';
import type { MultiYearEconParams } from '../../types/planners';
import { computeMultiYearEconomics } from '../economicsEngine';

function makeParams(overrides: Partial<MultiYearEconParams> = {}): MultiYearEconParams {
  return {
    horizonYears: 5,
    discountRate: 0.1,
    commodityName: 'Wheat',
    commodityPricePerUnit: 7.25,
    commodityUnit: 'bu',
    ...overrides,
  };
}

describe('computeMultiYearEconomics', () => {
  it('computes a 5-year NPV, ROI, BCR and payback at 10% discount', () => {
    const result = computeMultiYearEconomics(10000, 3000, makeParams());

    const pvAnnuity = 3000 * ((1 - Math.pow(1.1, -5)) / 0.1);
    expect(result.horizonYears).toBe(5);
    expect(result.discountRate).toBe(0.1);
    expect(result.totalNominalBenefitCad).toBe(15000);
    expect(result.pvBenefitsCad).toBeCloseTo(pvAnnuity, 6);
    expect(result.pvBenefitsCad).toBeCloseTo(11372.3603, 3);
    expect(result.npvCad).toBeCloseTo(1372.3603, 3);
    expect(result.netGainNominalCad).toBe(5000);
    expect(result.roiPct).toBeCloseTo(50, 8);
    expect(result.bcr).toBeCloseTo(1.13723603, 5);
    expect(result.simplePaybackYears).toBeCloseTo(3.3333333333, 8);

    expect(result.cashFlowByYear).toHaveLength(6);
    expect(result.cashFlowByYear[0]).toEqual({
      year: 0,
      annualCost: 10000,
      annualBenefit: 0,
      netCashFlow: -10000,
      cumulativeNominal: -10000,
      discountedNetCashFlow: -10000,
      cumulativeDiscounted: -10000,
    });
    expect(result.cashFlowByYear[1]!.annualCost).toBe(0);
    expect(result.cashFlowByYear[1]!.annualBenefit).toBe(3000);
    expect(result.cashFlowByYear[1]!.discountedNetCashFlow).toBeCloseTo(3000 / 1.1, 8);
    expect(result.cashFlowByYear[5]!.cumulativeNominal).toBe(5000);
    expect(result.cashFlowByYear[5]!.cumulativeDiscounted).toBeCloseTo(1372.3603, 3);
  });

  it('computes a 10-year NPV at 5% discount', () => {
    const result = computeMultiYearEconomics(
      10000,
      2000,
      makeParams({ horizonYears: 10, discountRate: 0.05 }),
    );

    const pvAnnuity = 2000 * ((1 - Math.pow(1.05, -10)) / 0.05);
    expect(result.horizonYears).toBe(10);
    expect(result.cashFlowByYear).toHaveLength(11);
    expect(result.totalNominalBenefitCad).toBe(20000);
    expect(result.pvBenefitsCad).toBeCloseTo(pvAnnuity, 6);
    expect(result.pvBenefitsCad).toBeCloseTo(15443.4699, 3);
    expect(result.npvCad).toBeCloseTo(5443.4699, 3);
    expect(result.netGainNominalCad).toBe(10000);
    expect(result.roiPct).toBeCloseTo(100, 8);
    expect(result.bcr).toBeCloseTo(1.54434699, 5);
    expect(result.simplePaybackYears).toBe(5);
    expect(result.cashFlowByYear[10]!.cumulativeNominal).toBe(10000);
    expect(result.cashFlowByYear[10]!.cumulativeDiscounted).toBeCloseTo(5443.4699, 3);
  });

  it('handles zero initial cost without NaN or Infinity', () => {
    const result = computeMultiYearEconomics(
      0,
      1000,
      makeParams({ horizonYears: 5, discountRate: 0.05 }),
    );

    expect(result.initialTotalCostCad).toBe(0);
    expect(result.npvCad).toBeCloseTo(result.pvBenefitsCad, 10);
    expect(result.pvBenefitsCad).toBeGreaterThan(4000);
    expect(result.netGainNominalCad).toBe(5000);
    expect(result.roiPct).toBeNull();
    expect(result.bcr).toBeNull();
    expect(result.simplePaybackYears).toBe(0);
    expect(Number.isFinite(result.npvCad)).toBe(true);
    expect(result.cashFlowByYear[0]!.cumulativeDiscounted).toBeCloseTo(0, 10);
  });

  it('handles zero annual benefit with a positive cost', () => {
    const result = computeMultiYearEconomics(
      5000,
      0,
      makeParams({ horizonYears: 5, discountRate: 0.1 }),
    );

    expect(result.totalNominalBenefitCad).toBe(0);
    expect(result.pvBenefitsCad).toBe(0);
    expect(result.npvCad).toBe(-5000);
    expect(result.netGainNominalCad).toBe(-5000);
    expect(result.roiPct).toBe(-100);
    expect(result.bcr).toBe(0);
    expect(result.simplePaybackYears).toBeNull();
    expect(result.cashFlowByYear[5]!.cumulativeNominal).toBe(-5000);
    expect(result.cashFlowByYear[5]!.cumulativeDiscounted).toBe(-5000);
  });

  it('handles zero cost and zero benefit safely', () => {
    const result = computeMultiYearEconomics(0, 0, makeParams({ horizonYears: 5 }));
    expect(result.npvCad).toBe(0);
    expect(result.pvBenefitsCad).toBe(0);
    expect(result.netGainNominalCad).toBe(0);
    expect(result.roiPct).toBeNull();
    expect(result.bcr).toBeNull();
    expect(result.simplePaybackYears).toBeNull();
    expect(result.cashFlowByYear).toHaveLength(6);
    expect(result.cashFlowByYear.every((y) => Number.isFinite(y.cumulativeDiscounted))).toBe(true);
  });

  it('clamps the horizon to 1-10 years and negative discount rates to 0', () => {
    expect(computeMultiYearEconomics(1000, 500, makeParams({ horizonYears: 0 })).horizonYears).toBe(1);
    expect(computeMultiYearEconomics(1000, 500, makeParams({ horizonYears: 25 })).horizonYears).toBe(10);
    expect(computeMultiYearEconomics(1000, 500, makeParams({ horizonYears: 7.4 })).horizonYears).toBe(7);

    const negativeDiscount = computeMultiYearEconomics(
      1000,
      500,
      makeParams({ horizonYears: 5, discountRate: -0.05 }),
    );
    expect(negativeDiscount.discountRate).toBe(0);
    expect(negativeDiscount.pvBenefitsCad).toBe(2500);
    expect(negativeDiscount.npvCad).toBe(1500);
  });
});
