import type { AircraftSpec, OwnershipParams } from '../types/equipment';
import type { BreakEvenPoint, OwnershipCostResult } from '../types/results';

/**
 * Resolve aircraft spec with any per-workspace custom overrides applied.
 */
export function resolveEffectiveAircraft(
  aircraft: AircraftSpec,
  override?: Partial<AircraftSpec>,
): AircraftSpec {
  if (!override) return aircraft;
  return { ...aircraft, ...override, id: aircraft.id };
}

/**
 * Full Western Canadian ag machinery ownership cost model.
 * Fixed costs amortize over `params.totalAnnualFarmAcres`.
 * Variable hourly costs convert to $/ac via `effectiveWorkRateAcPerHr`.
 */
export function computeOwnershipCosts(
  params: OwnershipParams,
  aircraft: AircraftSpec,
  effectiveWorkRateAcPerHr: number,
  customRatePerAc: number,
): OwnershipCostResult {
  const effectiveAircraft = resolveEffectiveAircraft(aircraft, params.customAircraftOverride);
  const batteryUnitPrice =
    params.batteryPriceOverrideCad !== null &&
    params.batteryPriceOverrideCad !== undefined &&
    Number.isFinite(params.batteryPriceOverrideCad)
      ? params.batteryPriceOverrideCad
      : effectiveAircraft.batteryPriceCad;

  const airframe = Math.max(0, effectiveAircraft.baseAirframeCad);
  const payloadKits =
    (params.includeSprayKit ? Math.max(0, effectiveAircraft.sprayKitCad) : 0) +
    (params.includeSpreaderKit ? Math.max(0, effectiveAircraft.spreaderKitCad) : 0);
  const batteries = Math.max(0, params.batteryCount) * Math.max(0, batteryUnitPrice);
  const charger = Math.max(0, params.chargerPriceCad);
  const generator = Math.max(0, params.generatorPriceCad);
  const mixingSystem = Math.max(0, params.mixingSystemCad);
  const truckTrailer = Math.max(0, params.truckTrailerOverrideCad);
  const totalCapEx =
    airframe + payloadKits + batteries + charger + generator + mixingSystem + truckTrailer;

  const usefulLife = Math.max(1, params.usefulLifeYears);
  const salvagePct = Math.min(1, Math.max(0, params.salvageValuePct));
  const salvageValueCad = totalCapEx * salvagePct;
  const depreciation = (totalCapEx - salvageValueCad) / usefulLife;
  const interest = ((totalCapEx + salvageValueCad) / 2) * Math.max(0, params.interestRate);
  const insurance = Math.max(0, params.annualInsuranceCad);
  const repairsFixed = Math.max(0, params.annualRepairsFixedCad);
  const licensingSfoc = Math.max(0, params.annualLicensingSfocCad);
  const storage = Math.max(0, params.annualStorageCad);
  const totalAnnualFixed =
    depreciation + interest + insurance + repairsFixed + licensingSfoc + storage;

  const annualAcres = Math.max(1, params.totalAnnualFarmAcres);
  const fixedCostPerAc = totalAnnualFixed / annualAcres;

  const operatorWage = Math.max(0, params.operatorWagePerHr);
  const generatorFuel = Math.max(0, params.genFuelLPerHr) * Math.max(0, params.fuelPricePerL);
  const batteryCycleReserve =
    effectiveAircraft.batteryRatedCycles > 0
      ? (Math.max(0, batteryUnitPrice) * Math.max(0, params.flightCyclesPerHr)) /
        effectiveAircraft.batteryRatedCycles
      : 0;
  const variableMaint = Math.max(0, params.variableMaintPerHr);
  const totalVariablePerHr = operatorWage + generatorFuel + batteryCycleReserve + variableMaint;

  const safeWorkRate = effectiveWorkRateAcPerHr > 0 ? effectiveWorkRateAcPerHr : 0;
  const variableCostPerAc = safeWorkRate > 0 ? totalVariablePerHr / safeWorkRate : 0;
  const totalCostPerAc = fixedCostPerAc + variableCostPerAc;

  let breakEvenAcres: number | null = null;
  let breakEvenStatus: 'ok' | 'never' = 'ok';
  let breakEvenReason: string | undefined;

  if (safeWorkRate <= 0) {
    breakEvenStatus = 'never';
    breakEvenReason = 'Enter a valid effective work rate (ac/hr) to calculate break-even acres.';
  } else if (customRatePerAc <= variableCostPerAc) {
    breakEvenStatus = 'never';
    breakEvenReason =
      'Never breaks even — variable operating cost per acre equals or exceeds the custom applicator rate.';
  } else {
    breakEvenAcres = totalAnnualFixed / (customRatePerAc - variableCostPerAc);
  }

  return {
    capEx: {
      airframe,
      payloadKits,
      batteries,
      charger,
      generator,
      mixingSystem,
      truckTrailer,
      totalCapEx,
    },
    annualFixed: {
      depreciation,
      interest,
      insurance,
      repairsFixed,
      licensingSfoc,
      storage,
      totalAnnualFixed,
    },
    variableHourly: {
      operatorWage,
      generatorFuel,
      batteryCycleReserve,
      variableMaint,
      totalVariablePerHr,
    },
    salvageValueCad,
    annualAcres,
    effectiveWorkRateAcPerHr: safeWorkRate,
    fixedCostPerAc,
    variableCostPerAc,
    totalCostPerAc,
    breakEvenAcres,
    breakEvenStatus,
    breakEvenReason,
  };
}

/**
 * Generates evenly spaced annual-acre utilization points for Break-Even Recharts curves.
 */
export function generateBreakEvenSeries(
  result: OwnershipCostResult,
  customRatePerAc: number,
  maxAcres?: number,
  pointCount = 30,
): BreakEvenPoint[] {
  const computedMax =
    maxAcres && maxAcres > 100
      ? maxAcres
      : Math.max(
          result.breakEvenAcres !== null ? result.breakEvenAcres * 2.5 : 2500,
          result.annualAcres * 1.6,
          2500,
        );
  const steps = Math.max(2, Math.floor(pointCount));
  const minAcres = 100;
  const span = Math.max(minAcres, computedMax) - minAcres;
  const points: BreakEvenPoint[] = [];

  for (let i = 0; i < steps; i++) {
    const acres = Math.round(minAcres + (span * i) / (steps - 1));
    points.push({
      acres,
      ownedTotalPerAc: result.annualFixed.totalAnnualFixed / acres + result.variableCostPerAc,
      ownedVariablePerAc: result.variableCostPerAc,
      customPerAc: customRatePerAc,
    });
  }

  return points;
}
