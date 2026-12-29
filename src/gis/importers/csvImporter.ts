import Papa from 'papaparse';
import type { Feature, FeatureCollection } from 'geojson';
import { computePropertyStats, downsampleFeatures, extractNumericProperties } from './statsHelper';
import type { LayerStats } from '../../types/layers';

export interface CsvParseResult {
  geojson: FeatureCollection;
  headers: string[];
  latColumn: string;
  lonColumn: string;
  numericProperties: string[];
  defaultProperty?: string;
  stats?: LayerStats;
  warnings: string[];
}

function detectColumn(headers: string[], candidates: string[]): string | undefined {
  const lower = headers.map((h) => ({ raw: h, key: h.trim().toLowerCase() }));
  for (const cand of candidates) {
    const exact = lower.find((h) => h.key === cand);
    if (exact) return exact.raw;
  }
  for (const cand of candidates) {
    const partial = lower.find((h) => h.key.includes(cand));
    if (partial) return partial.raw;
  }
  return undefined;
}

export function parseCsvPoints(
  csvText: string,
  options?: { latColumn?: string; lonColumn?: string; maxPoints?: number },
): CsvParseResult {
  const warnings: string[] = [];
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  const headers = parsed.meta.fields ?? [];
  if (headers.length < 2) {
    throw new Error('CSV file must have a header row with latitude and longitude columns.');
  }

  const latColumn =
    options?.latColumn ?? detectColumn(headers, ['lat', 'latitude', 'y_coord', 'y']);
  const lonColumn =
    options?.lonColumn ?? detectColumn(headers, ['lon', 'lng', 'long', 'longitude', 'x_coord', 'x']);

  if (!latColumn || !lonColumn) {
    throw new Error(
      `Could not auto-detect latitude/longitude columns from headers: ${headers.join(', ')}`,
    );
  }

  let skipped = 0;
  const allFeatures: Feature[] = [];

  for (const row of parsed.data) {
    const lat = Number(row[latColumn]);
    const lon = Number(row[lonColumn]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      skipped += 1;
      continue;
    }

    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (k === latColumn || k === lonColumn) continue;
      const num = typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
      props[k] = Number.isFinite(num) ? num : v;
    }

    allFeatures.push({
      type: 'Feature',
      properties: props,
      geometry: { type: 'Point', coordinates: [lon, lat] },
    });
  }

  if (allFeatures.length === 0) {
    throw new Error('No valid coordinate rows found in CSV file.');
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} CSV row(s) with invalid lat/lon coordinates.`);
  }

  const maxPts = options?.maxPoints ?? 15000;
  const features = downsampleFeatures(allFeatures, maxPts);
  if (allFeatures.length > maxPts) {
    warnings.push(
      `Downsampled ${allFeatures.length.toLocaleString()} points to ${maxPts.toLocaleString()} for smooth map rendering.`,
    );
  }

  const geojson: FeatureCollection = { type: 'FeatureCollection', features };
  const numericProperties = extractNumericProperties(geojson);
  const defaultProperty =
    numericProperties.find((p) => /yield|ndvi|cu|copper|boron|ppm|rate/i.test(p)) ??
    numericProperties[0];

  return {
    geojson,
    headers,
    latColumn,
    lonColumn,
    numericProperties,
    defaultProperty,
    stats: computePropertyStats(geojson, defaultProperty),
    warnings,
  };
}
