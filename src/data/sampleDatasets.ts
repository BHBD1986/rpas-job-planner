import type { Feature, FeatureCollection, Point } from 'geojson';
import type { ImportedLayer, LayerStats } from '../types/layers';
import type {
  FieldRecord,
  GeoPolygon,
  ManagementZone,
  Obstacle,
  ObstacleKind,
  ProvinceCode,
  StagingPoint,
} from '../types/workspace';

/**
 * Built-in Prairie sample fields for PA 300 (SP02).
 * Coordinates are WGS84 [lon, lat] rings (closed, counter-clockwise not required).
 * Crop fields carry a deterministic synthetic yield-monitor point grid so the
 * Yield-Gap workflow produces meaningful results out of the box: points inside
 * each mapped deficiency / weed zone yield clearly lower than surrounding points.
 */

type LngLat = [number, number];

const SQM_PER_ACRE = 4046.8564224;
const M_PER_DEG_LAT = 111320;
export const SAMPLE_DATASET_TIMESTAMP = '2026-12-29T12:00:00.000Z';

const round1 = (value: number): number => Math.round(value * 10) / 10;
const round2 = (value: number): number => Math.round(value * 100) / 100;
const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

function closeRing(points: readonly LngLat[]): LngLat[] {
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const copy = points.map(([lon, lat]): LngLat => [lon, lat]);
  if (first[0] === last[0] && first[1] === last[1]) return copy;
  copy.push([first[0], first[1]]);
  return copy;
}

/** Build a closed ring from vertices listed without repeating the first vertex. */
function ring(...vertices: LngLat[]): LngLat[] {
  return closeRing(vertices);
}

function polygonGeometry(coordinates: readonly LngLat[]): GeoPolygon {
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [closeRing(coordinates)] },
  };
}

/** Local equirectangular shoelace area in acres (accurate to well under 1% for quarter-section fields). */
export function ringAreaAcres(coordinates: readonly LngLat[]): number {
  const closed = closeRing(coordinates);
  const meanLatRad = ((closed.reduce((sum, [, lat]) => sum + lat, 0) / closed.length) * Math.PI) / 180;
  const mx = M_PER_DEG_LAT * Math.cos(meanLatRad);
  const my = M_PER_DEG_LAT;
  let sum = 0;
  for (let i = 0; i < closed.length - 1; i++) {
    const [lon1, lat1] = closed[i]!;
    const [lon2, lat2] = closed[i + 1]!;
    sum += lon1 * mx * (lat2 * my) - lon2 * mx * (lat1 * my);
  }
  return Math.abs(sum) / 2 / SQM_PER_ACRE;
}

function outerRing(geometry: GeoPolygon): LngLat[] {
  const geom = geometry.geometry;
  const source = (geom.type === 'Polygon' ? geom.coordinates[0] : geom.coordinates[0]?.[0]) ?? [];
  return source.map((position): LngLat => [position[0]!, position[1]!]);
}

