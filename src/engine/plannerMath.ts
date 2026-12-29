import type { CatalogData } from '../types/catalog';
import type { AircraftSpec, EquipmentProfile } from '../types/equipment';
import type {
  AlternativeMode,
  FallHerbicideScenario,
  MicronutrientScenario,
  PastureHerbicideScenario,
  PastureSeedScenario,
  ScenarioRecord,
} from '../types/planners';
import type {
  ComparisonRow,
  FlightResult,
  ScenarioCalculationResult,
  ZonePlanResult,
} from '../types/results';
import type { FieldRecord, ManagementZone } from '../types/workspace';
import { computeMultiYearEconomics } from './economicsEngine';
import { computeEfficacyFactor } from './efficacyModel';
import { computeFlightMetrics } from './flightPhysicsEngine';
import { computeOwnershipCosts, resolveEffectiveAircraft } from './ownershipEngine';

export interface ElementalConversionResult {
  /** Granular product weight required per acre (e.g. 20 lb per 1 lb actual Cu for 5% Cu). */
  productRateLbPerAc: number;
  /** Equivalent price per lb of granular product (e.g. $16.53 * 0.05 = $0.8265/lb). */
  pricePerLbProductCad: number;
  /** Product cost per acre (elementalRate * pricePerLbElement === productRate * pricePerLbProduct). */
  productCostPerAc: number;
}

/**
 * Convert an active elemental micronutrient rate (lb/ac) into actual granular product weight (lb/ac).
 * - Ruffin Tuff Cu 5% (`analysisFraction = 0.05`, `$16.53/lb-Cu`): 1 lb Cu = 20 lb product (`$0.8265/lb product`).
 * - AMP Boron 10 (`analysisFraction = 0.10`, `$12.00/lb-B`): 1 lb B = 10 lb product (`$1.20/lb product`).
 */
export function convertElementalToProduct(
  elementalRateLbPerAc: number,
  analysisFraction: number,
  pricePerLbElementCad: number,
): ElementalConversionResult {
  if (
    !Number.isFinite(elementalRateLbPerAc) ||
    !Number.isFinite(analysisFraction) ||
    analysisFraction <= 0 ||
    !Number.isFinite(pricePerLbElementCad)
  ) {
    return {
      productRateLbPerAc: 0,
      pricePerLbProductCad: 0,
      productCostPerAc: 0,
    };
  }
  const productRateLbPerAc = elementalRateLbPerAc / analysisFraction;
  const pricePerLbProductCad = pricePerLbElementCad * analysisFraction;
  const productCostPerAc = elementalRateLbPerAc * pricePerLbElementCad;
  return { productRateLbPerAc, pricePerLbProductCad, productCostPerAc };
}

function getAircraft(catalog: CatalogData, equipment: EquipmentProfile): AircraftSpec {
  const found =
    catalog.aircraft.find((a) => a.id === equipment.ownership.aircraftId) ??
    catalog.aircraft.find((a) => a.id === 'dji_t50') ??
    catalog.aircraft[0];
  if (!found) {
    throw new Error('Catalog contains no aircraft presets.');
  }
  return resolveEffectiveAircraft(found, equipment.ownership.customAircraftOverride);
}

function findZone(field: FieldRecord, zoneId: string): ManagementZone | undefined {
  return field.zones.find((z) => z.id === zoneId);
}

function calcCustomRpasJobCost(
  treatedAcres: number,
  ratePerAc: number,
  minimumJobCad: number,
  mobilizationFeeCad: number,
): number {
  if (treatedAcres <= 0) return 0;
  return Math.max(treatedAcres * ratePerAc, minimumJobCad) + mobilizationFeeCad;
}

