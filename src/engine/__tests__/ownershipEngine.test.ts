import { describe, expect, it } from 'vitest';
import { getEffectiveCatalog, getAircraftById } from '../../data/catalogHelpers';
import type { OwnershipParams } from '../../types/equipment';
import {
  computeOwnershipCosts,
  generateBreakEvenSeries,
  resolveEffectiveAircraft,
} from '../ownershipEngine';

const catalog = getEffectiveCatalog();
const t50 = getAircraftById(catalog, 'dji_t50')!;

function makeParams(overrides: Partial<OwnershipParams> = {}): OwnershipParams {
  return {
    aircraftId: 'dji_t50',
    includeSprayKit: false,
    includeSpreaderKit: false,
    batteryCount: 4,
    batteryPriceOverrideCad: null,
    chargerPriceCad: 1200,
    generatorPriceCad: 3000,
    mixingSystemCad: 800,
    truckTrailerOverrideCad: 6000,
    totalAnnualFarmAcres: 2000,
    usefulLifeYears: 5,
    salvageValuePct: 0.2,
    interestRate: 0.07,
    annualInsuranceCad: 1500,
    annualRepairsFixedCad: 1200,
    annualLicensingSfocCad: 500,
    annualStorageCad: 1000,
    operatorWagePerHr: 25,
    genFuelLPerHr: 3.5,
    fuelPricePerL: 1.6,
    variableMaintPerHr: 4,
    flightCyclesPerHr: 4,
    turnaroundMin: 5,
    ...overrides,
  };
}

describe('resolveEffectiveAircraft', () => {
  it('merges overrides while preserving the base aircraft id', () => {
    const resolved = resolveEffectiveAircraft(t50, {
      id: 'should-not-replace-id',
      maxPayloadKg: 60,
      sprayKitCad: 1800,
    });
    expect(resolved.id).toBe('dji_t50');
    expect(resolved.maxPayloadKg).toBe(60);
    expect(resolved.sprayKitCad).toBe(1800);
    expect(resolved.model).toBe(t50.model);
    expect(resolveEffectiveAircraft(t50)).toBe(t50);
  });
});