function pointInRing(lon: number, lat: number, coordinates: readonly LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = coordinates.length - 1; i < coordinates.length; j = i++) {
    const [xi, yi] = coordinates[i]!;
    const [xj, yj] = coordinates[j]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeObstacle(id: string, name: string, kind: ObstacleKind, coordinates: LngLat[]): Obstacle {
  return {
    id,
    name,
    kind,
    geometry: polygonGeometry(coordinates),
    areaAcres: round1(ringAreaAcres(coordinates)),
  };
}

function makeZone(
  id: string,
  name: string,
  color: string,
  coordinates: LngLat[],
  soilNotes: string,
): ManagementZone {
  return {
    id,
    name,
    color,
    geometry: polygonGeometry(coordinates),
    netAreaAcres: round1(ringAreaAcres(coordinates)),
    soilNotes,
    observedYieldInZone: null,
    referenceYield: null,
  };
}

type YieldPointProperties = {
  yield: number;
  zone: string;
};

type YieldFeature = Feature<Point, YieldPointProperties>;

interface YieldGridConfig {
  featurePrefix: string;
  seed: number;
  bounds: { lonMin: number; lonMax: number; latMin: number; latMax: number };
  cols: number;
  rows: number;
  baseYield: number;
  /** Bushels per acre removed while a point falls inside the named zone. */
  zonePenalties: Record<string, number>;
  obstacles: readonly Obstacle[];
  zones: readonly ManagementZone[];
}

function buildYieldFeatures(config: YieldGridConfig): YieldFeature[] {
  const { bounds, cols, rows, obstacles, zones } = config;
  const random = mulberry32(config.seed);
  const cellLon = (bounds.lonMax - bounds.lonMin) / cols;
  const cellLat = (bounds.latMax - bounds.latMin) / rows;
  const features: YieldFeature[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      // Draw the same number of random values for every cell so exclusions never shift the sequence.
      const jitterLon = (random() - 0.5) * 0.3 * cellLon;
      const jitterLat = (random() - 0.5) * 0.3 * cellLat;
      const noise = (random() - 0.5) * 5;
      const lon = round6(bounds.lonMin + (col + 0.5) * cellLon + jitterLon);
      const lat = round6(bounds.latMin + (row + 0.5) * cellLat + jitterLat);

      const inObstacle = obstacles.some((obstacle) => pointInRing(lon, lat, outerRing(obstacle.geometry)));
      if (inObstacle) continue;

      const zone = zones.find((candidate) => pointInRing(lon, lat, outerRing(candidate.geometry)));
      const trendX = ((lon - bounds.lonMin) / (bounds.lonMax - bounds.lonMin) - 0.5) * 4;
      const trendY = ((lat - bounds.latMin) / (bounds.latMax - bounds.latMin) - 0.5) * 3;
      const penalty = zone ? config.zonePenalties[zone.id] ?? 0 : 0;
      const value = round1(Math.max(5, config.baseYield + trendX + trendY + noise - penalty));

      features.push({
        type: 'Feature',
        id: `${config.featurePrefix}-${String(features.length + 1).padStart(3, '0')}`,
        properties: { yield: value, zone: zone ? zone.id : 'reference' },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      });
    }
  }

  return features;
}

function computeLayerStats(features: readonly YieldFeature[]): LayerStats {
  const values = features.map((feature) => feature.properties.yield);
  const count = values.length;
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    min: round1(Math.min(...values)),
    max: round1(Math.max(...values)),
    mean: round1(sum / Math.max(1, count)),
    count,
  };
}

function buildYieldLayer(
  id: string,
  name: string,
  features: YieldFeature[],
  valueUnit: string,
): ImportedLayer {
  const geojson: FeatureCollection<Point> = { type: 'FeatureCollection', features };
  return {
    id,
    name,
    format: 'geojson',
    role: 'yield',
    visible: true,
    opacity: 1,
    colorScale: 'ryg',
    valueProperty: 'yield',
    valueUnit,
    geojson,
    stats: computeLayerStats(features),
    importedAt: SAMPLE_DATASET_TIMESTAMP,
  };
}

/** Populate each zone's observed yield from the synthetic points and the field-wide reference mean. */
function summarizeZoneYields(zones: readonly ManagementZone[], features: readonly YieldFeature[]): ManagementZone[] {
  const mean = (values: number[]): number | null =>
    values.length ? round1(values.reduce((total, value) => total + value, 0) / values.length) : null;

  const inAnyZone = (feature: YieldFeature): boolean =>
    zones.some((zone) =>
      pointInRing(feature.geometry.coordinates[0]!, feature.geometry.coordinates[1]!, outerRing(zone.geometry)),
    );

  const referenceYield = mean(
    features.filter((feature) => !inAnyZone(feature)).map((feature) => feature.properties.yield),
  );

  return zones.map((zone) => {
    const zoneRing = outerRing(zone.geometry);
    const inZone = features
      .filter((feature) =>
        pointInRing(feature.geometry.coordinates[0]!, feature.geometry.coordinates[1]!, zoneRing),
      )
      .map((feature) => feature.properties.yield);
    return { ...zone, observedYieldInZone: mean(inZone), referenceYield };
  });
}