function makeComparisonRow(params: {
  id: string;
  label: string;
  treatedAcres: number;
  productCostCad: number;
  applicationCostCad: number;
  mobilizationCostCad: number;
  tramplingLossCad: number;
  annualBenefitCad: number;
  econParams: ScenarioRecord['econ'];
  isIncomplete?: boolean;
  note?: string;
}): ComparisonRow {
  const totalCostCad =
    params.productCostCad +
    params.applicationCostCad +
    params.mobilizationCostCad +
    params.tramplingLossCad;
  const econ = computeMultiYearEconomics(totalCostCad, params.annualBenefitCad, params.econParams);
  return {
    id: params.id,
    label: params.label,
    treatedAcres: params.treatedAcres,
    productCostCad: params.productCostCad,
    applicationCostCad: params.applicationCostCad,
    mobilizationCostCad: params.mobilizationCostCad,
    tramplingLossCad: params.tramplingLossCad,
    totalCostCad,
    costPerTreatedAc: params.treatedAcres > 0 ? totalCostCad / params.treatedAcres : 0,
    annualBenefitCad: params.annualBenefitCad,
    npvCad: econ.npvCad,
    roiPct: econ.roiPct,
    simplePaybackYears: econ.simplePaybackYears,
    isIncomplete: params.isIncomplete,
    note: params.note,
  };
}

function alternativeLabel(mode: AlternativeMode): string {
  switch (mode) {
    case 'helicopter':
      return 'Helicopter Application';
    case 'custom_spin_spreader':
      return 'Custom Spin Spreader';
    case 'custom_floater':
      return 'Custom Floater';
    case 'custom_valmar':
      return 'Custom Valmar / Pneumatic';
    case 'do_nothing':
    default:
      return 'Do Nothing';
  }
}

function computeWeightedAvg(items: Array<{ weight: number; value: number | null }>): number | null {
  let totalWeight = 0;
  let weightedSum = 0;
  for (const item of items) {
    if (item.value !== null && Number.isFinite(item.value) && item.weight > 0) {
      totalWeight += item.weight;
      weightedSum += item.value * item.weight;
    }
  }
  return totalWeight > 0 ? weightedSum / totalWeight : null;
}

function buildCropGroundComparison(params: {
  scenario: MicronutrientScenario | FallHerbicideScenario;
  field: FieldRecord;
  spotAcres: number;
  spotProductCostCad: number;
  weightedProductCostPerAc: number;
  totalAnnualBenefitCad: number;
  isIncomplete: boolean;
}): { row: ComparisonRow; productSavingsCad: number } {
  const { scenario, field, spotAcres, spotProductCostCad, weightedProductCostPerAc } = params;
  const alt = scenario.alternative;
  const selectedMode: AlternativeMode =
    alt.selected === 'do_nothing' || alt.selected === 'helicopter'
      ? 'custom_spin_spreader'
      : alt.selected;

  const netFieldAcres = field.netTreatableAcres > 0 ? field.netTreatableAcres : spotAcres;
  const altAcres = alt.applyWholeField ? Math.max(netFieldAcres, spotAcres) : spotAcres;
  const altProductCostCad = alt.applyWholeField
    ? altAcres * weightedProductCostPerAc
    : spotProductCostCad;
  const wholeFieldProductCostCad = Math.max(netFieldAcres, spotAcres) * weightedProductCostPerAc;
  const productSavingsCad = Math.max(0, wholeFieldProductCostCad - spotProductCostCad);

  const applicationCostCad = altAcres * Math.max(0, alt.customRatePerAc);
  const mobilizationCostCad = altAcres > 0 ? Math.max(0, alt.mobilizationFeeCad) : 0;
  const tramplingLossCad =
    altAcres *
    Math.max(0, alt.cropValuePerAc) *
    (Math.min(100, Math.max(0, alt.tramplingLossPct)) / 100);

  const row = makeComparisonRow({
    id: selectedMode,
    label: `${alternativeLabel(selectedMode)} (${alt.applyWholeField ? 'Whole-Field' : 'Spot-Zone'})`,
    treatedAcres: altAcres,
    productCostCad: altProductCostCad,
    applicationCostCad,
    mobilizationCostCad,
    tramplingLossCad,
    annualBenefitCad: params.totalAnnualBenefitCad,
    econParams: scenario.econ,
    isIncomplete: params.isIncomplete,
  });

  return { row, productSavingsCad };
}

