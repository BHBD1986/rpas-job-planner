import { describe, expect, it } from 'vitest';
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
} from '../sampleDatasets';

describe('catalog.json & catalogHelpers', () => {
  it('loads all required reference links and disclaimer', () => {
    expect(BASE_CATALOG.catalogVersion).toBe('2026-12');
    expect(BASE_CATALOG.disclaimer).toContain('$10,000');
    expect(BASE_CATALOG.referenceLinks.auav).toContain('auav.ca');
    expect(BASE_CATALOG.referenceLinks.ufaPastureSeed).toContain('ufa.com');
    expect(BASE_CATALOG.referenceLinks.speedyDroneOverseeding).toContain('speedydrone.ca');
    expect(BASE_CATALOG.referenceLinks.albertaBlueBook).toContain('alberta.ca');
  });

  it('includes all required Canadian aircraft IDs', () => {
    const ids = BASE_CATALOG.aircraft.map((a) => a.id);
    for (const id of [
      'dji_t25',
      'dji_t40',
      'dji_t50',
      'dji_t100',
      'auav_a55',
      'auav_a70',
      'custom_aircraft',
    ]) {
      expect(ids).toContain(id);
    }
    expect(getAircraftById(BASE_CATALOG, 'dji_t50')?.maxPayloadKg).toBe(50);
    expect(getAircraftById(BASE_CATALOG, 'auav_a70')?.sourceUrl).toContain('auav.ca');
    expect(getAircraftById(BASE_CATALOG, 'does_not_exist')).toBeUndefined();
  });

  it('has exact PA 300 micronutrient prices and analyses', () => {
    const cu = getMicroById(BASE_CATALOG, 'ruffin_tuff_cu5');
    expect(cu?.analysisFraction).toBe(0.05);
    expect(cu?.pricePerLbElementCad).toBe(16.53);

    const b = getMicroById(BASE_CATALOG, 'amp_boron_10');
    expect(b?.analysisFraction).toBe(0.1);
    expect(b?.pricePerLbElementCad).toBe(12.0);
  });

  it('has exact PA 300 pasture herbicide prices and target types', () => {
    const reclaim = getPastureHerbById(BASE_CATALOG, 'reclaim_ii');
    expect(reclaim?.pricePerAcCad).toBe(58.35);
    expect(reclaim?.targetType).toBe('woody');

    const restore = getPastureHerbById(BASE_CATALOG, 'restore_ii');
    expect(restore?.pricePerAcCad).toBe(44.79);
    expect(restore?.targetType).toBe('invasive_weed');

    const grazon = getPastureHerbById(BASE_CATALOG, 'grazon_xc');
    expect(grazon?.pricePerAcCad).toBe(65.38);
    expect(grazon?.targetType).toBe('woody');
  });

  it('marks fall granular herbicides as placeholder prices with Blue Book hints', () => {
    const avadex = getFallHerbById(BASE_CATALOG, 'avadex_microactiv');
    expect(avadex?.isPlaceholderPrice).toBe(true);
    expect(avadex?.blueBookHint).toContain('Blue Book');
    expect(getSeedById(BASE_CATALOG, 'red_clover')?.suggestedRateMinLbAc).toBe(3);
  });

  it('merges price overrides and custom items without mutating BASE_CATALOG', () => {
    const originalT50 = getAircraftById(BASE_CATALOG, 'dji_t50')?.baseAirframeCad;
    const originalCu = getMicroById(BASE_CATALOG, 'ruffin_tuff_cu5')?.pricePerLbElementCad;

    const overrides = {
      aircraftPrices: { dji_t50: { baseAirframeCad: 26500 } },
      seedPrices: { red_clover: 5.1 },
      micronutrientOverrides: { ruffin_tuff_cu5: { pricePerLbElementCad: 18.0 } },
      fallHerbicidePrices: { avadex_microactiv: 4.1 },
      pastureHerbicidePrices: { reclaim_ii: 61.0 },
      benchmarkRates: {
        helicopterPerAc: 52,
        commodityPrices: { wheatPerBu: 8.5 },
      },
      customSeeds: [
        {
          id: 'custom_fescue',
          name: 'Creeping Red Fescue',
          category: 'grass' as const,
          defaultPricePerLbCad: 3.9,
          suggestedRateMinLbAc: 4,
          suggestedRateMaxLbAc: 8,
          bulkDensityKgPerL: 0.3,
          broadcastEstablishmentNote: 'Custom test grass.',
          sourceUrl: '',
        },
      ],
    };

    expect(hasOverrides(overrides)).toBe(true);
    const merged = getEffectiveCatalog(overrides);

    expect(getAircraftById(merged, 'dji_t50')?.baseAirframeCad).toBe(26500);
    expect(getSeedById(merged, 'red_clover')?.defaultPricePerLbCad).toBe(5.1);
    expect(getSeedById(merged, 'custom_fescue')?.name).toBe('Creeping Red Fescue');
    expect(getMicroById(merged, 'ruffin_tuff_cu5')?.pricePerLbElementCad).toBe(18.0);
    expect(getFallHerbById(merged, 'avadex_microactiv')?.defaultPricePerLbCad).toBe(4.1);
    expect(getPastureHerbById(merged, 'reclaim_ii')?.pricePerAcCad).toBe(61.0);
    expect(merged.benchmarkRates.helicopterPerAc).toBe(52);
    expect(merged.benchmarkRates.commodityPrices.wheatPerBu).toBe(8.5);
    expect(merged.benchmarkRates.commodityPrices.canolaPerBu).toBe(
      BASE_CATALOG.benchmarkRates.commodityPrices.canolaPerBu,
    );

    // Base catalog remains untouched
    expect(getAircraftById(BASE_CATALOG, 'dji_t50')?.baseAirframeCad).toBe(originalT50);
    expect(getMicroById(BASE_CATALOG, 'ruffin_tuff_cu5')?.pricePerLbElementCad).toBe(originalCu);
    expect(getSeedById(BASE_CATALOG, 'custom_fescue')).toBeUndefined();

    // Empty overrides reset cleanly
    expect(hasOverrides({})).toBe(false);
    expect(hasOverrides({ seedPrices: {}, customSeeds: [] })).toBe(false);
    const reset = getEffectiveCatalog({});
    expect(getAircraftById(reset, 'dji_t50')?.baseAirframeCad).toBe(originalT50);
  });
});