export interface SampleDataset {
  id: string;
  name: string;
  shortName: string;
  province: ProvinceCode;
  legalLandDesc: string;
  cropOrPastureType: string;
  description: string;
  center: { lat: number; lon: number };
  grossAreaAcres: number;
  netTreatableAcres: number;
  boundary: GeoPolygon;
  obstacles: Obstacle[];
  zones: ManagementZone[];
  stagingPoint: StagingPoint;
  layers: ImportedLayer[];
  recommendedPlanners: string[];
  /** Suggested catalog ids (seeds, micronutrients, herbicides) per management zone. */
  suggestedCatalogIdsByZone: Record<string, string[]>;
}

function netTreatable(gross: number, obstacles: readonly Obstacle[]): number {
  return round1(gross - obstacles.reduce((total, obstacle) => total + obstacle.areaAcres, 0));
}

// ---------------------------------------------------------------------------
// 1. Vermilion AB - Quarter Section Crop (NE-32-50-06-W4)
// ---------------------------------------------------------------------------
const vermilionBoundaryRing = ring(
  [-110.859, 53.35045],
  [-110.8471, 53.3505],
  [-110.847, 53.35755],
  [-110.8591, 53.3575],
);

const vermilionObstacles: Obstacle[] = [
  makeObstacle(
    'vermilion-slough',
    'Prairie slough',
    'slough',
    ring(
      [-110.85535, 53.35315],
      [-110.8551, 53.3536],
      [-110.85465, 53.35385],
      [-110.8542, 53.35365],
      [-110.85415, 53.3532],
      [-110.8546, 53.35295],
      [-110.85505, 53.35298],
    ),
  ),
  makeObstacle(
    'vermilion-powerline',
    'Powerline corridor',
    'powerline',
    ring(
      [-110.85232, 53.35055],
      [-110.85198, 53.35055],
      [-110.85198, 53.35745],
      [-110.85232, 53.35745],
    ),
  ),
];

const vermilionBaseZones: ManagementZone[] = [
  makeZone(
    'vermilion-cu-deficiency',
    'Cu deficiency - northwest knoll',
    '#3b82f6',
    ring(
      [-110.859, 53.35518],
      [-110.8556, 53.35518],
      [-110.8556, 53.3575],
      [-110.85905, 53.3575],
    ),
    'Low soil copper on eroded knoll; variable-rate Cu (Ruffin Tuff Cu 5%) trial zone.',
  ),
  makeZone(
    'vermilion-b-deficiency',
    'B deficiency - southeast flat',
    '#8b5cf6',
    ring(
      [-110.8504, 53.3506],
      [-110.8472, 53.3506],
      [-110.8472, 53.354],
      [-110.8504, 53.354],
    ),
    'Low soil boron on old cultivated flat; variable-rate B (AMP Boron 10) trial zone.',
  ),
  makeZone(
    'vermilion-wild-oat',
    'Wild oat patch - west side',
    '#ef4444',
    ring(
      [-110.85895, 53.35168],
      [-110.85565, 53.35168],
      [-110.85565, 53.35378],
      [-110.85895, 53.35378],
    ),
    'Historic wild oat patch; pre-seed / fall granular wild oat control trial area.',
  ),
];

const vermilionYieldFeatures = buildYieldFeatures({
  featurePrefix: 'vermilion-yp',
  seed: 5006,
  bounds: { lonMin: -110.859, lonMax: -110.8471, latMin: 53.35045, latMax: 53.35755 },
  cols: 7,
  rows: 6,
  baseYield: 62,
  zonePenalties: {
    'vermilion-cu-deficiency': 20,
    'vermilion-b-deficiency': 16,
    'vermilion-wild-oat': 14,
  },
  obstacles: vermilionObstacles,
  zones: vermilionBaseZones,
});

const vermilionZones = summarizeZoneYields(vermilionBaseZones, vermilionYieldFeatures);
const vermilionGrossAcres = round1(ringAreaAcres(vermilionBoundaryRing));

