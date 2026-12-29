import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { CatalogOverrides } from './catalog';
import type { EquipmentProfile } from './equipment';
import type { ImportedLayer } from './layers';
import type { ScenarioRecord } from './planners';

export type UnitSystem = 'imperial' | 'metric';

export type ProvinceCode = 'AB' | 'SK' | 'MB';

export type AppTab = 'dashboard' | 'equipment' | 'map' | 'planners' | 'export';

export type GeoPolygon = Feature<Polygon | MultiPolygon>;

export type ObstacleKind =
  | 'slough'
  | 'bush'
  | 'powerline'
  | 'yard'
  | 'setback'
  | 'other';

export interface Obstacle {
  id: string;
  name: string;
  kind: ObstacleKind;
  geometry: GeoPolygon;
  areaAcres: number;
}

export interface ManagementZone {
  id: string;
  name: string;
  color: string;
  geometry: GeoPolygon;
  netAreaAcres: number;
  soilNotes?: string;
  observedYieldInZone?: number | null;
  referenceYield?: number | null;
}

export interface StagingPoint {
  lat: number;
  lon: number;
  label: string;
}

export interface FieldRecord {
  id: string;
  name: string;
  province: ProvinceCode;
  legalLandDesc?: string;
  cropOrPastureType: string;
  boundary: GeoPolygon | null;
  grossAreaAcres: number;
  netTreatableAcres: number;
  obstacles: Obstacle[];
  zones: ManagementZone[];
  stagingPoint: StagingPoint | null;
  layers: ImportedLayer[];
  scenarios: ScenarioRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface FarmWorkspace {
  schemaVersion: 1;
  id: string;
  farmName: string;
  studentName: string;
  studentId: string;
  termLabel: string;
  units: UnitSystem;
  equipment: EquipmentProfile;
  catalogOverrides: CatalogOverrides;
  fields: FieldRecord[];
  activeFieldId: string | null;
  activeScenarioId: string | null;
  updatedAt: string;
}
