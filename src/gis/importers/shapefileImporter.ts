import JSZip from 'jszip';
import shp from 'shpjs';
import type { Feature, FeatureCollection } from 'geojson';
import { normalizeGeoJsonInput, type ParsedVectorResult } from './geojsonImporter';

/**
 * Import a zipped ESRI Shapefile (.zip containing .shp/.dbf/.shx and ideally .prj).
 */
export async function importShapefileZip(buffer: ArrayBuffer): Promise<ParsedVectorResult> {
  const warnings: string[] = [];

  try {
    const zip = await JSZip.loadAsync(buffer);
    const names = Object.keys(zip.files).map((n) => n.toLowerCase());
    if (!names.some((n) => n.endsWith('.shp'))) {
      throw new Error('ZIP archive does not contain a .shp Shapefile.');
    }
    if (!names.some((n) => n.endsWith('.prj'))) {
      warnings.push(
        'No .prj projection file found in ZIP — coordinates assumed to be WGS84 (EPSG:4326).',
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('.shp')) throw err;
    throw new Error('Could not read Shapefile ZIP archive.');
  }

  const parsed = await shp(buffer);
  let combined: FeatureCollection;
  if (Array.isArray(parsed)) {
    const allFeatures: Feature[] = parsed.flatMap((fc) => fc.features);
    combined = { type: 'FeatureCollection', features: allFeatures };
    if (parsed.length > 1) {
      warnings.push(`Merged ${parsed.length} shapefile layers inside the ZIP archive.`);
    }
  } else {
    combined = parsed;
  }

  const normalized = normalizeGeoJsonInput(combined);
  return {
    ...normalized,
    warnings: [...warnings, ...normalized.warnings],
  };
}