const vermilionSample: SampleDataset = {
  id: 'sample-vermilion-ab-crop',
  name: 'Vermilion AB - Quarter Section Crop',
  shortName: 'Vermilion Crop',
  province: 'AB',
  legalLandDesc: 'NE-32-50-06-W4',
  cropOrPastureType: 'Hard Red Spring Wheat (crop land)',
  description:
    '155-acre crop quarter near Vermilion, AB with a slough and powerline corridor, two localized Cu/B deficiency zones and a wild oat patch. Synthetic yield points show clear yield drag inside each zone so Yield-Gap analysis works out of the box.',
  center: { lat: 53.354, lon: -110.853 },
  grossAreaAcres: vermilionGrossAcres,
  netTreatableAcres: netTreatable(vermilionGrossAcres, vermilionObstacles),
  boundary: polygonGeometry(vermilionBoundaryRing),
  obstacles: vermilionObstacles,
  zones: vermilionZones,
  stagingPoint: { lat: 53.3502, lon: -110.8495, label: 'Roadside staging - section road approach (SE corner)' },
  layers: [
    buildYieldLayer(
      'vermilion-yield-2026',
      'Harvest yield monitor 2026 (synthetic)',
      vermilionYieldFeatures,
      'bu/ac',
    ),
  ],
  recommendedPlanners: [
    'Yield-gap analysis',
    'Variable-rate micronutrient prescription',
    'Fall granular herbicide planner',
    'RPAS job planner',
  ],
  suggestedCatalogIdsByZone: {
    'vermilion-cu-deficiency': ['ruffin_tuff_cu5'],
    'vermilion-b-deficiency': ['amp_boron_10'],
    'vermilion-wild-oat': ['avadex_microactiv', 'fortress_microactiv'],
  },
};

// ---------------------------------------------------------------------------
// 2. Lloydminster SK Border - Rolling Tame Pasture (SW-14-49-28-W3)
// ---------------------------------------------------------------------------
const lloydminsterBoundaryRing = ring(
  [-110.0113, 53.2748],
  [-110.00005, 53.27485],
  [-110.0, 53.28162],
  [-110.01135, 53.28158],
);

const lloydminsterObstacles: Obstacle[] = [
  makeObstacle(
    'lloydminster-wet-draw',
    'Wet draw',
    'slough',
    ring(
      [-110.00645, 53.27825],
      [-110.00615, 53.27885],
      [-110.00555, 53.2791],
      [-110.0049, 53.2789],
      [-110.00465, 53.27835],
      [-110.00505, 53.2778],
      [-110.00585, 53.2777],
    ),
  ),
  makeObstacle(
    'lloydminster-bush-clump',
    'Bush clump',
    'bush',
    ring(
      [-110.0103, 53.27585],
      [-110.0101, 53.2764],
      [-110.00955, 53.27655],
      [-110.00925, 53.27615],
      [-110.00955, 53.2756],
      [-110.00995, 53.27555],
    ),
  ),
];

const lloydminsterBaseZones: ManagementZone[] = [
  makeZone(
    'lloydminster-thin-hilltops',
    'Thin hilltops - frost-seed clover',
    '#22c55e',
    ring(
      [-110.01125, 53.2794],
      [-110.0065, 53.27945],
      [-110.00645, 53.28152],
      [-110.0113, 53.2815],
    ),
    'Thin, droughty hilltops with low organic matter; frost-seed tame legume mix (red/white clover, birdsfoot trefoil).',
  ),
  makeZone(
    'lloydminster-willow',
    'Willow encroachment',
    '#f97316',
    ring(
      [-110.0042, 53.2753],
      [-110.0003, 53.27535],
      [-110.00025, 53.2783],
      [-110.00415, 53.27825],
    ),
    'Woody willow and shrub encroachment along the east flank; candidate for Reclaim II or Grazon XC brush control.',
  ),
  makeZone(
    'lloydminster-invasive-weed',
    'Invasive weed patch',
    '#ef4444',
    ring(
      [-110.0085, 53.2751],
      [-110.0055, 53.27512],
      [-110.00555, 53.2766],
      [-110.00845, 53.27655],
    ),
    'Non-woody invasive weed patch in south-central pasture; candidate for Restore II.',
  ),
];