function finalizeScenario(params: {
  scenario: ScenarioRecord;
  zones: ZonePlanResult[];
  flight: FlightResult;
  equipment: EquipmentProfile;
  catalog: CatalogData;
  customRatePerAc: number;
  weightedProductRateLbPerAc: number | null;
  weightedWaterVolumeGpa: number | null;
  comparisonExtras: ComparisonRow[];
  spotVsWholeFieldProductSavingsCad?: number;
}): ScenarioCalculationResult {
  const missingReasons: string[] = [];
  for (const z of params.zones) {
    if (z.isIncomplete && z.missingReason && !missingReasons.includes(z.missingReason)) {
      missingReasons.push(z.missingReason);
    }
  }
  if (!params.flight.isValid && params.flight.missingReason && !missingReasons.includes(params.flight.missingReason)) {
    missingReasons.push(params.flight.missingReason);
  }

  const totalTreatedAcres = params.zones.reduce((sum, z) => sum + z.netAreaAcres, 0);
  const totalProductCostCad = params.zones.reduce((sum, z) => sum + z.totalProductCostCad, 0);
  const totalAnnualBenefitCad = params.zones.reduce((sum, z) => sum + z.expectedAnnualBenefitCad, 0);
  const aircraft = getAircraft(params.catalog, params.equipment);

  const ownership = computeOwnershipCosts(
    params.equipment.ownership,
    aircraft,
    params.flight.effectiveAcPerHr,
    params.customRatePerAc,
  );

  const ownedApplicationCostCad = ownership.totalCostPerAc * totalTreatedAcres;
  const customRpasApplicationCostCad = calcCustomRpasJobCost(
    totalTreatedAcres,
    params.customRatePerAc,
    params.equipment.customRpas.minimumJobCad,
    params.equipment.customRpas.mobilizationFeeCad,
  );

  const totalOwnedJobCostCad = totalProductCostCad + ownedApplicationCostCad;
  const totalCustomJobCostCad = totalProductCostCad + customRpasApplicationCostCad;
  const isComplete = missingReasons.length === 0 && totalTreatedAcres > 0;

  const economicsOwned = computeMultiYearEconomics(
    totalOwnedJobCostCad,
    totalAnnualBenefitCad,
    params.scenario.econ,
  );
  const economicsCustom = computeMultiYearEconomics(
    totalCustomJobCostCad,
    totalAnnualBenefitCad,
    params.scenario.econ,
  );

  const ownedRow = makeComparisonRow({
    id: 'owned_rpas',
    label: 'Owned RPAS',
    treatedAcres: totalTreatedAcres,
    productCostCad: totalProductCostCad,
    applicationCostCad: ownedApplicationCostCad,
    mobilizationCostCad: 0,
    tramplingLossCad: 0,
    annualBenefitCad: totalAnnualBenefitCad,
    econParams: params.scenario.econ,
    isIncomplete: !isComplete,
  });

  const customRow = makeComparisonRow({
    id: 'custom_rpas',
    label: 'Custom RPAS Applicator',
    treatedAcres: totalTreatedAcres,
    productCostCad: totalProductCostCad,
    applicationCostCad:
      totalTreatedAcres > 0
        ? Math.max(totalTreatedAcres * params.customRatePerAc, params.equipment.customRpas.minimumJobCad)
        : 0,
    mobilizationCostCad: totalTreatedAcres > 0 ? params.equipment.customRpas.mobilizationFeeCad : 0,
    tramplingLossCad: 0,
    annualBenefitCad: totalAnnualBenefitCad,
    econParams: params.scenario.econ,
    isIncomplete: !isComplete,
  });

  return {
    isComplete,
    missingReasons,
    totalTreatedAcres,
    totalProductCostCad,
    weightedProductRateLbPerAc: params.weightedProductRateLbPerAc,
    weightedWaterVolumeGpa: params.weightedWaterVolumeGpa,
    flight: params.flight,
    ownership,
    customRpasApplicationCostCad,
    ownedApplicationCostCad,
    totalOwnedJobCostCad,
    totalCustomJobCostCad,
    totalAnnualBenefitCad,
    economicsOwned,
    economicsCustom,
    zones: params.zones,
    comparisonRows: [ownedRow, customRow, ...params.comparisonExtras],
    spotVsWholeFieldProductSavingsCad: params.spotVsWholeFieldProductSavingsCad,
  };
}

