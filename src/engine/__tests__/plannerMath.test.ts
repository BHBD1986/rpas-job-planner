import { describe, expect, it } from 'vitest';
import { getEffectiveCatalog, getMicroById } from '../../data/catalogHelpers';
import type { EquipmentProfile, OwnershipParams } from '../../types/equipment';
import type {
  FallHerbicideScenario,
  MicronutrientScenario,
  MultiYearEconParams,
  PastureHerbicideScenario,
  PastureSeedScenario,
} from '../../types/planners';
import type { FieldRecord, GeoPolygon } from '../../types/workspace';
import {
  computeFallHerbicideScenario,
  computeMicronutrientScenario,
  computePastureHerbicideScenario,
  computePastureSeedScenario,
  computeScenario,
  convertElementalToProduct,
} from '../plannerMath';

const catalog = getEffectiveCatalog();

const SQUARE: GeoPolygon = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
        [0, 0],
      ],
    ],
  },
};

function makeOwnership(overrides: Partial<OwnershipParams> = {}): OwnershipParams {
  return {
    aircraftId: 'dji_t50',
    includeSprayKit: true,
    includeSpreaderKit: true,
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

const equipment: EquipmentProfile = {
  mode: 'own',
  ownership: makeOwnership(),
  customRpas: {
    sprayRatePerAc: 18,
    spreadRatePerAc: 16,
    seedingRatePerAc: 16.5,
    mobilizationFeeCad: 100,
    minimumJobCad: 500,
  },
};

function makeEcon(overrides: Partial<MultiYearEconParams> = {}): MultiYearEconParams {
  return {
    horizonYears: 5,
    discountRate: 0.05,
    commodityName: 'Wheat',
    commodityPricePerUnit: 7.25,
    commodityUnit: 'bu',
    ...overrides,
  };
}

function makeAlternative(overrides: Partial<MicronutrientScenario['alternative']> = {}) {
  return {
    selected: 'custom_spin_spreader' as const,
    applyWholeField: false,
    customRatePerAc: 9.5,
    mobilizationFeeCad: 250,
    tramplingLossPct: 5,
    cropValuePerAc: 800,
    ...overrides,
  };
}

function makeField(
  zones: Array<{ id: string; acres: number }>,
  netTreatableAcres = 60,
  grossAreaAcres = 100,
): FieldRecord {
  return {
    id: 'field-test',
    name: 'Test Field',
    province: 'AB',
    legalLandDesc: 'NE-1-1-1-W4',
    cropOrPastureType: 'Tame pasture',
    boundary: SQUARE,
    grossAreaAcres,
    netTreatableAcres,
    obstacles: [],
    zones: zones.map((z) => ({
      id: z.id,
      name: `Zone ${z.id}`,
      color: '#22c55e',
      geometry: SQUARE,
      netAreaAcres: z.acres,
    })),
    stagingPoint: null,
    layers: [],
    scenarios: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const field30 = makeField([
  { id: 'zone-a', acres: 20 },
  { id: 'zone-b', acres: 10 },
]);

describe('convertElementalToProduct', () => {
  it('converts Ruffin Tuff Cu 5% elemental copper to granular product and cost', () => {
    const cu = getMicroById(catalog, 'ruffin_tuff_cu5')!;
    expect(cu.analysisFraction).toBe(0.05);
    expect(cu.pricePerLbElementCad).toBe(16.53);

    const oneLb = convertElementalToProduct(1, cu.analysisFraction, cu.pricePerLbElementCad);
    expect(oneLb.productRateLbPerAc).toBeCloseTo(20, 10);
    expect(oneLb.pricePerLbProductCad).toBeCloseTo(0.8265, 10);
    expect(oneLb.productCostPerAc).toBeCloseTo(16.53, 10);

    const twoLb = convertElementalToProduct(2, cu.analysisFraction, cu.pricePerLbElementCad);
    expect(twoLb.productRateLbPerAc).toBeCloseTo(40, 10);
    expect(twoLb.pricePerLbProductCad).toBeCloseTo(0.8265, 10);
    expect(twoLb.productCostPerAc).toBeCloseTo(33.06, 10);
  });

  it('converts AMP Boron 10 elemental boron to granular product and cost', () => {
    const b = getMicroById(catalog, 'amp_boron_10')!;
    expect(b.analysisFraction).toBe(0.1);
    expect(b.pricePerLbElementCad).toBe(12);

    const oneLb = convertElementalToProduct(1, b.analysisFraction, b.pricePerLbElementCad);
    expect(oneLb.productRateLbPerAc).toBeCloseTo(10, 10);
    expect(oneLb.pricePerLbProductCad).toBeCloseTo(1.2, 10);
    expect(oneLb.productCostPerAc).toBeCloseTo(12, 10);

    const twoLb = convertElementalToProduct(2, b.analysisFraction, b.pricePerLbElementCad);
    expect(twoLb.productRateLbPerAc).toBeCloseTo(20, 10);
    expect(twoLb.productCostPerAc).toBeCloseTo(24, 10);
  });

  it('returns zeros for invalid analysis fraction or non-finite inputs', () => {
    expect(convertElementalToProduct(2, 0, 16.53)).toEqual({
      productRateLbPerAc: 0,
      pricePerLbProductCad: 0,
      productCostPerAc: 0,
    });
    expect(convertElementalToProduct(Number.NaN, 0.05, 16.53)).toEqual({
      productRateLbPerAc: 0,
      pricePerLbProductCad: 0,
      productCostPerAc: 0,
    });
  });
});

describe('computeMicronutrientScenario', () => {
  const makeScenario = (
    applyWholeField: boolean,
    zonesConfig: MicronutrientScenario['zonesConfig'] = [
      {
        zoneId: 'zone-a',
        productId: 'ruffin_tuff_cu5',
        elementalRateLbPerAc: 2,
        expectedYieldGainBuPerAc: 5,
        yieldGainAutoCalculated: false,
      },
      {
        zoneId: 'zone-b',
        productId: 'amp_boron_10',
        elementalRateLbPerAc: 1,
        expectedYieldGainBuPerAc: 3,
        yieldGainAutoCalculated: false,
      },
    ],
  ): MicronutrientScenario => ({
    id: 'micro-test',
    fieldId: field30.id,
    name: 'Micronutrient Test',
    plannerType: 'micronutrient',
    econ: makeEcon(),
    alternative: makeAlternative({ applyWholeField }),
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    zonesConfig,
  });

  it('converts elemental rates to product weights, costs and product-weight flight load', () => {
    const result = computeMicronutrientScenario(makeScenario(false), field30, equipment, catalog);
    const cuZone = result.zones.find((z) => z.zoneId === 'zone-a')!;
    const bZone = result.zones.find((z) => z.zoneId === 'zone-b')!;

    expect(result.isComplete).toBe(true);
    expect(result.missingReasons).toEqual([]);

    expect(cuZone.productName).toBe('Ruffin Tuff Cu 5%');
    expect(cuZone.appliedProductRatePerAc).toBeCloseTo(40, 8);
    expect(cuZone.pricePerLbProductCad).toBeCloseTo(0.8265, 8);
    expect(cuZone.productCostPerAc).toBeCloseTo(33.06, 8);
    expect(cuZone.totalProductCostCad).toBeCloseTo(661.2, 8);
    expect(cuZone.totalProductQty).toBeCloseTo(800, 8);
    expect(cuZone.expectedAnnualBenefitCad).toBeCloseTo(725, 8);

    expect(bZone.productName).toBe('AMP Boron 10');
    expect(bZone.appliedProductRatePerAc).toBeCloseTo(10, 8);
    expect(bZone.pricePerLbProductCad).toBeCloseTo(1.2, 8);
    expect(bZone.productCostPerAc).toBeCloseTo(12, 8);
    expect(bZone.totalProductCostCad).toBeCloseTo(120, 8);
    expect(bZone.totalProductQty).toBeCloseTo(100, 8);
    expect(bZone.expectedAnnualBenefitCad).toBeCloseTo(217.5, 8);

    expect(result.totalTreatedAcres).toBe(30);
    expect(result.totalProductCostCad).toBeCloseTo(781.2, 8);
    expect(result.totalAnnualBenefitCad).toBeCloseTo(942.5, 8);
    expect(result.weightedProductRateLbPerAc).toBeCloseTo(30, 8); // (40*20 + 10*10) / 30

    // Flight physics must receive product weight (900 lb), never elemental weight (50 lb).
    expect(result.flight.isValid).toBe(true);
    expect(result.flight.limitingFactor).toBe('mass');
    expect(result.flight.effectivePayloadKg).toBe(50);
    expect(result.flight.acresPerLoad).toBeCloseTo(50 / (30 * 0.45359237), 8);
    expect(result.flight.loadsRequired).toBe(9);
    expect(result.flight.totalProductOrWater).toBeCloseTo(900, 8);
    expect(result.flight.totalProductOrWaterUnit).toBe('lb');
  });

  it('compares Spot-Zone vs Whole-Field with mobilization fee and trampling loss', () => {
    const spot = computeMicronutrientScenario(makeScenario(false), field30, equipment, catalog);
    const whole = computeMicronutrientScenario(makeScenario(true), field30, equipment, catalog);

    const spotRow = spot.comparisonRows.find((r) => r.id === 'custom_spin_spreader')!;
    const wholeRow = whole.comparisonRows.find((r) => r.id === 'custom_spin_spreader')!;

    expect(spotRow.label).toBe('Custom Spin Spreader (Spot-Zone)');
    expect(spotRow.treatedAcres).toBe(30);
    expect(spotRow.productCostCad).toBeCloseTo(781.2, 8);
    expect(spotRow.applicationCostCad).toBeCloseTo(285, 8); // 30 ac x $9.50
    expect(spotRow.mobilizationCostCad).toBe(250);
    expect(spotRow.tramplingLossCad).toBeCloseTo(1200, 8); // 30 x $800 x 5%
    expect(spotRow.totalCostCad).toBeCloseTo(2516.2, 8);
    expect(spotRow.costPerTreatedAc).toBeCloseTo(2516.2 / 30, 8);
    expect(spotRow.annualBenefitCad).toBeCloseTo(942.5, 8);
    expect(spot.spotVsWholeFieldProductSavingsCad).toBeCloseTo(781.2, 8);

    expect(wholeRow.label).toBe('Custom Spin Spreader (Whole-Field)');
    expect(wholeRow.treatedAcres).toBe(60);
    expect(wholeRow.productCostCad).toBeCloseTo(1562.4, 8); // 60 x $26.04/ac
    expect(wholeRow.applicationCostCad).toBeCloseTo(570, 8); // 60 ac x $9.50
    expect(wholeRow.mobilizationCostCad).toBe(250);
    expect(wholeRow.tramplingLossCad).toBeCloseTo(2400, 8); // 60 x $800 x 5%
    expect(wholeRow.totalCostCad).toBeCloseTo(4782.4, 8);
    expect(wholeRow.costPerTreatedAc).toBeCloseTo(4782.4 / 60, 8);
    expect(whole.spotVsWholeFieldProductSavingsCad).toBeCloseTo(781.2, 8);

    // Whole-field costs an extra $781.20 product + $285 application + $1,200 trampling.
    expect(wholeRow.totalCostCad - spotRow.totalCostCad).toBeCloseTo(2266.2, 8);
  });

  it('includes owned and custom RPAS rows with minimum job and mobilization fees', () => {
    const result = computeMicronutrientScenario(makeScenario(false), field30, equipment, catalog);
    const ownedRow = result.comparisonRows.find((r) => r.id === 'owned_rpas')!;
    const customRow = result.comparisonRows.find((r) => r.id === 'custom_rpas')!;

    expect(ownedRow.productCostCad).toBeCloseTo(781.2, 8);
    expect(ownedRow.applicationCostCad).toBeCloseTo(result.ownership.totalCostPerAc * 30, 8);
    expect(ownedRow.mobilizationCostCad).toBe(0);
    expect(ownedRow.tramplingLossCad).toBe(0);
    expect(result.ownedApplicationCostCad).toBeCloseTo(result.ownership.totalCostPerAc * 30, 8);
    expect(result.totalOwnedJobCostCad).toBeCloseTo(
      781.2 + result.ownership.totalCostPerAc * 30,
      8,
    );

    // 30 ac x $16 = $480 < $500 minimum job, plus $100 mobilization.
    expect(customRow.applicationCostCad).toBe(500);
    expect(customRow.mobilizationCostCad).toBe(100);
    expect(customRow.totalCostCad).toBeCloseTo(781.2 + 500 + 100, 8);
    expect(result.customRpasApplicationCostCad).toBe(600);
    expect(result.totalCustomJobCostCad).toBeCloseTo(781.2 + 600, 8);
  });

  it('flags zones with null elemental rates and invalid products as incomplete', () => {
    const partial = computeMicronutrientScenario(
      makeScenario(false, [
        {
          zoneId: 'zone-a',
          productId: 'ruffin_tuff_cu5',
          elementalRateLbPerAc: null,
          expectedYieldGainBuPerAc: 5,
          yieldGainAutoCalculated: false,
        },
        {
          zoneId: 'zone-b',
          productId: 'amp_boron_10',
          elementalRateLbPerAc: 1,
          expectedYieldGainBuPerAc: 3,
          yieldGainAutoCalculated: false,
        },
      ]),
      field30,
      equipment,
      catalog,
    );
    const incompleteZone = partial.zones.find((z) => z.zoneId === 'zone-a')!;
    expect(partial.isComplete).toBe(false);
    expect(incompleteZone.isIncomplete).toBe(true);
    expect(incompleteZone.appliedProductRatePerAc).toBeNull();
    expect(incompleteZone.productCostPerAc).toBe(0);
    expect(incompleteZone.missingReason).toBe('Enter elemental nutrient rate (lb/ac).');
    expect(partial.missingReasons).toContain('Enter elemental nutrient rate (lb/ac).');

    const badProduct = computeMicronutrientScenario(
      makeScenario(false, [
        {
          zoneId: 'zone-a',
          productId: 'missing_product',
          elementalRateLbPerAc: 1,
          expectedYieldGainBuPerAc: 0,
          yieldGainAutoCalculated: false,
        },
      ]),
      field30,
      equipment,
      catalog,
    );
    expect(badProduct.isComplete).toBe(false);
    expect(badProduct.zones[0]!.missingReason).toContain('valid micronutrient analysis');
    expect(badProduct.flight.isValid).toBe(false);
  });
});

describe('computeFallHerbicideScenario', () => {
  const makeScenario = (
    zonesConfig: FallHerbicideScenario['zonesConfig'],
  ): FallHerbicideScenario => ({
    id: 'fall-test',
    fieldId: field30.id,
    name: 'Fall Herbicide Test',
    plannerType: 'fall_herbicide',
    econ: makeEcon(),
    alternative: makeAlternative(),
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    zonesConfig,
  });

  it('flags null Blue Book rates as incomplete and returns an invalid flight cleanly', () => {
    const result = computeFallHerbicideScenario(
      makeScenario([
        {
          zoneId: 'zone-a',
          productId: 'avadex_microactiv',
          productRateLbPerAc: null,
          weedTargetNotes: 'Wild oats',
          expectedYieldGainBuPerAc: 4,
          yieldGainAutoCalculated: false,
        },
        {
          zoneId: 'zone-b',
          productId: 'fortress_microactiv',
          productRateLbPerAc: null,
          weedTargetNotes: 'Wild oats + broadleaf',
          expectedYieldGainBuPerAc: 4,
          yieldGainAutoCalculated: false,
        },
      ]),
      field30,
      equipment,
      catalog,
    );

    expect(result.isComplete).toBe(false);
    expect(result.totalProductCostCad).toBe(0);
    expect(result.weightedProductRateLbPerAc).toBeNull();
    expect(result.flight.isValid).toBe(false);
    expect(result.missingReasons.some((reason) => reason.includes('Alberta Blue Book'))).toBe(true);
    for (const zone of result.zones) {
      expect(zone.isIncomplete).toBe(true);
      expect(zone.appliedProductRatePerAc).toBeNull();
      expect(zone.missingReason).toContain('Alberta Blue Book');
    }
    expect(result.comparisonRows.find((r) => r.id === 'custom_spin_spreader')!.isIncomplete).toBe(
      true,
    );
  });

  it('calculates granular product cost and product-weight flight load for entered rates', () => {
    const result = computeFallHerbicideScenario(
      makeScenario([
        {
          zoneId: 'zone-a',
          productId: 'avadex_microactiv',
          productRateLbPerAc: null,
          weedTargetNotes: 'Wild oats',
          expectedYieldGainBuPerAc: 4,
          yieldGainAutoCalculated: false,
        },
        {
          zoneId: 'zone-b',
          productId: 'fortress_microactiv',
          productRateLbPerAc: 15,
          weedTargetNotes: 'Wild oats + broadleaf',
          expectedYieldGainBuPerAc: 4,
          yieldGainAutoCalculated: false,
        },
      ]),
      field30,
      equipment,
      catalog,
    );

    const zoneA = result.zones.find((z) => z.zoneId === 'zone-a')!;
    const zoneB = result.zones.find((z) => z.zoneId === 'zone-b')!;
    expect(result.isComplete).toBe(false);
    expect(zoneA.isIncomplete).toBe(true);
    expect(zoneB.isIncomplete).toBe(false);
    expect(zoneB.appliedProductRatePerAc).toBe(15);
    expect(zoneB.productCostPerAc).toBeCloseTo(71.25, 8); // 15 lb x $4.75
    expect(zoneB.totalProductCostCad).toBeCloseTo(712.5, 8);
    expect(zoneB.totalProductQty).toBeCloseTo(150, 8);
    expect(zoneB.expectedAnnualBenefitCad).toBeCloseTo(290, 8); // 4 bu x $7.25 x 10 ac

    expect(result.totalProductCostCad).toBeCloseTo(712.5, 8);
    expect(result.totalAnnualBenefitCad).toBeCloseTo(290, 8);
    expect(result.weightedProductRateLbPerAc).toBeCloseTo(15, 8);
    expect(result.flight.isValid).toBe(true);
    expect(result.flight.totalProductOrWater).toBeCloseTo(450, 8); // 30 ac x 15 lb
    expect(result.flight.totalProductOrWaterUnit).toBe('lb');
  });
});

describe('computePastureHerbicideScenario', () => {
  const hayEcon = makeEcon({
    commodityName: 'Hay',
    commodityPricePerUnit: 185,
    commodityUnit: 'ton',
  });
  const efficacyAt5Gpa = 0.45 + 0.51 * (1 - Math.exp(-0.42 * 4));

  it('applies model and override efficacy and computes sprayer volume-limited flight', () => {
    const scenario: PastureHerbicideScenario = {
      id: 'herb-test',
      fieldId: field30.id,
      name: 'Pasture Herbicide Test',
      plannerType: 'pasture_herbicide',
      econ: hayEcon,
      alternative: makeAlternative(),
      notes: '',
      updatedAt: '2026-01-01T00:00:00.000Z',
      zonesConfig: [
        {
          zoneId: 'zone-a',
          productId: 'reclaim_ii',
          productRatePerAc: 2,
          waterVolumeGpa: 5,
          manualEfficacyOverridePct: null,
          expectedForageGainPerYr: 1.5,
          forageUnit: 'ton',
        },
        {
          zoneId: 'zone-b',
          productId: 'restore_ii',
          productRatePerAc: 1.5,
          waterVolumeGpa: 2,
          manualEfficacyOverridePct: 80,
          expectedForageGainPerYr: 1,
          forageUnit: 'ton',
        },
      ],
    };

    const result = computePastureHerbicideScenario(scenario, field30, equipment, catalog);
    const zoneA = result.zones.find((z) => z.zoneId === 'zone-a')!;
    const zoneB = result.zones.find((z) => z.zoneId === 'zone-b')!;

    expect(result.isComplete).toBe(true);
    expect(zoneA.isIncomplete).toBe(false);
    expect(zoneA.efficacyFactor).toBeCloseTo(efficacyAt5Gpa, 8);
    expect(zoneA.efficacySource).toBe('model');
    expect(zoneA.productCostPerAc).toBeCloseTo(58.35, 8);
    expect(zoneA.totalProductCostCad).toBeCloseTo(1167, 8);
    expect(zoneA.totalProductQty).toBeCloseTo(40, 8);
    expect(zoneA.expectedAnnualBenefitCad).toBeCloseTo(1.5 * efficacyAt5Gpa * 185 * 20, 8);
    expect(zoneA.expectedAnnualBenefitCad).toBeCloseTo(4800.4685, 3);

    expect(zoneB.isIncomplete).toBe(false);
    expect(zoneB.efficacyFactor).toBe(0.8);
    expect(zoneB.efficacySource).toBe('override');
    expect(zoneB.productCostPerAc).toBeCloseTo(44.79, 8);
    expect(zoneB.totalProductCostCad).toBeCloseTo(447.9, 8);
    expect(zoneB.expectedAnnualBenefitCad).toBeCloseTo(1480, 8);

    expect(result.totalTreatedAcres).toBe(30);
    expect(result.totalProductCostCad).toBeCloseTo(1614.9, 8);
    expect(result.totalAnnualBenefitCad).toBeCloseTo(4800.4685 + 1480, 2);
    expect(result.weightedWaterVolumeGpa).toBeCloseTo(4, 8); // (5*20 + 2*10) / 30

    // T50 spray tank 40 L x 1.0 kg/L = 40 kg < 50 kg payload => volume-limited.
    expect(result.flight.isValid).toBe(true);
    expect(result.flight.limitingFactor).toBe('volume');
    expect(result.flight.effectivePayloadKg).toBe(40);
    expect(result.flight.acresPerLoad).toBeCloseTo(40 / (4 * 3.785411784), 8);
    expect(result.flight.loadsRequired).toBe(12);
    expect(result.flight.totalProductOrWater).toBeCloseTo(120, 8); // 30 ac x 4 GPA
    expect(result.flight.totalProductOrWaterUnit).toBe('gal');

    expect(result.comparisonRows.map((r) => r.id)).toEqual([
      'owned_rpas',
      'custom_rpas',
      'helicopter',
      'do_nothing',
    ]);

    const customRow = result.comparisonRows.find((r) => r.id === 'custom_rpas')!;
    expect(customRow.applicationCostCad).toBeCloseTo(540, 8); // 30 ac x $18
    expect(customRow.mobilizationCostCad).toBe(100);
    expect(customRow.totalCostCad).toBeCloseTo(1614.9 + 540 + 100, 8);
    expect(result.customRpasApplicationCostCad).toBe(640);
    expect(result.totalCustomJobCostCad).toBeCloseTo(1614.9 + 640, 8);

    const heliRow = result.comparisonRows.find((r) => r.id === 'helicopter')!;
    expect(heliRow.applicationCostCad).toBeCloseTo(1350, 8); // 30 ac x $45 benchmark
    expect(heliRow.mobilizationCostCad).toBe(750); // benchmark helicopter mob fee
    expect(heliRow.totalCostCad).toBeCloseTo(1614.9 + 1350 + 750, 8);
    expect(heliRow.isIncomplete).toBe(false);

    const doNothingRow = result.comparisonRows.find((r) => r.id === 'do_nothing')!;
    expect(doNothingRow.treatedAcres).toBe(0);
    expect(doNothingRow.totalCostCad).toBe(0);
    expect(doNothingRow.annualBenefitCad).toBe(0);
    expect(doNothingRow.npvCad).toBe(0);
    expect(doNothingRow.roiPct).toBeNull();
    expect(doNothingRow.simplePaybackYears).toBeNull();
  });

  it('flags null Blue Book rate/water inputs as incomplete and invalidates the flight', () => {
    const scenario: PastureHerbicideScenario = {
      id: 'herb-missing',
      fieldId: field30.id,
      name: 'Pasture Herbicide Missing Lookups',
      plannerType: 'pasture_herbicide',
      econ: hayEcon,
      alternative: makeAlternative(),
      notes: '',
      updatedAt: '2026-01-01T00:00:00.000Z',
      zonesConfig: [
        {
          zoneId: 'zone-a',
          productId: 'reclaim_ii',
          productRatePerAc: null,
          waterVolumeGpa: null,
          manualEfficacyOverridePct: null,
          expectedForageGainPerYr: 1.5,
          forageUnit: 'ton',
        },
        {
          zoneId: 'zone-b',
          productId: 'restore_ii',
          productRatePerAc: 2,
          waterVolumeGpa: null,
          manualEfficacyOverridePct: 80,
          expectedForageGainPerYr: 1,
          forageUnit: 'ton',
        },
      ],
    };

    const result = computePastureHerbicideScenario(scenario, field30, equipment, catalog);
    expect(result.isComplete).toBe(false);
    expect(result.totalAnnualBenefitCad).toBe(0);
    expect(result.weightedWaterVolumeGpa).toBeNull();
    expect(result.flight.isValid).toBe(false);
    expect(result.flight.missingReason).toContain('Alberta Blue Book');
    expect(result.missingReasons.some((r) => r.includes('Alberta Blue Book'))).toBe(true);

    for (const zone of result.zones) {
      expect(zone.isIncomplete).toBe(true);
      expect(zone.efficacyFactor).toBeNull();
      expect(zone.efficacySource).toBeNull();
      expect(zone.missingReason).toContain('Alberta Blue Book');
    }
    // An efficacy override does not bypass a missing Blue Book water volume.
    expect(result.zones.find((z) => z.zoneId === 'zone-b')!.isIncomplete).toBe(true);
    expect(result.comparisonRows.find((r) => r.id === 'helicopter')!.isIncomplete).toBe(true);
  });

  it('flags a null product rate as incomplete even when water volume is entered', () => {
    const result = computePastureHerbicideScenario(
      {
        id: 'herb-missing-rate',
        fieldId: field30.id,
        name: 'Pasture Herbicide Missing Rate',
        plannerType: 'pasture_herbicide',
        econ: hayEcon,
        alternative: makeAlternative(),
        notes: '',
        updatedAt: '2026-01-01T00:00:00.000Z',
        zonesConfig: [
          {
            zoneId: 'zone-a',
            productId: 'reclaim_ii',
            productRatePerAc: null,
            waterVolumeGpa: 5,
            manualEfficacyOverridePct: null,
            expectedForageGainPerYr: 1.5,
            forageUnit: 'ton',
          },
          {
            zoneId: 'zone-b',
            productId: 'restore_ii',
            productRatePerAc: 2,
            waterVolumeGpa: 5,
            manualEfficacyOverridePct: null,
            expectedForageGainPerYr: 1,
            forageUnit: 'ton',
          },
        ],
      },
      field30,
      equipment,
      catalog,
    );

    expect(result.isComplete).toBe(false);
    expect(result.zones.find((z) => z.zoneId === 'zone-a')!.isIncomplete).toBe(true);
    expect(result.zones.find((z) => z.zoneId === 'zone-a')!.missingReason).toContain(
      'Alberta Blue Book',
    );
    expect(result.zones.find((z) => z.zoneId === 'zone-b')!.isIncomplete).toBe(false);
    expect(result.weightedWaterVolumeGpa).toBe(5);
    expect(result.flight.isValid).toBe(true);
  });
});

describe('computePastureSeedScenario', () => {
  const hayEcon = makeEcon({
    commodityName: 'Hay',
    commodityPricePerUnit: 185,
    commodityUnit: 'ton',
  });

  const seedScenario: PastureSeedScenario = {
    id: 'seed-test',
    fieldId: field30.id,
    name: 'Pasture Seed Test',
    plannerType: 'pasture_seed',
    econ: hayEcon,
    alternative: makeAlternative(),
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    zonesConfig: [
      {
        zoneId: 'zone-a',
        speciesMix: [
          { speciesId: 'red_clover', lbPerAc: 6 },
          { speciesId: 'white_clover', lbPerAc: 2 },
        ],
        expectedForageGainPerYr: 2,
        forageUnit: 'ton',
      },
      {
        zoneId: 'zone-b',
        speciesMix: [{ speciesId: 'birdsfoot_trefoil', lbPerAc: 4 }],
        expectedForageGainPerYr: 1.5,
        forageUnit: 'ton',
      },
    ],
  };

  it('sums species mixes, computes weighted spreader rate and compares alternatives', () => {
    const result = computePastureSeedScenario(seedScenario, field30, equipment, catalog);
    const zoneA = result.zones.find((z) => z.zoneId === 'zone-a')!;
    const zoneB = result.zones.find((z) => z.zoneId === 'zone-b')!;

    expect(result.isComplete).toBe(true);
    expect(zoneA.productName).toBe('Red Clover + White Clover');
    expect(zoneA.appliedProductRatePerAc).toBeCloseTo(8, 8);
    expect(zoneA.productCostPerAc).toBeCloseTo(37, 8); // 6*$4.25 + 2*$5.75
    expect(zoneA.totalProductCostCad).toBeCloseTo(740, 8);
    expect(zoneA.totalProductQty).toBeCloseTo(160, 8);
    expect(zoneA.expectedAnnualBenefitCad).toBeCloseTo(7400, 8);

    expect(zoneB.productName).toBe('Birdsfoot Trefoil');
    expect(zoneB.appliedProductRatePerAc).toBeCloseTo(4, 8);
    expect(zoneB.productCostPerAc).toBeCloseTo(19.6, 8);
    expect(zoneB.totalProductCostCad).toBeCloseTo(196, 8);
    expect(zoneB.totalProductQty).toBeCloseTo(40, 8);
    expect(zoneB.expectedAnnualBenefitCad).toBeCloseTo(2775, 8);

    expect(result.totalTreatedAcres).toBe(30);
    expect(result.totalProductCostCad).toBeCloseTo(936, 8);
    expect(result.totalAnnualBenefitCad).toBeCloseTo(10175, 8);
    expect(result.weightedProductRateLbPerAc).toBeCloseTo(200 / 30, 8);

    expect(result.flight.isValid).toBe(true);
    expect(result.flight.limitingFactor).toBe('mass');
    expect(result.flight.effectivePayloadKg).toBe(50);
    expect(result.flight.acresPerLoad).toBeCloseTo(50 / ((200 / 30) * 0.45359237), 8);
    expect(result.flight.loadsRequired).toBe(2);
    expect(result.flight.totalProductOrWater).toBeCloseTo(200, 8);
    expect(result.flight.totalProductOrWaterUnit).toBe('lb');
    expect(result.flight.totalJobHours).toBeCloseTo(0.3828835479, 6);
    expect(result.flight.effectiveAcPerHr).toBeCloseTo(78.3528051, 5);

    const customRow = result.comparisonRows.find((r) => r.id === 'custom_rpas')!;
    expect(customRow.applicationCostCad).toBe(500); // min job > 30 ac x $16.50 = $495
    expect(customRow.mobilizationCostCad).toBe(100);
    expect(customRow.totalCostCad).toBeCloseTo(1536, 8);
    expect(result.customRpasApplicationCostCad).toBe(600);
    expect(result.totalCustomJobCostCad).toBeCloseTo(1536, 8);

    const heliRow = result.comparisonRows.find((r) => r.id === 'helicopter')!;
    expect(heliRow.applicationCostCad).toBeCloseTo(1350, 8);
    expect(heliRow.mobilizationCostCad).toBe(750);
    expect(heliRow.totalCostCad).toBeCloseTo(936 + 1350 + 750, 8);

    const doNothingRow = result.comparisonRows.find((r) => r.id === 'do_nothing')!;
    expect(doNothingRow.totalCostCad).toBe(0);
    expect(doNothingRow.annualBenefitCad).toBe(0);

    // Dispatcher routes to the same planner.
    const dispatched = computeScenario(seedScenario, field30, equipment, catalog);
    expect(dispatched.totalTreatedAcres).toBe(result.totalTreatedAcres);
    expect(dispatched.totalProductCostCad).toBeCloseTo(result.totalProductCostCad, 8);
    expect(dispatched.comparisonRows.map((r) => r.id)).toEqual(
      result.comparisonRows.map((r) => r.id),
    );
  });

  it('flags an empty species mix as incomplete with an invalid flight', () => {
    const result = computePastureSeedScenario(
      {
        ...seedScenario,
        zonesConfig: [
          {
            zoneId: 'zone-a',
            speciesMix: [],
            expectedForageGainPerYr: 2,
            forageUnit: 'ton',
          },
        ],
      },
      field30,
      equipment,
      catalog,
    );

    expect(result.isComplete).toBe(false);
    expect(result.zones[0]!.isIncomplete).toBe(true);
    expect(result.zones[0]!.appliedProductRatePerAc).toBeNull();
    expect(result.zones[0]!.missingReason).toBe(
      'Add at least one pasture seed species and rate.',
    );
    expect(result.weightedProductRateLbPerAc).toBeNull();
    expect(result.flight.isValid).toBe(false);
    expect(result.missingReasons).toContain('Add at least one pasture seed species and rate.');
  });
});
