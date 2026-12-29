import type { MultiYearEconParams } from '../types/planners';
import type { CashFlowYear, MultiYearEconResult } from '../types/results';

/**
 * Multi-year (1–10 yr) discounted cash flow analysis: NPV, ROI %, BCR, and simple payback.
 * Handles zero-cost and zero-benefit edge cases without returning NaN or Infinity.
 */
export function computeMultiYearEconomics(
  initialTotalCostCad: number,
  annualBenefitCad: number,
  params: MultiYearEconParams,
): MultiYearEconResult {
  const horizonYears = Math.min(10, Math.max(1, Math.round(params.horizonYears)));
  const discountRate = Math.max(0, Number.isFinite(params.discountRate) ? params.discountRate : 0);
  const cost = Number.isFinite(initialTotalCostCad) ? initialTotalCostCad : 0;
  const benefit = Number.isFinite(annualBenefitCad) ? annualBenefitCad : 0;

  const cashFlowByYear: CashFlowYear[] = [
    {
      year: 0,
      annualCost: cost,
      annualBenefit: 0,
      netCashFlow: -cost,
      cumulativeNominal: -cost,
      discountedNetCashFlow: -cost,
      cumulativeDiscounted: -cost,
    },
  ];

  let cumulativeNominal = -cost;
  let cumulativeDiscounted = -cost;
  let pvBenefitsCad = 0;

  for (let year = 1; year <= horizonYears; year++) {
    const discountFactor = Math.pow(1 + discountRate, year);
    const discountedBenefit = benefit / discountFactor;
    pvBenefitsCad += discountedBenefit;
    cumulativeNominal += benefit;
    cumulativeDiscounted += discountedBenefit;

    cashFlowByYear.push({
      year,
      annualCost: 0,
      annualBenefit: benefit,
      netCashFlow: benefit,
      cumulativeNominal,
      discountedNetCashFlow: discountedBenefit,
      cumulativeDiscounted,
    });
  }

  const totalNominalBenefitCad = benefit * horizonYears;
  const netGainNominalCad = totalNominalBenefitCad - cost;
  const npvCad = pvBenefitsCad - cost;

  const roiPct = cost > 0 ? (netGainNominalCad / cost) * 100 : null;
  const bcr = cost > 0 ? pvBenefitsCad / cost : null;
  const simplePaybackYears =
    benefit > 0 ? (cost > 0 ? cost / benefit : 0) : null;

  return {
    horizonYears,
    discountRate,
    initialTotalCostCad: cost,
    annualBenefitCad: benefit,
    totalNominalBenefitCad,
    pvBenefitsCad,
    npvCad,
    netGainNominalCad,
    roiPct,
    bcr,
    simplePaybackYears,
    cashFlowByYear,
  };
}