/**
 * Planner 1 — Tame Pasture Overseeding (Spreader).
 * Compares Owned RPAS vs. Custom RPAS vs. Helicopter vs. Do Nothing.
 */
export function computePastureSeedScenario(
  scenario: PastureSeedScenario,
  field: FieldRecord,
  equipment: EquipmentProfile,
  catalog: CatalogData,
  avgFerryDistM = 200,
): ScenarioCalculationResult {
  const aircraft = getAircraft(catalog, equipment);
  const densityPairs: Array<{ weight: number; density: number }> = [];

  const zones: ZonePlanResult[] = scenario.zonesConfig.map((zc) => {
    const zone = findZone(field, zc.zoneId);
    const acres = zone?.netAreaAcres ?? 0;
    let totalLbPerAc = 0;
    let costPerAc = 0;
    const names: string[] = [];

    for (const entry of zc.speciesMix) {
      const spec = catalog.pastureSeeds.find((s) => s.id === entry.speciesId);
      const pricePerLb =
        entry.priceOverrideCad !== null &&
        entry.priceOverrideCad !== undefined &&
        Number.isFinite(entry.priceOverrideCad)
          ? entry.priceOverrideCad
          : (spec?.defaultPricePerLbCad ?? 0);
      const lb = Math.max(0, entry.lbPerAc);
      totalLbPerAc += lb;
      costPerAc += lb * pricePerLb;
      if (spec) names.push(spec.name);
      if (lb > 0 && spec) {
        densityPairs.push({ weight: lb * Math.max(acres, 1), density: spec.bulkDensityKgPerL });
      }
    }

    const isIncomplete = totalLbPerAc <= 0;
    return {
      zoneId: zc.zoneId,
      zoneName: zone?.name ?? zc.zoneId,
      netAreaAcres: acres,
      productName: names.length > 0 ? names.join(' + ') : 'No species selected',
      appliedProductRatePerAc: totalLbPerAc > 0 ? totalLbPerAc : null,
      productCostPerAc: costPerAc,
      totalProductCostCad: costPerAc * acres,
      totalProductQty: totalLbPerAc * acres,
      expectedAnnualBenefitCad:
        Math.max(0, zc.expectedForageGainPerYr) * scenario.econ.commodityPricePerUnit * acres,
      isIncomplete,
      missingReason: isIncomplete ? 'Add at least one pasture seed species and rate.' : undefined,
    };
  });

  const totalTreatedAcres = zones.reduce((s, z) => s + z.netAreaAcres, 0);
  const totalProductCostCad = zones.reduce((s, z) => s + z.totalProductCostCad, 0);
  const totalAnnualBenefitCad = zones.reduce((s, z) => s + z.expectedAnnualBenefitCad, 0);
  const weightedRate = computeWeightedAvg(
    zones.map((z) => ({ weight: z.netAreaAcres, value: z.appliedProductRatePerAc })),
  );
  const totalDensityWeight = densityPairs.reduce((s, p) => s + p.weight, 0);
  const weightedDensity =
    totalDensityWeight > 0
      ? densityPairs.reduce((s, p) => s + p.density * p.weight, 0) / totalDensityWeight
      : 0.55;

  const flight = computeFlightMetrics({
    mode: 'spreader',
    aircraft,
    treatedAcres: totalTreatedAcres,
    productRateLbPerAc: weightedRate,
    materialDensityKgPerL: weightedDensity,
    avgFerryDistM,
    turnaroundMin: equipment.ownership.turnaroundMin,
  });

  const heliRate =
    scenario.alternative.selected === 'helicopter'
      ? scenario.alternative.customRatePerAc
      : catalog.benchmarkRates.helicopterPerAc;
  const heliMob =
    scenario.alternative.selected === 'helicopter'
      ? scenario.alternative.mobilizationFeeCad
      : catalog.benchmarkRates.helicopterMobFeeCad;

  const comparisonExtras: ComparisonRow[] = [
    makeComparisonRow({
      id: 'helicopter',
      label: 'Helicopter Application',
      treatedAcres: totalTreatedAcres,
      productCostCad: totalProductCostCad,
      applicationCostCad: totalTreatedAcres * Math.max(0, heliRate),
      mobilizationCostCad: totalTreatedAcres > 0 ? Math.max(0, heliMob) : 0,
      tramplingLossCad: 0,
      annualBenefitCad: totalAnnualBenefitCad,
      econParams: scenario.econ,
      isIncomplete: !flight.isValid,
    }),
    makeComparisonRow({
      id: 'do_nothing',
      label: 'Do Nothing',
      treatedAcres: 0,
      productCostCad: 0,
      applicationCostCad: 0,
      mobilizationCostCad: 0,
      tramplingLossCad: 0,
      annualBenefitCad: 0,
      econParams: scenario.econ,
    }),
  ];

  return finalizeScenario({
    scenario,
    zones,
    flight,
    equipment,
    catalog,
    customRatePerAc: equipment.customRpas.seedingRatePerAc,
    weightedProductRateLbPerAc: weightedRate,
    weightedWaterVolumeGpa: null,
    comparisonExtras,
  });
}

