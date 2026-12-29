import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { computePropertyStats, extractNumericProperties } from './statsHelper';
import type { LayerStats } from '../../types/layers';

export interface ParsedVectorResult {
  geojson: FeatureCollection;
  numericProperties: string[];
  defaultProperty?: string;
  stats?: LayerStats;
  warnings: string[];
}

function isValidPosition(pos: unknown): boolean {
  return (
    Array.isArray(pos) &&
    pos.length >= 2 &&
    typeof pos[0] === 'number' &&
    typeof pos[1] === 'number' &&
    Number.isFinite(pos[0]) &&
    Number.isFinite(pos[1])
  );
}

function hasValidCoords(geom: Geometry | null | undefined): boolean {
  if (!geom) return false;
  switch (geom.type) {
    case 'Point':
      return isValidPosition(geom.coordinates);
    case 'MultiPoint':
    case 'LineString':
      return geom.coordinates.length > 0 && isValidPosition(geom.coordinates[0]);
    case 'Polygon':
    case 'MultiLineString':
      return (
        geom.coordinates.length > 0 &&
        (geom.coordinates[0]?.length ?? 0) > 0 &&
        isValidPosition(geom.coordinates[0]?.[0])
      );
    case 'MultiPolygon':
      return (
        geom.coordinates.length > 0 &&
        (geom.coordinates[0]?.length ?? 0) > 0 &&
        (geom.coordinates[0]?.[0]?.length ?? 0) > 0 &&
        isValidPosition(geom.coordinates[0]?.[0]?.[0])
      );
    case 'GeometryCollection':
      return geom.geometries.some((g) => hasValidCoords(g));
    default:
      return false;
  }
}

export function normalizeGeoJsonInput(raw: unknown): ParsedVectorResult {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') {
    throw new Error('GeoJSON content is empty or not an object.');
  }

  const obj = raw as {
    type?: string;
    features?: unknown[];
    geometry?: Geometry;
    properties?: Record<string, unknown> | null;
  };

  let rawFeatures: Feature[] = [];
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    rawFeatures = obj.features as Feature[];
  } else if (obj.type === 'Feature' && obj.geometry) {
    rawFeatures = [obj as unknown as Feature];
  } else if (obj.type && ['Point', 'LineString', 'Polygon', 'MultiPolygon', 'MultiPoint'].includes(obj.type)) {
    rawFeatures = [{ type: 'Feature', properties: {}, geometry: obj as unknown as Geometry }];
  } else {
    throw new Error('Unsupported GeoJSON type. Expected FeatureCollection, Feature, or Geometry.');
  }

  const flattened: Feature[] = [];
  let dropped = 0;

  for (const f of rawFeatures) {
    if (!f || !f.geometry) {
      dropped += 1;
      continue;
    }
    if (f.geometry.type === 'GeometryCollection') {
      for (const g of f.geometry.geometries) {
        if (hasValidCoords(g)) {
          flattened.push({ type: 'Feature', properties: f.properties ?? {}, geometry: g });
        } else {
          dropped += 1;
        }
      }
    } else if (hasValidCoords(f.geometry)) {
      flattened.push({
        type: 'Feature',
        properties: f.properties ?? {},
        geometry: f.geometry,
      });
    } else {
      dropped += 1;
    }
  }

  if (dropped > 0) {
    warnings.push(`Skipped ${dropped} feature(s) with missing or invalid coordinates.`);
  }
  if (flattened.length === 0) {
    throw new Error('No valid spatial features found in GeoJSON file.');
  }

  const geojson: FeatureCollection = { type: 'FeatureCollection', features: flattened };
  const numericProperties = extractNumericProperties(geojson);
  const defaultProperty = numericProperties[0];
  return {
    geojson,
    numericProperties,
    defaultProperty,
    stats: computePropertyStats(geojson, defaultProperty),
    warnings,
  };
}

export function parseGeoJsonText(text: string): ParsedVectorResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('File is not valid JSON/GeoJSON.');
  }
  return normalizeGeoJsonInput(parsed);
}
