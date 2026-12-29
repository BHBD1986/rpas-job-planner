import { z } from 'zod';
import type { FarmWorkspace } from '../types';

const geoPolygonSchema = z
  .object({
    type: z.literal('Feature'),
    properties: z.record(z.unknown()).nullable().optional(),
    geometry: z.object({
      type: z.enum(['Polygon', 'MultiPolygon']),
      coordinates: z.array(z.unknown()),
    }),
  })
  .passthrough();

const obstacleSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['slough', 'bush', 'powerline', 'yard', 'setback', 'other']),
  geometry: geoPolygonSchema,
  areaAcres: z.number().finite().nonnegative(),
});

const managementZoneSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  geometry: geoPolygonSchema,
  netAreaAcres: z.number().finite().nonnegative(),
  soilNotes: z.string().optional(),
  observedYieldInZone: z.number().finite().nullable().optional(),
  referenceYield: z.number().finite().nullable().optional(),
});

const stagingPointSchema = z.object({
  lat: z.number().finite(),
  lon: z.number().finite(),
  label: z.string(),
});

const imageOverlaySchema = z.object({
  dataUrl: z.string(),
  centerLat: z.number().finite(),
  centerLon: z.number().finite(),
  widthM: z.number().finite().positive(),
  heightM: z.number().finite().positive(),
  rotationDeg: z.number().finite(),
  opacity: z.number().finite().min(0).max(1),
});

const importedLayerSchema = z.object({
  id: z.string(),
  name: z.string(),
  format: z.enum(['isoxml', 'shapefile', 'geojson', 'kml', 'csv', 'image_overlay']),
  role: z.enum(['yield', 'ndvi', 'soil', 'boundary', 'prescription', 'reference']),
  visible: z.boolean(),
  opacity: z.number().finite().min(0).max(1),
  colorScale: z.enum(['ryg', 'blue_orange', 'viridis']).optional(),
  valueProperty: z.string().optional(),
  valueUnit: z.string().optional(),
  geojson: z
    .object({
      type: z.literal('FeatureCollection'),
      features: z.array(z.record(z.unknown())),
    })
    .passthrough()
    .optional(),
  imageOverlay: imageOverlaySchema.optional(),
  stats: z
    .object({
      min: z.number().finite(),
      max: z.number().finite(),
      mean: z.number().finite(),
      count: z.number().int().nonnegative(),
    })
    .optional(),
  importedAt: z.string(),
});

const econParamsSchema = z.object({
  horizonYears: z.number().int().min(1).max(10),
  discountRate: z.number().finite().min(0).max(1),
  commodityName: z.string(),
  commodityPricePerUnit: z.number().finite().nonnegative(),
  commodityUnit: z.enum(['bu', 'ton', 'AUM']),
});

const alternativeParamsSchema = z.object({
  selected: z.enum([
    'do_nothing',
    'helicopter',
    'custom_spin_spreader',
    'custom_floater',
    'custom_valmar',
  ]),
  applyWholeField: z.boolean(),
  customRatePerAc: z.number().finite().nonnegative(),
  mobilizationFeeCad: z.number().finite().nonnegative(),
  tramplingLossPct: z.number().finite().min(0).max(100),
  cropValuePerAc: z.number().finite().nonnegative(),
});

const scenarioBaseFields = {
  id: z.string(),
  fieldId: z.string(),
  name: z.string(),
  econ: econParamsSchema,
  alternative: alternativeParamsSchema,
  notes: z.string(),
  updatedAt: z.string(),
};

const scenarioSchema = z.discriminatedUnion('plannerType', [
  z.object({
    ...scenarioBaseFields,
    plannerType: z.literal('pasture_seed'),
    zonesConfig: z.array(
      z.object({
        zoneId: z.string(),
        speciesMix: z.array(
          z.object({
            speciesId: z.string(),
            lbPerAc: z.number().finite().nonnegative(),
            priceOverrideCad: z.number().finite().nonnegative().nullable().optional(),
          })
        ),
        expectedForageGainPerYr: z.number().finite().nonnegative(),
        forageUnit: z.enum(['ton', 'AUM']),
      })
    ),
  }),
  z.object({
    ...scenarioBaseFields,
    plannerType: z.literal('micronutrient'),
    zonesConfig: z.array(
      z.object({
        zoneId: z.string(),
        productId: z.string(),
        elementalRateLbPerAc: z.number().finite().nonnegative().nullable(),
        soilTestPpm: z.number().finite().nonnegative().nullable().optional(),
        expectedYieldGainBuPerAc: z.number().finite().nonnegative().nullable(),
        yieldGainAutoCalculated: z.boolean(),
      })
    ),
  }),
  z.object({
    ...scenarioBaseFields,
    plannerType: z.literal('fall_herbicide'),
    zonesConfig: z.array(
      z.object({
        zoneId: z.string(),
        productId: z.string(),
        productRateLbPerAc: z.number().finite().nonnegative().nullable(),
        weedTargetNotes: z.string(),
        expectedYieldGainBuPerAc: z.number().finite().nonnegative().nullable(),
        yieldGainAutoCalculated: z.boolean(),
      })
    ),
  }),
  z.object({
    ...scenarioBaseFields,
    plannerType: z.literal('pasture_herbicide'),
    zonesConfig: z.array(
      z.object({
        zoneId: z.string(),
        productId: z.string(),
        productRatePerAc: z.number().finite().nonnegative().nullable(),
        waterVolumeGpa: z.number().finite().nonnegative().nullable(),
        manualEfficacyOverridePct: z.number().finite().min(0).max(100).nullable(),
        expectedForageGainPerYr: z.number().finite().nonnegative(),
        forageUnit: z.enum(['ton', 'AUM']),
      })
    ),
  }),
]);

const fieldRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  province: z.enum(['AB', 'SK', 'MB']),
  legalLandDesc: z.string().optional(),
  cropOrPastureType: z.string(),
  boundary: geoPolygonSchema.nullable(),
  grossAreaAcres: z.number().finite().nonnegative(),
  netTreatableAcres: z.number().finite().nonnegative(),
  obstacles: z.array(obstacleSchema),
  zones: z.array(managementZoneSchema),
  stagingPoint: stagingPointSchema.nullable(),
  layers: z.array(importedLayerSchema),
  scenarios: z.array(scenarioSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const ownershipParamsSchema = z.object({
  aircraftId: z.string(),
  customAircraftOverride: z.record(z.unknown()).optional(),
  includeSprayKit: z.boolean(),
  includeSpreaderKit: z.boolean(),
  batteryCount: z.number().int().nonnegative(),
  batteryPriceOverrideCad: z.number().finite().nonnegative().nullable().optional(),
  chargerPriceCad: z.number().finite().nonnegative(),
  generatorPriceCad: z.number().finite().nonnegative(),
  mixingSystemCad: z.number().finite().nonnegative(),
  truckTrailerOverrideCad: z.number().finite().nonnegative(),
  totalAnnualFarmAcres: z.number().finite().positive(),
  usefulLifeYears: z.number().finite().positive(),
  salvageValuePct: z.number().finite().min(0).max(1),
  interestRate: z.number().finite().min(0).max(1),
  annualInsuranceCad: z.number().finite().nonnegative(),
  annualRepairsFixedCad: z.number().finite().nonnegative(),
  annualLicensingSfocCad: z.number().finite().nonnegative(),
  annualStorageCad: z.number().finite().nonnegative(),
  operatorWagePerHr: z.number().finite().nonnegative(),
  genFuelLPerHr: z.number().finite().nonnegative(),
  fuelPricePerL: z.number().finite().nonnegative(),
  variableMaintPerHr: z.number().finite().nonnegative(),
  flightCyclesPerHr: z.number().finite().nonnegative(),
  turnaroundMin: z.number().finite().nonnegative(),
});

const customRpasParamsSchema = z.object({
  sprayRatePerAc: z.number().finite().nonnegative(),
  spreadRatePerAc: z.number().finite().nonnegative(),
  seedingRatePerAc: z.number().finite().nonnegative(),
  mobilizationFeeCad: z.number().finite().nonnegative(),
  minimumJobCad: z.number().finite().nonnegative(),
});

export const farmWorkspaceSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  farmName: z.string(),
  studentName: z.string(),
  studentId: z.string(),
  termLabel: z.string(),
  units: z.enum(['imperial', 'metric']),
  equipment: z.object({
    mode: z.enum(['own', 'custom_rpas']),
    ownership: ownershipParamsSchema,
    customRpas: customRpasParamsSchema,
  }),
  catalogOverrides: z.record(z.unknown()),
  fields: z.array(fieldRecordSchema),
  activeFieldId: z.string().nullable(),
  activeScenarioId: z.string().nullable(),
  updatedAt: z.string(),
});

export type ParseWorkspaceResult =
  | { ok: true; workspace: FarmWorkspace }
  | { ok: false; error: string };

export function serializeWorkspace(workspace: FarmWorkspace): string {
  return JSON.stringify(workspace, null, 2);
}

export function parseWorkspaceJson(raw: string): ParseWorkspaceResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      error: 'The selected file is not valid JSON. Please choose a PA 300 .json project file.',
    };
  }

  const result = farmWorkspaceSchema.safeParse(parsed);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const pathLabel = firstIssue ? firstIssue.path.join('.') || 'root' : 'root';
    const message = firstIssue?.message ?? 'Schema mismatch';
    return {
      ok: false,
      error: `Invalid project file (${pathLabel}): ${message}. Make sure it is a schemaVersion 1 PA 300 export.`,
    };
  }

  return { ok: true, workspace: result.data as unknown as FarmWorkspace };
}

export function buildProjectFilename(farmName: string): string {
  const safeName =
    farmName
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'FarmProject';
  const datePart = new Date().toISOString().slice(0, 10);
  return `PA300_${safeName}_${datePart}.json`;
}

export function exportWorkspaceToJson(workspace: FarmWorkspace): void {
  const json = serializeWorkspace(workspace);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = buildProjectFilename(workspace.farmName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function importWorkspaceFromFile(file: File): Promise<ParseWorkspaceResult> {
  try {
    const text = await file.text();
    return parseWorkspaceJson(text);
  } catch {
    return { ok: false, error: 'Could not read the selected file.' };
  }
}