/**
 * Planner 2 — Soil Micronutrient Application (Spreader, Wheat-Canola-Barley).
 * Converts elemental rate -> granular product weight before flight physics and comparison.
 */
export function computeMicronutrientScenario(
  scenario: MicronutrientScenario,
  field: FieldRecord,
  equipment: EquipmentProfile,
  catalog: CatalogData,
  avgFerryDistM = 200,
): ScenarioCalculationResult {
  const aircraft = getAircraft(catalog, equipment);
  const densityPairs: Array<{ weight: number; density: number }> = [];

  const zones: ZonePlanResult[] = scenario.zonesConfig.map((zc) => {
    const zone = findZone(field, zc.zoneId);
    const acres = zone?.netAreaAcres ?? 0;
    const spec = catalog.micronutrients.find((m) => m.id === zc.productId);
    const elementalRate = zc.elementalRateLbPerAc;

    const missingProduct = !spec || spec.analysisFraction <= 0;
    const missingRate = elementalRate === null || !Number.isFinite(elementalRate) || elementalRate <= 0;
    const isIncomplete = missingProduct || missingRate;

    if (isIncomplete || !spec || elementalRate === null) {
      return {
        zoneId: zc.zoneId,
        zoneName: zone?.name ?? zc.zoneId,
        netAreaAcres: acres,
        productName: spec?.name ?? 'Select micronutrient',
        appliedProductRatePerAc: null,
        elementalRateLbPerAc: elementalRate,
        analysisFraction: spec?.analysisFraction ?? null,
        pricePerLbElementCad: spec?.pricePerLbElementCad ?? null,
        pricePerLbProductCad: null,
        productCostPerAc: 0,
        totalProductCostCad: 0,
        totalProductQty: 0,
        expectedAnnualBenefitCad: 0,
        isIncomplete: true,
        missingReason: missingProduct
          ? 'Enter a valid micronutrient analysis percentage.'
          : 'Enter elemental nutrient rate (lb/ac).',
      };
    }

    const conv = convertElementalToProduct(
      elementalRate,
      spec.analysisFraction,
      spec.pricePerLbElementCad,
    );
    densityPairs.push({ weight: conv.productRateLbPerAc * Math.max(acres, 1), density: spec.bulkDensityKgPerL });

    const yieldGain = Math.max(0, zc.expectedYieldGainBuPerAc ?? 0);
    return {
      zoneId: zc.zoneId,
      zoneName: zone?.name ?? zc.zoneId,
      netAreaAcres: acres,
      productName: spec.name,
      appliedProductRatePerAc: conv.productRateLbPerAc,
      elementalRateLbPerAc: elementalRate,
      analysisFraction: spec.analysisFraction,
      pricePerLbElementCad: spec.pricePerLbElementCad,
      pricePerLbProductCad: conv.pricePerLbProductCad,
      productCostPerAc: conv.productCostPerAc,
      totalProductCostCad: conv.productCostPerAc * acres,
      totalProductQty: conv.productRateLbPerAc * acres,
      expectedAnnualBenefitCad: yieldGain * scenario.econ.commodityPricePerUnit * acres,
      isIncomplete: false,
    };
  });

  const totalTreatedAcres = zones.reduce((s, z) => s + z.netAreaAcres, 0);
  const totalProductCostCad = zones.reduce((s, z) => s + z.totalProductCostCad, 0);
  const totalAnnualBenefitCad = zones.reduce((s, z) => s + z.expectedAnnualBenefitCad, 0);
  const weightedProductRate = computeWeightedAvg(
    zones.map((z) => ({ weight: z.netAreaAcres, value: z.appliedProductRatePerAc })),
  );
  const weightedCostPerAc = totalTreatedAcres > 0 ? totalProductCostCad / totalTreatedAcres : 0;

  const totalDensityWeight = densityPairs.reduce((s, p) => s + p.weight, 0);
  const weightedDensity =
    totalDensityWeight > 0
      ? densityPairs.reduce((s, p) => s + p.density * p.weight, 0) / totalDensityWeight
      : 1.05;

  const flight = computeFlightMetrics({
    mode: 'spreader',
    aircraft,
    treatedAcres: totalTreatedAcres,
    productRateLbPerAc: weightedProductRate,
    materialDensityKgPerL: weightedDensity,
    avgFerryDistM,
    turnaroundMin: equipment.ownership.turnaroundMin,
  });

  const ground = buildCropGroundComparison({
    scenario,
    field,
    spotAcres: totalTreatedAcres,
    spotProductCostCad: totalProductCostCad,
    weightedProductCostPerAc: weightedCostPerAc,
    totalAnnualBenefitCad,
    isIncomplete: !flight.isValid || zones.some((z) => z.isIncomplete),
  });

  return finalizeScenario({
    scenario,
    zones,
    flight,
    equipment,
    catalog,
    customRatePerAc: equipment.customRpas.spreadRatePerAc,
    weightedProductRateLbPerAc: weightedProductRate,
    weightedWaterVolumeGpa: null,
    comparisonExtras: [ground.row],
    spotVsWholeFieldProductSavingsCad: ground.productSavingsCad,
  });
}

