import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import shp from 'shpjs';
import { getEffectiveCatalog } from '../../data/catalogHelpers';
import { createSampleFieldRecords } from '../../data/sampleDatasets';
import { computeScenario } from '../../engine/plannerMath';
import { gpaToLHa, lbAcToKgHa } from '../../engine/units';
import { createDefaultEquipmentProfile } from '../../store/defaults';
import type { MicronutrientScenario, PastureHerbicideScenario } from '../../types/planners';
import { buildDjiExportBundle, checkExportReadiness } from '../exporters/djiBundleExporter';

describe('djiShapefileWriter & djiBundleExporter', () => {
  it('round-trips a Micronutrient DJI prescription shapefile through shpjs with GRANULAR PRODUCT rate', async () => {
    const catalog = getEffectiveCatalog();
    const equipment = createDefaultEquipmentProfile();
    const vermilion = createSampleFieldRecords().find((f) => f.province === 'AB')!;
    const cuZone = vermilion.zones[0]!;

    const scenario: MicronutrientScenario = {
      id: 'sc-micro',
      fieldId: vermilion.id,
      name: 'Cu 5% Trial',
      plannerType: 'micronutrient',
      econ: {
        horizonYears: 5,
        discountRate: 0.05,
        commodityName: 'Wheat',
        commodityPricePerUnit: 7.25,
        commodityUnit: 'bu',
      },
      alternative: {
        selected: 'custom_spin_spreader',
        applyWholeField: false,
        customRatePerAc: 9.5,
        mobilizationFeeCad: 250,
        tramplingLossPct: 0,
        cropValuePerAc: 450,
      },
      zonesConfig: [
        {
          zoneId: cuZone.id,
          productId: 'ruffin_tuff_cu5',
          elementalRateLbPerAc: 2, // -> 40 lb granular product/ac (~44.83 kg/ha)
          expectedYieldGainBuPerAc: 6,
          yieldGainAutoCalculated: false,
        },
      ],
      notes: '',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const calc = computeScenario(scenario, vermilion, equipment, catalog, 250);
    const readiness = checkExportReadiness(vermilion, scenario, calc);
    expect(readiness.ready).toBe(true);
    expect(readiness.warnings.some((w) => w.includes('GRANULAR PRODUCT'))).toBe(true);

    const bundle = await buildDjiExportBundle(vermilion, scenario, calc, 'imperial');
    expect(bundle.zip.file('prescription/rx_map.shp')).not.toBeNull();
    expect(bundle.zip.file('prescription/rx_map.shx')).not.toBeNull();
    expect(bundle.zip.file('prescription/rx_map.dbf')).not.toBeNull();
    expect(bundle.zip.file('prescription/rx_map.prj')).not.toBeNull();
    expect(bundle.zip.file('boundaries/field_and_obstacles.kml')).not.toBeNull();
    expect(bundle.zip.file('README_DJI_IMPORT.txt')).not.toBeNull();

    // Re-zip ONLY the prescription shapefile files so shpjs parses it like QGIS / DJI SmartFarm
    const rxOnly = new JSZip();
    rxOnly.file('rx_map.shp', await bundle.zip.file('prescription/rx_map.shp')!.async('uint8array'));
    rxOnly.file('rx_map.shx', await bundle.zip.file('prescription/rx_map.shx')!.async('uint8array'));
    rxOnly.file('rx_map.dbf', await bundle.zip.file('prescription/rx_map.dbf')!.async('uint8array'));
    rxOnly.file('rx_map.prj', await bundle.zip.file('prescription/rx_map.prj')!.async('string'));
    const rxBuf = await rxOnly.generateAsync({ type: 'arraybuffer' });

    const parsed = await shp(rxBuf);
    const fc = Array.isArray(parsed) ? parsed[0]! : parsed;
    expect(fc.features.length).toBe(vermilion.zones.length);

    const cuFeature = fc.features.find((f) => String(f.properties?.ZONE_NAME).includes('Cu'));
    expect(cuFeature).toBeDefined();
    expect(Number(cuFeature!.properties?.RATE_LBAC)).toBeCloseTo(40, 1);
    expect(Number(cuFeature!.properties?.RATE_KGHA)).toBeCloseTo(lbAcToKgHa(40), 1);
    expect(String(cuFeature!.properties?.PRODUCT)).toContain('Ruffin Tuff');
    expect(String(cuFeature!.properties?.PLANNER)).toBe('micronutrient');
  });

  it('round-trips a Pasture Herbicide scenario with metric WATER_LHA and blocks blank Blue Book rates', async () => {
    const catalog = getEffectiveCatalog();
    const equipment = createDefaultEquipmentProfile();
    const pasture = createSampleFieldRecords().find((f) => f.province === 'SK')!;
    const willowZone = pasture.zones.find((z) => z.name.toLowerCase().includes('willow'))!;

    const incomplete: PastureHerbicideScenario = {
      id: 'sc-herb-inc',
      fieldId: pasture.id,
      name: 'Brush Control',
      plannerType: 'pasture_herbicide',
      econ: {
        horizonYears: 5,
        discountRate: 0.05,
        commodityName: 'Hay',
        commodityPricePerUnit: 185,
        commodityUnit: 'ton',
      },
      alternative: {
        selected: 'helicopter',
        applyWholeField: false,
        customRatePerAc: 45,
        mobilizationFeeCad: 750,
        tramplingLossPct: 0,
        cropValuePerAc: 0,
      },
      zonesConfig: [
        {
          zoneId: willowZone.id,
          productId: 'reclaim_ii',
          productRatePerAc: null,
          waterVolumeGpa: null,
          manualEfficacyOverridePct: null,
          expectedForageGainPerYr: 0.8,
          forageUnit: 'ton',
        },
      ],
      notes: '',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const incCalc = computeScenario(incomplete, pasture, equipment, catalog, 200);
    expect(checkExportReadiness(pasture, incomplete, incCalc).ready).toBe(false);

    const complete: PastureHerbicideScenario = {
      ...incomplete,
      zonesConfig: [
        {
          ...incomplete.zonesConfig[0]!,
          productRatePerAc: 1.5,
          waterVolumeGpa: 5,
        },
      ],
    };
    const calc = computeScenario(complete, pasture, equipment, catalog, 200);
    const bundle = await buildDjiExportBundle(pasture, complete, calc, 'metric');

    const rxOnly = new JSZip();
    rxOnly.file('rx_map.shp', await bundle.zip.file('prescription/rx_map.shp')!.async('uint8array'));
    rxOnly.file('rx_map.shx', await bundle.zip.file('prescription/rx_map.shx')!.async('uint8array'));
    rxOnly.file('rx_map.dbf', await bundle.zip.file('prescription/rx_map.dbf')!.async('uint8array'));
    rxOnly.file('rx_map.prj', await bundle.zip.file('prescription/rx_map.prj')!.async('string'));
    const parsed = await shp(await rxOnly.generateAsync({ type: 'arraybuffer' }));
    const fc = Array.isArray(parsed) ? parsed[0]! : parsed;

    const willowFeature = fc.features.find((f) => String(f.properties?.ZONE_NAME).includes('Willow'));
    expect(willowFeature).toBeDefined();
    expect(Number(willowFeature!.properties?.WATER_GPA)).toBeCloseTo(5, 1);
    expect(Number(willowFeature!.properties?.WATER_LHA)).toBeCloseTo(gpaToLHa(5), 1);
  });
});