const lloydminsterYieldFeatures = buildYieldFeatures({
  featurePrefix: 'lloydminster-yp',
  seed: 2027,
  bounds: { lonMin: -110.0113, lonMax: -110.00005, latMin: 53.2748, latMax: 53.28162 },
  cols: 7,
  rows: 6,
  baseYield: 3200,
  zonePenalties: {
    'lloydminster-thin-hilltops': 800,
    'lloydminster-willow': 1400,
    'lloydminster-invasive-weed': 1100,
  },
  obstacles: lloydminsterObstacles,
  zones: lloydminsterBaseZones,
});

const lloydminsterZones = summarizeZoneYields(lloydminsterBaseZones, lloydminsterYieldFeatures);

const lloydminsterGrossAcres = round1(ringAreaAcres(lloydminsterBoundaryRing));

const lloydminsterSample: SampleDataset = {
  id: 'sample-lloydminster-sk-pasture',
  name: 'Lloydminster SK Border - Rolling Tame Pasture',
  shortName: 'Lloydminster Pasture',
  province: 'SK',
  legalLandDesc: 'SW-14-49-28-W3',
  cropOrPastureType: 'Rolling tame pasture (grass/legume)',
  description:
    '140-acre rolling tame pasture on the AB/SK border with a wet draw and bush clump, thin hilltops for frost-seeding clover, woody willow encroachment for Reclaim II / Grazon XC and an invasive weed patch for Restore II.',
  center: { lat: 53.2782, lon: -110.0057 },
  grossAreaAcres: lloydminsterGrossAcres,
  netTreatableAcres: netTreatable(lloydminsterGrossAcres, lloydminsterObstacles),
  boundary: polygonGeometry(lloydminsterBoundaryRing),
  obstacles: lloydminsterObstacles,
  zones: lloydminsterZones,
  stagingPoint: { lat: 53.27455, lon: -110.0098, label: 'Approach staging - grid road approach (SW corner)' },
  layers: [
    buildYieldLayer(
      'lloydminster-yield-2026',
      'Forage biomass yield (synthetic)',
      lloydminsterYieldFeatures,
      'lb/ac',
    ),
  ],
  recommendedPlanners: [
    'Pasture seeding & blend planner',
    'Pasture herbicide planner',
    'RPAS job planner',
  ],
  suggestedCatalogIdsByZone: {
    'lloydminster-thin-hilltops': ['tame_legume_frost_seed', 'red_clover', 'white_clover', 'birdsfoot_trefoil'],
    'lloydminster-willow': ['reclaim_ii', 'grazon_xc'],
    'lloydminster-invasive-weed': ['restore_ii'],
  },
};

// ---------------------------------------------------------------------------
// 3. Brandon MB - Grain Rotation Field (SE-20-10-19-W1)
// ---------------------------------------------------------------------------
const brandonBoundaryRing = ring(
  [-99.9675, 49.84248],
  [-99.95645, 49.84252],
  [-99.9565, 49.8495],
  [-99.96755, 49.84948],
);

const brandonObstacles: Obstacle[] = [
  makeObstacle(
    'brandon-shelterbelt',
    'Shelterbelt setback',
    'setback',
    ring(
      [-99.9675, 49.84252],
      [-99.96718, 49.84252],
      [-99.96718, 49.84946],
      [-99.9675, 49.84946],
    ),
  ),
  makeObstacle(
    'brandon-drainage',
    'Drainage channel setback',
    'other',
    ring(
      [-99.96742, 49.84258],
      [-99.95652, 49.84258],
      [-99.95652, 49.84276],
      [-99.96742, 49.84276],
    ),
  ),
];

const brandonBaseZones: ManagementZone[] = [
  makeZone(
    'brandon-sandy-ridge',
    'Sandy ridge deficiency',
    '#f59e0b',
    ring(
      [-99.96593, 49.8452],
      [-99.96278, 49.8452],
      [-99.96278, 49.84833],
      [-99.96593, 49.84833],
    ),
    'Coarse sandy ridge with low water-holding capacity and localized Cu/Zn shortage; split-rate micronutrient trial zone.',
  ),
  makeZone(
    'brandon-weed-patch',
    'Weed patch - south side',
    '#ef4444',
    ring(
      [-99.96122, 49.8427],
      [-99.95807, 49.8427],
      [-99.95807, 49.8446],
      [-99.96122, 49.8446],
    ),
    'Perennial weed patch along the south side; fall granular herbicide or spot-spray trial area.',
  ),
];