/**
 * Planner 3 — Fall Applied Granular Herbicide (Spreader ahead of heavy harrows).
 * Rates start null for Alberta Blue Book lookup.
 */
export function computeFallHerbicideScenario(
  scenario: FallHerbicideScenario,
  field: FieldRecord,
  equipment: EquipmentProfile,
  catalog: CatalogData,
  avgFerryDistM = 200,
): ScenarioCalculationResult {
  const aircraft = getAircraft(catalog, equipment);
  const densityPairs: Array<{ weight: number; density: number }> = [];

  const zones: ZonePlanResult[] = scenario.zonesConfig.map((zc) => {
    const zone = findZone(field, zc.zoneId);
    const acres = zone?.netAreaAcres ?? 0;
    const spec = catalog.fallGranularHerbicides.find((h) => h.id === zc.productId);
    const rate = zc.productRateLbPerAc;

    if (!spec || rate === null || !Number.isFinite(rate) || rate <= 0) {
      return {
        zoneId: zc.zoneId,
        zoneName: zone?.name ?? zc.zoneId,
        netAreaAcres: acres,
        productName: spec?.name ?? 'Select herbicide',
        appliedProductRatePerAc: null,
        productCostPerAc: 0,
        totalProductCostCad: 0,
        totalProductQty: 0,
        expectedAnnualBenefitCad: 0,
        isIncomplete: true,
        missingReason: 'Look up granular herbicide rate (lb/ac) in the Alberta Blue Book.',
      };
    }

    const costPerAc = rate * spec.defaultPricePerLbCad;
    densityPairs.push({ weight: rate * Math.max(acres, 1), density: spec.bulkDensityKgPerL });
    const yieldGain = Math.max(0, zc.expectedYieldGainBuPerAc ?? 0);

    return {
      zoneId: zc.zoneId,
      zoneName: zone?.name ?? zc.zoneId,
      netAreaAcres: acres,
      productName: spec.name,
      appliedProductRatePerAc: rate,
      pricePerLbProductCad: spec.defaultPricePerLbCad,
      productCostPerAc: costPerAc,
      totalProductCostCad: costPerAc * acres,
      totalProductQty: rate * acres,
      expectedAnnualBenefitCad: yieldGain * scenario.econ.commodityPricePerUnit * acres,
      isIncomplete: false,
    };
  });

  const totalTreatedAcres = zones.reduce((s, z) => s + z.netAreaAcres, 0);
  const totalProductCostCad = zones.reduce((s, z) => s + z.totalProductCostCad, 0);
  const totalAnnualBenefitCad = zones.reduce((s, z) => s + z.expectedAnnualBenefitCad, 0);
  const weightedProductRate = computeWeightedAvg(
    zones.map((z) => ({ weight: z.netAreaAcres, value: z.appliedProductRatePerAc })),
  );
  const weightedCostPerAc = totalTreatedAcres > 0 ? totalProductCostCad / totalTreatedAcres : 0;

  const totalDensityWeight = densityPairs.reduce((s, p) => s + p.weight, 0);
  const weightedDensity =
    totalDensityWeight > 0
      ? densityPairs.reduce((s, p) => s + p.density * p.weight, 0) / totalDensityWeight
      : 0.65;

  const flight = computeFlightMetrics({
    mode: 'spreader',
    aircraft,
    treatedAcres: totalTreatedAcres,
    productRateLbPerAc: weightedProductRate,
    materialDensityKgPerL: weightedDensity,
    avgFerryDistM,
    turnaroundMin: equipment.ownership.turnaroundMin,
  });

  const ground = buildCropGroundComparison({
    scenario,
    field,
    spotAcres: totalTreatedAcres,
    spotProductCostCad: totalProductCostCad,
    weightedProductCostPerAc: weightedCostPerAc,
    totalAnnualBenefitCad,
    isIncomplete: !flight.isValid || zones.some((z) => z.isIncomplete),
  });

  return finalizeScenario({
    scenario,
    zones,
    flight,
    equipment,
    catalog,
    customRatePerAc: equipment.customRpas.spreadRatePerAc,
    weightedProductRateLbPerAc: weightedProductRate,
    weightedWaterVolumeGpa: null,
    comparisonExtras: [ground.row],
    spotVsWholeFieldProductSavingsCad: ground.productSavingsCad,
  });
}

