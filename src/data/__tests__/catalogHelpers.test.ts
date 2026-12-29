import { describe, expect, it } from 'vitest';
import type { Feature } from 'geojson';
import baseCatalogJson from '../catalog.json';
import {
  BASE_CATALOG,
  getAircraftById,
  getEffectiveCatalog,
  getFallHerbById,
  getMicroById,
  getPastureHerbById,
  getSeedById,
  hasOverrides,
} from '../catalogHelpers';
import {
  SAMPLE_DATASETS,
  createSampleFieldRecords,
  getSampleDatasetById,
  ringAreaAcres,
  sampleToFieldRecord,
  type SampleDataset,
} from '../sampleDatasets';
import type { CatalogOverrides, PastureSeedSpec } from '../../types/catalog';
import type { AircraftSpec } from '../../types/equipment';

function outerRingOf(feature: Feature): number[][] {
  const geom = feature.geometry;
  const source =
    geom.type === 'Polygon'
      ? geom.coordinates[0]
      : geom.type === 'MultiPolygon'
        ? geom.coordinates[0]?.[0]
        : undefined;
  if (!source) throw new Error('Expected a Polygon feature');
  return source.map((position) => [position[0]!, position[1]!]);
}

function pointOf(feature: Feature): [number, number] {
  if (feature.geometry.type !== 'Point') throw new Error('Expected a Point feature');
  const [lon, lat] = feature.geometry.coordinates;
  return [lon!, lat!];
}

function pointInRing(lon: number, lat: number, coordinates: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = coordinates.length - 1; i < coordinates.length; j = i++) {
    const [xi, yi] = coordinates[i]!;
    const [xj, yj] = coordinates[j]!;
    if (yi! > lat !== yj! > lat && lon < ((xj! - xi!) * (lat - yi!)) / (yj! - yi!) + xi!) {
      inside = !inside;
    }
  }
  return inside;
}

function requireSample(id: string): SampleDataset {
  const sample = getSampleDatasetById(id);
  if (!sample) throw new Error(`Missing sample dataset: ${id}`);
  return sample;
}

function yieldValues(layer: { geojson?: { features: Feature[] } }): number[] {
  return (layer.geojson?.features ?? []).map((feature) => {
    const props = feature.properties as { yield_bu_ac?: number } | null;
    if (typeof props?.yield_bu_ac !== 'number') throw new Error('Yield point missing yield_bu_ac');
    return props.yield_bu_ac;
  });
}

const mean = (values: number[]): number => values.reduce((total, value) => total + value, 0) / values.length;