describe('Prairie sampleDatasets', () => {
  it('provides three Prairie sample fields across AB, SK, and MB', () => {
    expect(SAMPLE_DATASETS).toHaveLength(3);
    const records = createSampleFieldRecords();
    expect(records.map((f) => f.province)).toEqual(['AB', 'SK', 'MB']);
    expect(records.map((f) => f.legalLandDesc)).toEqual([
      'NE-32-50-06-W4',
      'SW-14-49-28-W3',
      'SE-20-10-19-W1',
    ]);
    expect(getSampleDatasetById('sample-vermilion-ab-crop')?.province).toBe('AB');
  });

  it('has valid closed WGS84 GeoJSON rings inside Prairie coordinates', () => {
    for (const field of createSampleFieldRecords()) {
      expect(field.boundary).not.toBeNull();
      const poly = field.boundary!.geometry;
      expect(poly.type).toBe('Polygon');
      const ring = poly.type === 'Polygon' ? poly.coordinates[0]! : [];
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring[0]).toEqual(ring[ring.length - 1]);

      for (const [lon, lat] of ring) {
        expect(lon).toBeGreaterThanOrEqual(-115);
        expect(lon).toBeLessThanOrEqual(-95);
        expect(lat).toBeGreaterThanOrEqual(49);
        expect(lat).toBeLessThanOrEqual(55);
      }

      expect(ringAreaAcres(ring as [number, number][])).toBeGreaterThan(100);
      expect(field.netTreatableAcres).toBeLessThan(field.grossAreaAcres);
    }
  });

  it('includes synthetic yield layers where in-zone mean yield is lower than reference yield', () => {
    const cropSamples = createSampleFieldRecords().filter((f) => f.province !== 'SK');
    expect(cropSamples).toHaveLength(2);
    for (const field of cropSamples) {
      const yieldLayer = field.layers.find((l) => l.role === 'yield');
      expect(yieldLayer).toBeDefined();
      expect(yieldLayer?.geojson?.features.length).toBeGreaterThanOrEqual(25);
      for (const zone of field.zones) {
        expect(zone.observedYieldInZone).not.toBeNull();
        expect(zone.referenceYield).not.toBeNull();
        expect(zone.observedYieldInZone!).toBeLessThan(zone.referenceYield!);
      }
    }
  });
});