/**
 * Planner 4 — Tame Pasture Herbicide Application (Sprayer).
 * Product rate AND water volume start null for Alberta Blue Book lookup.
 * Water volume drives both flight logistics and the coverage/efficacy curve.
 */
export function computePastureHerbicideScenario(
  scenario: PastureHerbicideScenario,
  field: FieldRecord,
  equipment: EquipmentProfile,
  catalog: CatalogData,
  avgFerryDistM = 200,
): ScenarioCalculationResult {
  const aircraft = getAircraft(catalog, equipment);

  const zones: ZonePlanResult[] = scenario.zonesConfig.map((zc) => {
    const zone = findZone(field, zc.zoneId);
    const acres = zone?.netAreaAcres ?? 0;
    const spec = catalog.pastureHerbicides.find((h) => h.id === zc.productId);
    const missingRate =
      zc.productRatePerAc === null || !Number.isFinite(zc.productRatePerAc) || zc.productRatePerAc <= 0;
    const missingWater =
      zc.waterVolumeGpa === null || !Number.isFinite(zc.waterVolumeGpa) || zc.waterVolumeGpa <= 0;

    if (!spec || missingRate || missingWater) {
      return {
        zoneId: zc.zoneId,
        zoneName: zone?.name ?? zc.zoneId,
        netAreaAcres: acres,
        productName: spec?.name ?? 'Select pasture herbicide',
        appliedProductRatePerAc: zc.productRatePerAc,
        waterVolumeGpa: zc.waterVolumeGpa,
        efficacyFactor: null,
        efficacySource: null,
        productCostPerAc: spec?.pricePerAcCad ?? 0,
        totalProductCostCad: (spec?.pricePerAcCad ?? 0) * acres,
        totalProductQty: (zc.productRatePerAc ?? 0) * acres,
        expectedAnnualBenefitCad: 0,
        isIncomplete: true,
        missingReason:
          'Look up herbicide application rate and aerial water volume (GPA) in the Alberta Blue Book.',
      };
    }

    const eff = computeEfficacyFactor(zc.waterVolumeGpa, zc.manualEfficacyOverridePct);
    const effectiveGain = Math.max(0, zc.expectedForageGainPerYr) * eff.factor;

    return {
      zoneId: zc.zoneId,
      zoneName: zone?.name ?? zc.zoneId,
      netAreaAcres: acres,
      productName: spec.name,
      appliedProductRatePerAc: zc.productRatePerAc,
      waterVolumeGpa: zc.waterVolumeGpa,
      efficacyFactor: eff.factor,
      efficacySource: eff.source,
      productCostPerAc: spec.pricePerAcCad,
      totalProductCostCad: spec.pricePerAcCad * acres,
      totalProductQty: (zc.productRatePerAc ?? 0) * acres,
      expectedAnnualBenefitCad: effectiveGain * scenario.econ.commodityPricePerUnit * acres,
      isIncomplete: false,
    };
  });

  const totalTreatedAcres = zones.reduce((s, z) => s + z.netAreaAcres, 0);
  const totalProductCostCad = zones.reduce((s, z) => s + z.totalProductCostCad, 0);
  const totalAnnualBenefitCad = zones.reduce((s, z) => s + z.expectedAnnualBenefitCad, 0);
  const weightedWaterGpa = computeWeightedAvg(
    zones.map((z) => ({ weight: z.netAreaAcres, value: z.waterVolumeGpa ?? null })),
  );

  const flight = computeFlightMetrics({
    mode: 'sprayer',
    aircraft,
    treatedAcres: totalTreatedAcres,
    waterVolumeGpa: weightedWaterGpa,
    materialDensityKgPerL: 1.0,
    avgFerryDistM,
    turnaroundMin: equipment.ownership.turnaroundMin,
  });

  const heliRate =
    scenario.alternative.selected === 'helicopter'
      ? scenario.alternative.customRatePerAc
      : catalog.benchmarkRates.helicopterPerAc;
  const heliMob =
    scenario.alternative.selected === 'helicopter'
      ? scenario.alternative.mobilizationFeeCad
      : catalog.benchmarkRates.helicopterMobFeeCad;

  const comparisonExtras: ComparisonRow[] = [
    makeComparisonRow({
      id: 'helicopter',
      label: 'Helicopter Application',
      treatedAcres: totalTreatedAcres,
      productCostCad: totalProductCostCad,
      applicationCostCad: totalTreatedAcres * Math.max(0, heliRate),
      mobilizationCostCad: totalTreatedAcres > 0 ? Math.max(0, heliMob) : 0,
      tramplingLossCad: 0,
      annualBenefitCad: totalAnnualBenefitCad,
      econParams: scenario.econ,
      isIncomplete: !flight.isValid || zones.some((z) => z.isIncomplete),
    }),
    makeComparisonRow({
      id: 'do_nothing',
      label: 'Do Nothing',
      treatedAcres: 0,
      productCostCad: 0,
      applicationCostCad: 0,
      mobilizationCostCad: 0,
      tramplingLossCad: 0,
      annualBenefitCad: 0,
      econParams: scenario.econ,
    }),
  ];

  return finalizeScenario({
    scenario,
    zones,
    flight,
    equipment,
    catalog,
    customRatePerAc: equipment.customRpas.sprayRatePerAc,
    weightedProductRateLbPerAc: null,
    weightedWaterVolumeGpa: weightedWaterGpa,
    comparisonExtras,
  });
}

export function computeScenario(
  scenario: ScenarioRecord,
  field: FieldRecord,
  equipment: EquipmentProfile,
  catalog: CatalogData,
  avgFerryDistM = 200,
): ScenarioCalculationResult {
  switch (scenario.plannerType) {
    case 'pasture_seed':
      return computePastureSeedScenario(scenario, field, equipment, catalog, avgFerryDistM);
    case 'micronutrient':
      return computeMicronutrientScenario(scenario, field, equipment, catalog, avgFerryDistM);
    case 'fall_herbicide':
      return computeFallHerbicideScenario(scenario, field, equipment, catalog, avgFerryDistM);
    case 'pasture_herbicide':
      return computePastureHerbicideScenario(scenario, field, equipment, catalog, avgFerryDistM);
  }
}