describe('catalog.json defaults', () => {
  it('parses cleanly and exposes the required metadata and sections', () => {
    expect(BASE_CATALOG).toEqual(baseCatalogJson);
    expect(BASE_CATALOG.catalogVersion).toBe('2026-12');
    expect(BASE_CATALOG.asOf).toBe('2026-12-29');
    expect(BASE_CATALOG.disclaimer.toLowerCase()).toContain('educational');
    expect(BASE_CATALOG.disclaimer.toLowerCase()).toContain('override');
    expect(BASE_CATALOG.disclaimer).toContain('$10,000');
    expect(BASE_CATALOG.referenceLinks.auav).toBe('https://auav.ca/spraying/');
    expect(BASE_CATALOG.referenceLinks.ufaPastureSeed).toContain('ufa.com');
    expect(BASE_CATALOG.referenceLinks.speedyDroneOverseeding).toContain('speedydrone.ca');
    expect(BASE_CATALOG.referenceLinks.albertaBlueBook).toContain('alberta.ca');
  });

  it('contains every required aircraft and seed/blend/micronutrient/herbicide entry', () => {
    expect(BASE_CATALOG.aircraft.map((a) => a.id)).toEqual([
      'dji_t25',
      'dji_t40',
      'dji_t50',
      'dji_t100',
      'auav_a55',
      'auav_a70',
      'custom_aircraft',
    ]);
    for (const aircraft of BASE_CATALOG.aircraft.filter((a) => a.id !== 'custom_aircraft')) {
      expect(aircraft.sourceUrl).toMatch(/^https:\/\//);
      expect(aircraft.asOf).toBeTruthy();
      expect(aircraft.quoteNote).toBeTruthy();
    }
    expect(getAircraftById(BASE_CATALOG, 'dji_t25')?.baseAirframeCad).toBe(18997);
    expect(getAircraftById(BASE_CATALOG, 'dji_t50')?.baseAirframeCad).toBe(24399);
    expect(getAircraftById(BASE_CATALOG, 'auav_a55')?.quoteNote).toContain('auav.ca');
    expect(getAircraftById(BASE_CATALOG, 'dji_t100')?.quoteNote).toContain('Verify dealer quote');

    const seedIds = BASE_CATALOG.pastureSeeds.map((s) => s.id);
    for (const id of [
      'red_clover',
      'white_clover',
      'birdsfoot_trefoil',
      'alfalfa',
      'orchardgrass',
      'meadow_bromegrass',
      'smooth_bromegrass',
      'timothy',
    ]) {
      expect(seedIds).toContain(id);
    }
    expect(BASE_CATALOG.pastureSeeds).toHaveLength(10);
    expect(getSeedById(BASE_CATALOG, 'red_clover')).toMatchObject({
      category: 'legume',
      suggestedRateMinLbAc: 3,
      suggestedRateMaxLbAc: 7,
    });
    expect(getSeedById(BASE_CATALOG, 'white_clover')).toMatchObject({
      suggestedRateMinLbAc: 2,
      suggestedRateMaxLbAc: 3,
    });
    expect(getSeedById(BASE_CATALOG, 'orchardgrass')?.broadcastEstablishmentNote.toLowerCase()).toContain(
      'harder to establish',
    );
    expect(BASE_CATALOG.pastureSeeds.every((s) => s.sourceUrl.includes('ufa.com'))).toBe(true);

    expect(BASE_CATALOG.pastureBlends.map((b) => b.id)).toEqual([
      'tame_legume_frost_seed',
      'dryland_pasture_rejuvenation',
      'lowland_wet_meadow',
    ]);
    for (const blend of BASE_CATALOG.pastureBlends) {
      expect(blend.species.length).toBeGreaterThan(0);
      for (const entry of blend.species) {
        expect(seedIds).toContain(entry.speciesId);
        expect(entry.lbPerAc).toBeGreaterThan(0);
      }
    }

    expect(BASE_CATALOG.micronutrients.map((m) => m.id)).toEqual([
      'ruffin_tuff_cu5',
      'amp_boron_10',
      'custom_micro',
    ]);
    expect(BASE_CATALOG.fallGranularHerbicides.map((h) => h.id)).toEqual([
      'avadex_microactiv',
      'edge_microactiv',
      'fortress_microactiv',
      'custom_fall_herb',
    ]);
    expect(BASE_CATALOG.pastureHerbicides.map((h) => h.id)).toEqual([
      'reclaim_ii',
      'restore_ii',
      'grazon_xc',
      'custom_pasture_herb',
    ]);
  });

  it('uses the exact elemental micronutrient prices from the PA 300 notes', () => {
    const cu = getMicroById(BASE_CATALOG, 'ruffin_tuff_cu5');
    expect(cu).toBeDefined();
    expect(cu?.name).toBe('Ruffin Tuff Cu 5%');
    expect(cu?.nutrient).toBe('Cu');
    expect(cu?.analysisFraction).toBe(0.05);
    expect(cu?.pricePerLbElementCad).toBe(16.53);
    expect(cu?.bulkDensityKgPerL).toBe(1.15);
    expect(1 / (cu?.analysisFraction ?? 0)).toBe(20); // 1 lb actual Cu = 20 lb product
    expect((cu?.pricePerLbElementCad ?? 0) * (cu?.analysisFraction ?? 0)).toBeCloseTo(0.8265, 4);

    const b = getMicroById(BASE_CATALOG, 'amp_boron_10');
    expect(b).toBeDefined();
    expect(b?.name).toBe('AMP Boron 10');
    expect(b?.nutrient).toBe('B');
    expect(b?.analysisFraction).toBe(0.1);
    expect(b?.pricePerLbElementCad).toBe(12.0);
    expect(b?.bulkDensityKgPerL).toBe(0.95);
    expect(1 / (b?.analysisFraction ?? 0)).toBe(10); // 1 lb actual B = 10 lb product
    expect((b?.pricePerLbElementCad ?? 0) * (b?.analysisFraction ?? 0)).toBeCloseTo(1.2, 4);
  });

  it('uses the exact pasture herbicide per-acre prices and placeholder fall herbicide flags', () => {
    expect(getPastureHerbById(BASE_CATALOG, 'reclaim_ii')).toMatchObject({
      name: 'Reclaim II',
      targetType: 'woody',
      pricePerAcCad: 58.35,
    });
    expect(getPastureHerbById(BASE_CATALOG, 'restore_ii')).toMatchObject({
      name: 'Restore II',
      targetType: 'invasive_weed',
      pricePerAcCad: 44.79,
    });
    expect(getPastureHerbById(BASE_CATALOG, 'grazon_xc')).toMatchObject({
      name: 'Grazon XC',
      targetType: 'woody',
      pricePerAcCad: 65.38,
    });
    for (const id of ['reclaim_ii', 'restore_ii', 'grazon_xc']) {
      expect(getPastureHerbById(BASE_CATALOG, id)?.blueBookHint).toContain('Alberta Blue Book');
    }

    for (const herbicide of BASE_CATALOG.fallGranularHerbicides) {
      expect(herbicide.isPlaceholderPrice).toBe(true);
      expect(herbicide.blueBookHint).toContain('Confirm local retail price');
      expect(herbicide.blueBookHint).toContain('Alberta Blue Book');
    }
    expect(getFallHerbById(BASE_CATALOG, 'avadex_microactiv')?.targetWeeds).toContain('Wild oats');
    expect(getFallHerbById(BASE_CATALOG, 'edge_microactiv')?.targetWeeds).toContain('Cleavers');
    expect(getFallHerbById(BASE_CATALOG, 'fortress_microactiv')?.targetWeeds).toContain('Wild oats');
  });

  it('ships the required benchmark rates and commodity defaults', () => {
    const rates = BASE_CATALOG.benchmarkRates;
    expect(rates.customRpasSprayPerAc).toBe(18);
    expect(rates.customRpasSpreadPerAc).toBe(16);
    expect(rates.customRpasSeedPerAc).toBe(16.5);
    expect(rates.customRpasMinJobCad).toBe(500);
    expect(rates.helicopterPerAc).toBe(45);
    expect(rates.helicopterMobFeeCad).toBe(750);
    expect(rates.spinSpreaderPerAc).toBe(9.5);
    expect(rates.spinSpreaderMobFeeCad).toBe(250);
    expect(rates.floaterPerAc).toBe(11);
    expect(rates.floaterMobFeeCad).toBe(300);
    expect(rates.valmarPerAc).toBe(12.5);
    expect(rates.valmarMobFeeCad).toBe(350);
    expect(rates.defaultDiscountRate).toBe(0.05);
    expect(Object.keys(rates.commodityPrices).sort()).toEqual([
      'barleyPerBu',
      'canolaPerBu',
      'grazingPerAum',
      'hayPerTon',
      'wheatPerBu',
    ]);
    for (const value of Object.values(rates.commodityPrices)) {
      expect(value).toBeGreaterThan(0);
    }
  });
});

describe('getEffectiveCatalog', () => {
  const customAircraft = (): AircraftSpec => ({
    ...(getAircraftById(BASE_CATALOG, 'dji_t25') as AircraftSpec),
    id: 'student_aircraft',
    manufacturer: 'Student',
    model: 'Mixer 9000',
    baseAirframeCad: 12345,
  });

  const studentOverrides = (): CatalogOverrides => ({
    aircraftPrices: { dji_t50: { baseAirframeCad: 25999, batteryPriceCad: 2850 } },
    customAircraft: [customAircraft()],
    seedPrices: { red_clover: 5.1 },
    customSeeds: [
      {
        id: 'student_seed',
        name: 'Student Custom Mix',
        category: 'grass',
        defaultPricePerLbCad: 6.5,
        suggestedRateMinLbAc: 5,
        suggestedRateMaxLbAc: 8,
        bulkDensityKgPerL: 0.3,
        broadcastEstablishmentNote: 'Student-entered species.',
        sourceUrl: 'https://example.edu/seed',
      },
    ],
    micronutrientOverrides: { amp_boron_10: { pricePerLbElementCad: 13.25, bulkDensityKgPerL: 1.0 } },
    customMicronutrients: [
      {
        id: 'student_zn',
        name: 'Student Zn 10%',
        nutrient: 'Zn',
        analysisFraction: 0.1,
        pricePerLbElementCad: 9.5,
        bulkDensityKgPerL: 1.05,
      },
    ],
    fallHerbicidePrices: { avadex_microactiv: 4.1 },
    customFallHerbicides: [
      {
        id: 'student_fall_herb',
        name: 'Student Fall Herb',
        targetWeeds: 'Wild oats',
        defaultPricePerLbCad: 5.25,
        bulkDensityKgPerL: 0.7,
        isPlaceholderPrice: true,
        blueBookHint: 'Confirm local retail price & look up rate in Alberta Blue Book',
      },
    ],
    pastureHerbicidePrices: { grazon_xc: 70 },
    customPastureHerbicides: [
      {
        id: 'student_pasture_herb',
        name: 'Student Pasture Herb',
        targetType: 'broad_spectrum',
        pricePerAcCad: 39.95,
        blueBookHint: 'Look up rate & aerial water volume in Alberta Blue Book',
      },
    ],
    benchmarkRates: {
      helicopterPerAc: 50,
      commodityPrices: { wheatPerBu: 8.5 },
    },
  });

  it('returns a deep clone equal to the shipped defaults when there are no overrides', () => {
    const fresh = getEffectiveCatalog();
    expect(fresh).toEqual(BASE_CATALOG);
    expect(fresh).not.toBe(BASE_CATALOG);
    expect(fresh.aircraft[0]).not.toBe(BASE_CATALOG.aircraft[0]);
    expect(fresh.benchmarkRates.commodityPrices).not.toBe(BASE_CATALOG.benchmarkRates.commodityPrices);

    fresh.aircraft[0]!.baseAirframeCad = 1;
    fresh.benchmarkRates.commodityPrices.wheatPerBu = 0;
    fresh.pastureSeeds[0]!.defaultPricePerLbCad = 0;
    expect(BASE_CATALOG.aircraft[0]!.baseAirframeCad).toBe(18997);
    expect(getEffectiveCatalog().aircraft[0]!.baseAirframeCad).toBe(18997);
    expect(getEffectiveCatalog().benchmarkRates.commodityPrices.wheatPerBu).toBe(
      BASE_CATALOG.benchmarkRates.commodityPrices.wheatPerBu,
    );
  });

  it('merges price/partial overrides, appends custom items, and never mutates the base catalog', () => {
    const snapshot = JSON.stringify(BASE_CATALOG);
    const overrides = studentOverrides();
    const overridesSnapshot = JSON.stringify(overrides);
    const catalog = getEffectiveCatalog(overrides);

    // Aircraft: partial patch keeps untouched fields; custom aircraft appended.
    const t50 = getAircraftById(catalog, 'dji_t50');
    expect(t50?.baseAirframeCad).toBe(25999);
    expect(t50?.batteryPriceCad).toBe(2850);
    expect(t50?.model).toBe('Agras T50');
    expect(t50?.chargerPriceCad).toBe(2499);
    expect(catalog.aircraft).toHaveLength(BASE_CATALOG.aircraft.length + 1);
    expect(catalog.aircraft[catalog.aircraft.length - 1]?.id).toBe('student_aircraft');
    expect(getAircraftById(catalog, 'student_aircraft')?.baseAirframeCad).toBe(12345);
    expect(getAircraftById(catalog, 'dji_t25')?.baseAirframeCad).toBe(18997);

    // Seeds.
    expect(getSeedById(catalog, 'red_clover')?.defaultPricePerLbCad).toBe(5.1);
    expect(getSeedById(catalog, 'red_clover')?.name).toBe('Red Clover');
    expect(getSeedById(catalog, 'white_clover')?.defaultPricePerLbCad).toBe(5.75);
    expect(getSeedById(catalog, 'student_seed')?.defaultPricePerLbCad).toBe(6.5);
    expect(catalog.pastureSeeds).toHaveLength(BASE_CATALOG.pastureSeeds.length + 1);
    // Custom seeds do not corrupt the shipped blend templates.
    expect(catalog.pastureBlends).toEqual(BASE_CATALOG.pastureBlends);

    // Micronutrients: partial patch keeps analysis/spec fields intact.
    const boron = getMicroById(catalog, 'amp_boron_10');
    expect(boron?.pricePerLbElementCad).toBe(13.25);
    expect(boron?.bulkDensityKgPerL).toBe(1.0);
    expect(boron?.analysisFraction).toBe(0.1);
    expect(boron?.name).toBe('AMP Boron 10');
    expect(getMicroById(catalog, 'ruffin_tuff_cu5')?.pricePerLbElementCad).toBe(16.53);
    expect(getMicroById(catalog, 'student_zn')?.analysisFraction).toBe(0.1);
    expect(catalog.micronutrients).toHaveLength(BASE_CATALOG.micronutrients.length + 1);

    // Fall herbicides.
    expect(getFallHerbById(catalog, 'avadex_microactiv')?.defaultPricePerLbCad).toBe(4.1);
    expect(getFallHerbById(catalog, 'edge_microactiv')?.defaultPricePerLbCad).toBe(4.25);
    expect(getFallHerbById(catalog, 'student_fall_herb')?.defaultPricePerLbCad).toBe(5.25);
    expect(catalog.fallGranularHerbicides).toHaveLength(BASE_CATALOG.fallGranularHerbicides.length + 1);

    // Pasture herbicides.
    expect(getPastureHerbById(catalog, 'grazon_xc')?.pricePerAcCad).toBe(70);
    expect(getPastureHerbById(catalog, 'grazon_xc')?.targetType).toBe('woody');
    expect(getPastureHerbById(catalog, 'reclaim_ii')?.pricePerAcCad).toBe(58.35);
    expect(getPastureHerbById(catalog, 'restore_ii')?.pricePerAcCad).toBe(44.79);
    expect(getPastureHerbById(catalog, 'student_pasture_herb')?.pricePerAcCad).toBe(39.95);
    expect(catalog.pastureHerbicides).toHaveLength(BASE_CATALOG.pastureHerbicides.length + 1);

    // Benchmark rates: top-level and nested commodity prices merge, other defaults survive.
    expect(catalog.benchmarkRates.helicopterPerAc).toBe(50);
    expect(catalog.benchmarkRates.helicopterMobFeeCad).toBe(750);
    expect(catalog.benchmarkRates.customRpasSprayPerAc).toBe(18);
    expect(catalog.benchmarkRates.commodityPrices.wheatPerBu).toBe(8.5);
    expect(catalog.benchmarkRates.commodityPrices.canolaPerBu).toBe(
      BASE_CATALOG.benchmarkRates.commodityPrices.canolaPerBu,
    );
    expect(catalog.benchmarkRates.commodityPrices.grazingPerAum).toBe(
      BASE_CATALOG.benchmarkRates.commodityPrices.grazingPerAum,
    );
    expect(catalog.benchmarkRates.defaultDiscountRate).toBe(0.05);

    // Base catalog and override inputs are untouched.
    expect(JSON.stringify(BASE_CATALOG)).toBe(snapshot);
    expect(JSON.stringify(overrides)).toBe(overridesSnapshot);
    expect(BASE_CATALOG.aircraft).toHaveLength(7);
    expect(BASE_CATALOG.pastureSeeds).toHaveLength(10);
    expect(BASE_CATALOG.micronutrients).toHaveLength(3);
    expect(BASE_CATALOG.fallGranularHerbicides).toHaveLength(4);
    expect(BASE_CATALOG.pastureHerbicides).toHaveLength(4);
    expect(getAircraftById(BASE_CATALOG, 'dji_t50')?.baseAirframeCad).toBe(24399);
    expect(BASE_CATALOG.benchmarkRates.helicopterPerAc).toBe(45);

    // Mutating the returned effective catalog does not leak into later calls.
    catalog.aircraft[0]!.baseAirframeCad = 1;
    catalog.benchmarkRates.helicopterPerAc = 1;
    catalog.micronutrients[0]!.pricePerLbElementCad = 1;
    const again = getEffectiveCatalog();
    expect(getAircraftById(again, 'dji_t25')?.baseAirframeCad).toBe(18997);
    expect(again.benchmarkRates.helicopterPerAc).toBe(45);
    expect(getMicroById(again, 'ruffin_tuff_cu5')?.pricePerLbElementCad).toBe(16.53);
  });

  it('resets to defaults when overrides are cleared', () => {
    const edited = getEffectiveCatalog(studentOverrides());
    expect(edited.aircraft).toHaveLength(8);
    const reset = getEffectiveCatalog({});
    expect(reset).toEqual(BASE_CATALOG);
    expect(reset.aircraft).toHaveLength(7);
    expect(getAircraftById(reset, 'student_aircraft')).toBeUndefined();
    expect(reset.benchmarkRates.helicopterPerAc).toBe(45);
    expect(reset.benchmarkRates.commodityPrices.wheatPerBu).toBe(
      BASE_CATALOG.benchmarkRates.commodityPrices.wheatPerBu,
    );
  });

  it('replaces a base item in place when a custom item reuses its id (no duplicates)', () => {
    const timothy = getSeedById(BASE_CATALOG, 'timothy');
    expect(timothy).toBeDefined();
    const catalog = getEffectiveCatalog({
      customSeeds: [{ ...(timothy as PastureSeedSpec), defaultPricePerLbCad: 9.99 }],
    });
    expect(catalog.pastureSeeds).toHaveLength(BASE_CATALOG.pastureSeeds.length);
    expect(catalog.pastureSeeds.filter((seed) => seed.id === 'timothy')).toHaveLength(1);
    expect(getSeedById(catalog, 'timothy')?.defaultPricePerLbCad).toBe(9.99);
    expect(getSeedById(BASE_CATALOG, 'timothy')?.defaultPricePerLbCad).toBe(3.6);
  });

  it('ignores empty/undefined override fields and leaves unknown ids alone', () => {
    const catalog = getEffectiveCatalog({
      aircraftPrices: { does_not_exist: { baseAirframeCad: 1 }, dji_t40: { baseAirframeCad: undefined } },
      seedPrices: {},
      benchmarkRates: { commodityPrices: {} },
    });
    expect(catalog).toEqual(BASE_CATALOG);
    expect(getAircraftById(catalog, 'dji_t40')?.baseAirframeCad).toBe(22500);
  });

  it('lookup helpers return undefined for unknown ids and support custom items', () => {
    expect(getAircraftById(BASE_CATALOG, 'nope')).toBeUndefined();
    expect(getSeedById(BASE_CATALOG, 'nope')).toBeUndefined();
    expect(getMicroById(BASE_CATALOG, 'nope')).toBeUndefined();
    expect(getFallHerbById(BASE_CATALOG, 'nope')).toBeUndefined();
    expect(getPastureHerbById(BASE_CATALOG, 'nope')).toBeUndefined();
    expect(getSeedById(BASE_CATALOG, 'timothy')?.name).toBe('Timothy');
    expect(getMicroById(BASE_CATALOG, 'custom_micro')?.id).toBe('custom_micro');
    expect(getFallHerbById(BASE_CATALOG, 'custom_fall_herb')?.isPlaceholderPrice).toBe(true);
    expect(getPastureHerbById(BASE_CATALOG, 'custom_pasture_herb')?.id).toBe('custom_pasture_herb');
    expect(getAircraftById(BASE_CATALOG, 'custom_aircraft')?.id).toBe('custom_aircraft');
  });
});

describe('hasOverrides', () => {
  it('returns false for absent or empty overrides', () => {
    expect(hasOverrides(undefined)).toBe(false);
    expect(hasOverrides(null)).toBe(false);
    expect(hasOverrides({})).toBe(false);
    expect(
      hasOverrides({
        aircraftPrices: {},
        customAircraft: [],
        seedPrices: {},
        customSeeds: [],
        micronutrientOverrides: {},
        customMicronutrients: [],
        fallHerbicidePrices: {},
        customFallHerbicides: [],
        pastureHerbicidePrices: {},
        customPastureHerbicides: [],
        benchmarkRates: { commodityPrices: {} },
      }),
    ).toBe(false);
  });

  it('returns true as soon as any override or custom item is present', () => {
    expect(hasOverrides({ aircraftPrices: { dji_t50: { baseAirframeCad: 25000 } } })).toBe(true);
    const seed = getSeedById(BASE_CATALOG, 'timothy');
    expect(hasOverrides({ customSeeds: seed ? [seed] : [] })).toBe(true);
    expect(hasOverrides({ seedPrices: { red_clover: 0 } })).toBe(true);
    expect(hasOverrides({ micronutrientOverrides: { amp_boron_10: { analysisFraction: 0.12 } } })).toBe(true);
    expect(hasOverrides({ pastureHerbicidePrices: { grazon_xc: 65.38 } })).toBe(true);
    expect(hasOverrides({ benchmarkRates: { helicopterPerAc: 0 } })).toBe(true);
    expect(hasOverrides({ benchmarkRates: { commodityPrices: { hayPerTon: 200 } } })).toBe(true);
  });
});

describe('sampleDatasets', () => {
  it('contains three built-in Prairie sample fields with the expected legal descriptions', () => {
    expect(SAMPLE_DATASETS).toHaveLength(3);
    expect(SAMPLE_DATASETS.map((s) => s.province)).toEqual(['AB', 'SK', 'MB']);
    expect(SAMPLE_DATASETS.map((s) => s.legalLandDesc)).toEqual([
      'NE-32-50-06-W4',
      'SW-14-49-28-W3',
      'SE-20-10-19-W1',
    ]);
    expect(getSampleDatasetById('sample-vermilion-ab-crop')?.province).toBe('AB');
    expect(getSampleDatasetById('sample-lloydminster-sk-pasture')?.province).toBe('SK');
    expect(getSampleDatasetById('sample-brandon-mb-grain')?.province).toBe('MB');
    expect(getSampleDatasetById('missing')).toBeUndefined();
  });

  it('uses closed valid WGS84 rings inside the Prairie bounding box for every polygon', () => {
    for (const sample of SAMPLE_DATASETS) {
      const polygons = [
        sample.boundary,
        ...sample.obstacles.map((o) => o.geometry),
        ...sample.zones.map((z) => z.geometry),
      ];
      for (const feature of polygons) {
        expect(feature.type).toBe('Feature');
        expect(feature.geometry.type).toBe('Polygon');
        const coordinates = outerRingOf(feature);
        expect(coordinates.length).toBeGreaterThanOrEqual(4);
        expect(coordinates[0]).toEqual(coordinates[coordinates.length - 1]);
        for (const [lon, lat] of coordinates) {
          expect(Number.isFinite(lon)).toBe(true);
          expect(Number.isFinite(lat)).toBe(true);
          expect(lon!).toBeGreaterThanOrEqual(-111);
          expect(lon!).toBeLessThanOrEqual(-99);
          expect(lat!).toBeGreaterThanOrEqual(49.8);
          expect(lat!).toBeLessThanOrEqual(53.4);
        }
      }
    }
  });

  it('reports realistic gross and net acreages that match the polygon geometry', () => {
    const expectedGross: Record<string, number> = {
      'sample-vermilion-ab-crop': 155,
      'sample-lloydminster-sk-pasture': 140,
      'sample-brandon-mb-grain': 152,
    };
    for (const sample of SAMPLE_DATASETS) {
      const expected = expectedGross[sample.id] ?? 0;
      const gross = ringAreaAcres(outerRingOf(sample.boundary) as [number, number][]);
      expect(sample.grossAreaAcres).toBeCloseTo(gross, 1);
      expect(Math.abs(sample.grossAreaAcres - expected)).toBeLessThanOrEqual(4);

      const obstacleSum = sample.obstacles.reduce((total, obstacle) => total + obstacle.areaAcres, 0);
      expect(sample.netTreatableAcres).toBeLessThan(sample.grossAreaAcres);
      expect(sample.netTreatableAcres).toBeCloseTo(sample.grossAreaAcres - obstacleSum, 1);
      expect(sample.obstacles.every((obstacle) => obstacle.areaAcres > 0)).toBe(true);
      expect(sample.zones.every((zone) => zone.netAreaAcres > 0)).toBe(true);
      expect(sample.stagingPoint).not.toBeNull();
      expect(sample.stagingPoint.label.length).toBeGreaterThan(0);
      expect(sample.description).toBeTruthy();
    }
  });

  it('gives the Vermilion crop field slough/powerline obstacles and 3 zones with 35-45 yield points', () => {
    const sample = requireSample('sample-vermilion-ab-crop');
    expect(sample.obstacles.map((o) => o.kind).sort()).toEqual(['powerline', 'slough']);
    expect(sample.zones).toHaveLength(3);
    expect(sample.zones.map((z) => z.id)).toEqual([
      'vermilion-cu-deficiency',
      'vermilion-b-deficiency',
      'vermilion-wild-oat',
    ]);

    const yieldLayers = sample.layers.filter((layer) => layer.role === 'yield');
    expect(yieldLayers).toHaveLength(1);
    const layer = yieldLayers[0]!;
    const features = layer.geojson?.features ?? [];
    const count = features.length;
    expect(count).toBeGreaterThanOrEqual(35);
    expect(count).toBeLessThanOrEqual(45);
    expect(layer.format).toBe('geojson');
    expect(layer.valueProperty).toBe('yield_bu_ac');
    expect(layer.stats?.count).toBe(count);
    expect(layer.stats?.min).toBeLessThan(layer.stats?.mean ?? 0);
    expect(layer.stats?.max).toBeGreaterThan(layer.stats?.mean ?? 0);

    for (const feature of features) {
      expect(feature.geometry.type).toBe('Point');
      const [lon, lat] = pointOf(feature);
      expect(lon).toBeGreaterThan(-111);
      expect(lon).toBeLessThan(-99);
      expect(lat).toBeGreaterThan(49.8);
      expect(lat).toBeLessThan(53.4);
    }
    for (const value of yieldValues(layer)) {
      expect(value).toBeLessThanOrEqual(layer.stats?.max ?? Infinity);
      expect(value).toBeGreaterThanOrEqual(layer.stats?.min ?? 0);
    }

    for (const zone of sample.zones) {
      expect(zone.observedYieldInZone).not.toBeNull();
      expect(zone.referenceYield).not.toBeNull();
      // In-zone points yield clearly lower than the surrounding field.
      expect(zone.observedYieldInZone as number).toBeLessThan((zone.referenceYield as number) - 8);
      expect(sample.suggestedCatalogIdsByZone[zone.id]?.length ?? 0).toBeGreaterThan(0);
    }
    expect(new Set(sample.zones.map((zone) => zone.referenceYield)).size).toBe(1);
  });

  it('gives the Lloydminster pasture wet draw/bush clump obstacles and 3 themed zones', () => {
    const sample = requireSample('sample-lloydminster-sk-pasture');
    expect(sample.obstacles.map((o) => o.kind).sort()).toEqual(['bush', 'slough']);
    expect(sample.zones.map((z) => z.id)).toEqual([
      'lloydminster-thin-hilltops',
      'lloydminster-willow',
      'lloydminster-invasive-weed',
    ]);
    expect(sample.layers).toHaveLength(0);
    for (const zone of sample.zones) {
      expect(zone.observedYieldInZone).toBeNull();
      expect(zone.referenceYield).toBeNull();
      expect(zone.soilNotes).toBeTruthy();
      expect(sample.suggestedCatalogIdsByZone[zone.id]?.length ?? 0).toBeGreaterThan(0);
    }
    expect(sample.suggestedCatalogIdsByZone['lloydminster-willow']).toEqual(
      expect.arrayContaining(['reclaim_ii', 'grazon_xc']),
    );
    expect(sample.suggestedCatalogIdsByZone['lloydminster-invasive-weed']).toContain('restore_ii');
    expect(sample.suggestedCatalogIdsByZone['lloydminster-thin-hilltops']).toContain('red_clover');
  });

  it('gives the Brandon field shelterbelt/drainage setbacks, 2 zones and 35-45 lower-yielding in-zone points', () => {
    const sample = requireSample('sample-brandon-mb-grain');
    expect(sample.obstacles.map((o) => o.kind).sort()).toEqual(['other', 'setback']);
    expect(sample.zones.map((z) => z.id)).toEqual(['brandon-sandy-ridge', 'brandon-weed-patch']);

    const layer = sample.layers.find((item) => item.role === 'yield');
    expect(layer).toBeDefined();
    if (!layer) throw new Error('Brandon sample missing yield layer');
    const features = layer.geojson?.features ?? [];
    const count = features.length;
    expect(count).toBeGreaterThanOrEqual(35);
    expect(count).toBeLessThanOrEqual(45);
    expect(layer.stats?.count).toBe(count);

    for (const zone of sample.zones) {
      expect(zone.observedYieldInZone).not.toBeNull();
      expect(zone.referenceYield).not.toBeNull();
      expect(zone.observedYieldInZone as number).toBeLessThan((zone.referenceYield as number) - 8);
    }

    // Independent check: recompute in-zone vs reference means straight from the point geometry.
    const values = yieldValues(layer);
    for (const zone of sample.zones) {
      const zoneRing = outerRingOf(zone.geometry);
      const inside: number[] = [];
      const outside: number[] = [];
      features.forEach((feature, index) => {
        const [lon, lat] = pointOf(feature);
        const value = values[index]!;
        (pointInRing(lon, lat, zoneRing) ? inside : outside).push(value);
      });
      expect(inside.length).toBeGreaterThanOrEqual(3);
      expect(outside.length).toBeGreaterThan(inside.length);
      expect(mean(inside)).toBeLessThan(mean(outside) - 8);
    }
  });

  it('converts samples into fresh workspace FieldRecords without sharing references', () => {
    const now = '2026-12-29T12:00:00.000Z';
    const records = createSampleFieldRecords(now);
    expect(records).toHaveLength(3);
    for (const record of records) {
      expect(record.createdAt).toBe(now);
      expect(record.updatedAt).toBe(now);
      expect(record.scenarios).toEqual([]);
      expect(record.boundary).not.toBeNull();
      expect(record.boundary?.type).toBe('Feature');
    }
    expect(records.map((r) => r.province)).toEqual(['AB', 'SK', 'MB']);
    expect(records.map((r) => r.legalLandDesc)).toEqual([
      'NE-32-50-06-W4',
      'SW-14-49-28-W3',
      'SE-20-10-19-W1',
    ]);

    const original = SAMPLE_DATASETS[0]!;
    const originalZoneName = original.zones[0]!.name;
    const single = sampleToFieldRecord(original, now);
    expect(single.id).toBe(original.id);
    single.zones[0]!.name = 'mutated';
    single.obstacles.pop();
    if (single.boundary?.geometry.type !== 'Polygon') throw new Error('Expected polygon boundary');
    single.boundary.geometry.coordinates[0]![0]![0] = 0;
    expect(original.zones[0]!.name).toBe(originalZoneName);
    expect(original.obstacles.length).toBeGreaterThan(0);
    if (original.boundary?.geometry.type !== 'Polygon') throw new Error('Expected polygon boundary');
    expect(original.boundary.geometry.coordinates[0]![0]![0]).not.toBe(0);

    const a = createSampleFieldRecords(now);
    const b = createSampleFieldRecords(now);
    expect(a[0]).not.toBe(b[0]);
    expect(a[0]!.zones).not.toBe(b[0]!.zones);
    expect(a[0]!.layers).not.toBe(b[0]!.layers);
  });
});
