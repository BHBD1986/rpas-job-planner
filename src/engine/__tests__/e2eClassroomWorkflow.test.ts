import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import shp from 'shpjs';
import { getEffectiveCatalog } from '../../data/catalogHelpers';
import { createSampleFieldRecords } from '../../data/sampleDatasets';
import { computeZoneYieldGap } from '../../gis/yieldGap';
import { buildDjiExportBundle, checkExportReadiness } from '../../gis/exporters/djiBundleExporter';
import { createDefaultWorkspace } from '../../store/defaults';
import { parseWorkspaceJson, serializeWorkspace } from '../../store/projectIO';
import type {
  FallHerbicideScenario,
  MicronutrientScenario,
  PastureHerbicideScenario,
  PastureSeedScenario,
} from '../../types/planners';
import { computeScenario } from '../plannerMath';
import { gpaToLHa, lbAcToKgHa } from '../units';

describe('End-to-end PA 300 classroom workflow', () => {
  it('runs all 4 planners across all 3 Prairie samples, verifies yield-gap, DJI export round-trip, and .json save/open', async () => {
    const catalog = getEffectiveCatalog();
    const ws = createDefaultWorkspace();
    ws.farmName = 'Lakeland PA 300 Demo Farm';
    ws.studentName = 'Jordan Prairie';
    ws.studentId = 'W2027-040';
    ws.fields = createSampleFieldRecords();

    const vermilion = ws.fields.find((f) => f.province === 'AB')!;
    const lloydminster = ws.fields.find((f) => f.province === 'SK')!;
    const brandon = ws.fields.find((f) => f.province === 'MB')!;

    // 1. Planner 1 — Pasture Overseeding (Lloydminster SK)
    const hilltops = lloydminster.zones[0]!;
    const seedScenario: PastureSeedScenario = {
      id: 'e2e-seed',
      fieldId: lloydminster.id,
      name: 'Frost-Seed Clover',
      plannerType: 'pasture_seed',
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
          zoneId: hilltops.id,
          speciesMix: [
            { speciesId: 'red_clover', lbPerAc: 4 },
            { speciesId: 'white_clover', lbPerAc: 2 },
          ],
          expectedForageGainPerYr: 0.4,
          forageUnit: 'ton',
        },
      ],
      notes: '',
      updatedAt: '2026-12-29T12:00:00Z',
    };
    const seedCalc = computeScenario(seedScenario, lloydminster, ws.equipment, catalog, 250);
    expect(seedCalc.isComplete).toBe(true);
    expect(seedCalc.flight.loadsRequired).toBeGreaterThanOrEqual(1);
    expect(seedCalc.comparisonRows.map((r) => r.id)).toContain('helicopter');

    // 2. Planner 2 — Soil Micronutrients + Auto Yield-Gap (Vermilion AB)
    const yieldLayer = vermilion.layers.find((l) => l.role === 'yield')!;
    const cuZone = vermilion.zones[0]!;
    const gap = computeZoneYieldGap(cuZone, vermilion.boundary, vermilion.zones.slice(1), yieldLayer, 10, 200);
    expect(gap.yieldGap).not.toBeNull();
    expect(gap.yieldGap!).toBeGreaterThan(5);

    const microScenario: MicronutrientScenario = {
      id: 'e2e-micro',
      fieldId: vermilion.id,
      name: 'Cu 5% Precision',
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
        applyWholeField: true,
        customRatePerAc: 9.5,
        mobilizationFeeCad: 250,
        tramplingLossPct: 2,
        cropValuePerAc: 450,
      },
      zonesConfig: [
        {
          zoneId: cuZone.id,
          productId: 'ruffin_tuff_cu5',
          elementalRateLbPerAc: 2, // 40 lb granular product/ac
          expectedYieldGainBuPerAc: gap.yieldGap,
          yieldGainAutoCalculated: true,
        },
      ],
      notes: '',
      updatedAt: '2026-12-29T12:00:00Z',
    };
    const microCalc = computeScenario(microScenario, vermilion, ws.equipment, catalog, 250);
    expect(microCalc.isComplete).toBe(true);
    expect(microCalc.zones[0]!.appliedProductRatePerAc).toBeCloseTo(40, 2);
    expect(microCalc.spotVsWholeFieldProductSavingsCad!).toBeGreaterThan(0);

    // DJI Export round-trip check for Planner 2
    const microBundle = await buildDjiExportBundle(vermilion, microScenario, microCalc, 'imperial');
    const microRxZip = new JSZip();
    for (const ext of ['shp', 'shx', 'dbf', 'prj']) {
      microRxZip.file(
        `rx_map.${ext}`,
        await microBundle.zip.file(`prescription/rx_map.${ext}`)!.async('uint8array'),
      );
    }
    const microParsed = await shp(await microRxZip.generateAsync({ type: 'arraybuffer' }));
    const microFc = Array.isArray(microParsed) ? microParsed[0]! : microParsed;
    const cuFeat = microFc.features.find((f) => String(f.properties?.ZONE_NAME).includes('Cu'))!;
    expect(Number(cuFeat.properties?.RATE_KGHA)).toBeCloseTo(lbAcToKgHa(40), 1);

    // 3. Planner 3 — Fall Granular Herbicide (Brandon MB)
    const weedZone = brandon.zones.find((z) => z.name.toLowerCase().includes('weed'))!;
    const fallBlank: FallHerbicideScenario = {
      id: 'e2e-fall',
      fieldId: brandon.id,
      name: 'Fall Weed Patch',
      plannerType: 'fall_herbicide',
      econ: {
        horizonYears: 1,
        discountRate: 0.05,
        commodityName: 'Wheat',
        commodityPricePerUnit: 7.25,
        commodityUnit: 'bu',
      },
      alternative: {
        selected: 'custom_valmar',
        applyWholeField: true,
        customRatePerAc: 12.5,
        mobilizationFeeCad: 350,
        tramplingLossPct: 0,
        cropValuePerAc: 0,
      },
      zonesConfig: [
        {
          zoneId: weedZone.id,
          productId: 'edge_microactiv',
          productRateLbPerAc: null,
          weedTargetNotes: 'Cleavers and kochia',
          expectedYieldGainBuPerAc: 8,
          yieldGainAutoCalculated: false,
        },
      ],
      notes: '',
      updatedAt: '2026-12-29T12:00:00Z',
    };
    const fallBlankCalc = computeScenario(fallBlank, brandon, ws.equipment, catalog, 300);
    expect(fallBlankCalc.isComplete).toBe(false);
    expect(checkExportReadiness(brandon, fallBlank, fallBlankCalc).ready).toBe(false);

    const fallFilled: FallHerbicideScenario = {
      ...fallBlank,
      zonesConfig: [{ ...fallBlank.zonesConfig[0]!, productRateLbPerAc: 15 }],
    };
    const fallCalc = computeScenario(fallFilled, brandon, ws.equipment, catalog, 300);
    expect(fallCalc.isComplete).toBe(true);
    expect(checkExportReadiness(brandon, fallFilled, fallCalc).ready).toBe(true);

    // 4. Planner 4 — Pasture Herbicide (Lloydminster SK)
    const willowZone = lloydminster.zones.find((z) => z.name.toLowerCase().includes('willow'))!;
    const pastHerb: PastureHerbicideScenario = {
      id: 'e2e-past-herb',
      fieldId: lloydminster.id,
      name: 'Willow Brush Reclaim II',
      plannerType: 'pasture_herbicide',
      econ: {
        horizonYears: 5,
        discountRate: 0.05,
        commodityName: 'Grazing',
        commodityPricePerUnit: 36,
        commodityUnit: 'AUM',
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
          productRatePerAc: 1.5,
          waterVolumeGpa: 6,
          manualEfficacyOverridePct: null,
          expectedForageGainPerYr: 2.0,
          forageUnit: 'AUM',
        },
      ],
      notes: '',
      updatedAt: '2026-12-29T12:00:00Z',
    };
    const pastHerbCalc = computeScenario(pastHerb, lloydminster, ws.equipment, catalog, 250);
    expect(pastHerbCalc.isComplete).toBe(true);
    expect(pastHerbCalc.zones[0]!.efficacyFactor!).toBeGreaterThan(0.8);
    expect(pastHerbCalc.zones[0]!.productCostPerAc).toBe(58.35);

    const herbBundle = await buildDjiExportBundle(lloydminster, pastHerb, pastHerbCalc, 'metric');
    const herbRxZip = new JSZip();
    for (const ext of ['shp', 'shx', 'dbf', 'prj']) {
      herbRxZip.file(
        `rx_map.${ext}`,
        await herbBundle.zip.file(`prescription/rx_map.${ext}`)!.async('uint8array'),
      );
    }
    const herbParsed = await shp(await herbRxZip.generateAsync({ type: 'arraybuffer' }));
    const herbFc = Array.isArray(herbParsed) ? herbParsed[0]! : herbParsed;
    const willowFeat = herbFc.features.find((f) => String(f.properties?.ZONE_NAME).includes('Willow'))!;
    expect(Number(willowFeat.properties?.WATER_LHA)).toBeCloseTo(gpaToLHa(6), 1);

    // 5. Full .json workspace save/open round-trip
    lloydminster.scenarios = [seedScenario, pastHerb];
    vermilion.scenarios = [microScenario];
    brandon.scenarios = [fallFilled];

    const restored = parseWorkspaceJson(serializeWorkspace(ws));
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.workspace.fields).toHaveLength(3);
      expect(restored.workspace.equipment.ownership.mixingSystemCad).toBe(10000);
      expect(restored.workspace.fields.flatMap((f) => f.scenarios)).toHaveLength(4);
    }
  });
});