const brandonYieldFeatures = buildYieldFeatures({
  featurePrefix: 'brandon-yp',
  seed: 1019,
  bounds: { lonMin: -99.9675, lonMax: -99.9565, latMin: 49.8425, latMax: 49.8495 },
  cols: 7,
  rows: 6,
  baseYield: 66,
  zonePenalties: {
    'brandon-sandy-ridge': 24,
    'brandon-weed-patch': 18,
  },
  obstacles: brandonObstacles,
  zones: brandonBaseZones,
});

const brandonZones = summarizeZoneYields(brandonBaseZones, brandonYieldFeatures);
const brandonGrossAcres = round1(ringAreaAcres(brandonBoundaryRing));

const brandonSample: SampleDataset = {
  id: 'sample-brandon-mb-grain',
  name: 'Brandon MB - Grain Rotation Field',
  shortName: 'Brandon Grain',
  province: 'MB',
  legalLandDesc: 'SE-20-10-19-W1',
  cropOrPastureType: 'Spring Wheat (grain rotation field)',
  description:
    '152-acre Manitoba grain field near Brandon with a shelterbelt and drainage setback, a localized sandy ridge deficiency zone and a weed patch. Synthetic yield points drop sharply inside the sandy ridge and weed patch for Yield-Gap practice.',
  center: { lat: 49.846, lon: -99.962 },
  grossAreaAcres: brandonGrossAcres,
  netTreatableAcres: netTreatable(brandonGrossAcres, brandonObstacles),
  boundary: polygonGeometry(brandonBoundaryRing),
  obstacles: brandonObstacles,
  zones: brandonZones,
  stagingPoint: { lat: 49.84225, lon: -99.9585, label: 'Yard approach staging - municipal road (south edge)' },
  layers: [
    buildYieldLayer('brandon-yield-2026', 'Harvest yield monitor 2026 (synthetic)', brandonYieldFeatures, 'bu/ac'),
  ],
  recommendedPlanners: [
    'Yield-gap analysis',
    'Variable-rate micronutrient prescription',
    'Fall granular herbicide planner',
    'RPAS job planner',
  ],
  suggestedCatalogIdsByZone: {
    'brandon-sandy-ridge': ['ruffin_tuff_cu5', 'custom_micro'],
    'brandon-weed-patch': ['edge_microactiv', 'fortress_microactiv'],
  },
};

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------
export const SAMPLE_DATASETS: SampleDataset[] = [vermilionSample, lloydminsterSample, brandonSample];

/** Alias kept for callers that refer to the built-in fields as SAMPLE_FIELDS. */
export const SAMPLE_FIELDS: SampleDataset[] = SAMPLE_DATASETS;

export const DEFAULT_SAMPLE_FIELD_ID = vermilionSample.id;

export function getSampleDatasetById(id: string): SampleDataset | undefined {
  return SAMPLE_DATASETS.find((sample) => sample.id === id);
}

/** Convert a built-in sample into a fresh workspace `FieldRecord` (no shared references, no scenarios). */
export function sampleToFieldRecord(
  sample: SampleDataset,
  nowIso: string = new Date().toISOString(),
): FieldRecord {
  const copy = JSON.parse(JSON.stringify(sample)) as SampleDataset;
  return {
    id: copy.id,
    name: copy.name,
    province: copy.province,
    legalLandDesc: copy.legalLandDesc,
    cropOrPastureType: copy.cropOrPastureType,
    boundary: copy.boundary,
    grossAreaAcres: copy.grossAreaAcres,
    netTreatableAcres: copy.netTreatableAcres,
    obstacles: copy.obstacles,
    zones: copy.zones,
    stagingPoint: copy.stagingPoint,
    layers: copy.layers,
    scenarios: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/** Fresh `FieldRecord` copies of all built-in sample fields, ready to push into a workspace. */
export function createSampleFieldRecords(nowIso: string = new Date().toISOString()): FieldRecord[] {
  return SAMPLE_DATASETS.map((sample) => sampleToFieldRecord(sample, nowIso));
}