describe('computeOwnershipCosts', () => {
  it('itemizes CapEx, annual fixed costs, variable hourly costs and per-acre costs', () => {
    const result = computeOwnershipCosts(makeParams(), t50, 12, 25);

    expect(result.capEx.airframe).toBe(24399);
    expect(result.capEx.payloadKits).toBe(0);
    expect(result.capEx.batteries).toBe(10400); // 4 x $2,600
    expect(result.capEx.charger).toBe(1200);
    expect(result.capEx.generator).toBe(3000);
    expect(result.capEx.mixingSystem).toBe(800);
    expect(result.capEx.truckTrailer).toBe(6000);
    expect(result.capEx.totalCapEx).toBe(45799);

    expect(result.salvageValueCad).toBeCloseTo(9159.8, 6);
    expect(result.annualFixed.depreciation).toBeCloseTo(7327.84, 6);
    expect(result.annualFixed.interest).toBeCloseTo(1923.558, 6);
    expect(result.annualFixed.insurance).toBe(1500);
    expect(result.annualFixed.repairsFixed).toBe(1200);
    expect(result.annualFixed.licensingSfoc).toBe(500);
    expect(result.annualFixed.storage).toBe(1000);
    expect(result.annualFixed.totalAnnualFixed).toBeCloseTo(13451.398, 6);

    expect(result.annualAcres).toBe(2000);
    expect(result.fixedCostPerAc).toBeCloseTo(6.725699, 6);

    expect(result.variableHourly.operatorWage).toBe(25);
    expect(result.variableHourly.generatorFuel).toBeCloseTo(5.6, 8);
    expect(result.variableHourly.batteryCycleReserve).toBeCloseTo(6.9333333333, 6);
    expect(result.variableHourly.variableMaint).toBe(4);
    expect(result.variableHourly.totalVariablePerHr).toBeCloseTo(41.5333333333, 6);

    expect(result.effectiveWorkRateAcPerHr).toBe(12);
    expect(result.variableCostPerAc).toBeCloseTo(3.4611111111, 6);
    expect(result.totalCostPerAc).toBeCloseTo(10.1868101111, 6);

    expect(result.breakEvenStatus).toBe('ok');
    expect(result.breakEvenAcres).not.toBeNull();
    expect(result.breakEvenAcres!).toBeCloseTo(624.5168016508, 6);
    expect(result.breakEvenReason).toBeUndefined();
  });

  it('includes selected payload kits and honors the battery price override', () => {
    const result = computeOwnershipCosts(
      makeParams({
        includeSprayKit: true,
        includeSpreaderKit: true,
        customAircraftOverride: { sprayKitCad: 1800, spreaderKitCad: 2400 },
        batteryPriceOverrideCad: 3000,
      }),
      t50,
      12,
      25,
    );
    expect(result.capEx.payloadKits).toBe(4200);
    expect(result.capEx.batteries).toBe(12000);
    expect(result.capEx.totalCapEx).toBe(24399 + 4200 + 12000 + 1200 + 3000 + 800 + 6000);
  });

  it('returns breakEvenAcres null with status never when custom rate <= variable cost per ac', () => {
    const base = computeOwnershipCosts(makeParams(), t50, 12, 25);
    const atCost = computeOwnershipCosts(makeParams(), t50, 12, base.variableCostPerAc);
    const belowCost = computeOwnershipCosts(makeParams(), t50, 12, 2);

    for (const result of [atCost, belowCost]) {
      expect(result.breakEvenAcres).toBeNull();
      expect(result.breakEvenStatus).toBe('never');
      expect(result.breakEvenReason).toContain('Never breaks even');
    }
  });

  it('handles a zero/negative effective work rate without dividing by zero', () => {
    const result = computeOwnershipCosts(makeParams(), t50, 0, 25);
    expect(result.effectiveWorkRateAcPerHr).toBe(0);
    expect(result.variableCostPerAc).toBe(0);
    expect(result.totalCostPerAc).toBeCloseTo(result.fixedCostPerAc, 10);
    expect(result.breakEvenAcres).toBeNull();
    expect(result.breakEvenStatus).toBe('never');
    expect(result.breakEvenReason).toContain('effective work rate');
  });

  it('clamps annual farm acres to at least 1 and useful life to at least 1 year', () => {
    const result = computeOwnershipCosts(
      makeParams({ totalAnnualFarmAcres: 0, usefulLifeYears: 0, salvageValuePct: 1.5 }),
      t50,
      10,
      25,
    );
    expect(result.annualAcres).toBe(1);
    expect(result.fixedCostPerAc).toBeCloseTo(result.annualFixed.totalAnnualFixed, 10);
    expect(result.salvageValueCad).toBeCloseTo(result.capEx.totalCapEx, 10);
    expect(result.annualFixed.depreciation).toBe(0);
  });
});

describe('generateBreakEvenSeries', () => {
  it('generates 30 evenly spaced points from 100 ac through the computed span', () => {
    const result = computeOwnershipCosts(makeParams(), t50, 12, 25);
    const series = generateBreakEvenSeries(result, 25);

    expect(series).toHaveLength(30);
    expect(series[0]!.acres).toBe(100);
    expect(series[29]!.acres).toBe(3200); // max(624.52 * 2.5, 2000 * 1.6, 2500)
    expect(series[0]!.ownedTotalPerAc).toBeCloseTo(13451.398 / 100 + result.variableCostPerAc, 6);
    expect(series[0]!.ownedVariablePerAc).toBeCloseTo(result.variableCostPerAc, 10);
    expect(series[0]!.customPerAc).toBe(25);
    expect(series.every((p) => p.customPerAc === 25)).toBe(true);
    expect(series[15]!.acres).toBeGreaterThan(series[14]!.acres);
  });

  it('uses the explicit maxAcres when supplied above 100 ac', () => {
    const result = computeOwnershipCosts(makeParams(), t50, 12, 25);
    const series = generateBreakEvenSeries(result, 25, 5000, 25);
    expect(series).toHaveLength(25);
    expect(series[0]!.acres).toBe(100);
    expect(series[24]!.acres).toBe(5000);
  });

  it('still spans 2500 ac when break-even is unreachable', () => {
    const result = computeOwnershipCosts(
      makeParams({ totalAnnualFarmAcres: 100 }),
      t50,
      12,
      1,
    );
    expect(result.breakEvenAcres).toBeNull();
    const series = generateBreakEvenSeries(result, 1);
    expect(series).toHaveLength(30);
    expect(series[0]!.acres).toBe(100);
    expect(series[29]!.acres).toBe(2500);
  });
});
