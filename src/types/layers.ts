import type { FeatureCollection } from 'geojson';

export type LayerFormat =
  | 'isoxml'
  | 'shapefile'
  | 'geojson'
  | 'kml'
  | 'csv'
  | 'image_overlay';

export type LayerRole =
  | 'yield'
  | 'ndvi'
  | 'soil'
  | 'boundary'
  | 'prescription'
  | 'reference';

export type ColorScaleId = 'ryg' | 'blue_orange' | 'viridis';

export interface ImageOverlayPlacement {
  dataUrl: string;
  centerLat: number;
  centerLon: number;
  widthM: number;
  heightM: number;
  rotationDeg: number;
  opacity: number;
}

export interface LayerStats {
  min: number;
  max: number;
  mean: number;
  count: number;
}

export interface ImportedLayer {
  id: string;
  name: string;
  format: LayerFormat;
  role: LayerRole;
  visible: boolean;
  opacity: number;
  colorScale?: ColorScaleId;
  valueProperty?: string;
  valueUnit?: string;
  geojson?: FeatureCollection;
  imageOverlay?: ImageOverlayPlacement;
  stats?: LayerStats;
  importedAt: string;
}

export type YieldGapConfidence = 'high' | 'low' | 'none';

export interface YieldGapResult {
  inZoneMean: number | null;
  inZoneCount: number;
  referenceMean: number | null;
  referenceCount: number;
  yieldGap: number | null;
  rawDelta: number | null;
  confidence: YieldGapConfidence;
  message?: string;
}
