import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import type { Feature, FeatureCollection, Position } from 'geojson';
import { normalizeGeoJsonInput, type ParsedVectorResult } from './geojsonImporter';

function parseCoordString(raw: string): Position[] {
  const out: Position[] = [];
  const tokens = raw.trim().split(/\s+/);
  for (const token of tokens) {
    if (!token) continue;
    const parts = token.split(',');
    const lon = Number(parts[0]);
    const lat = Number(parts[1]);
    if (Number.isFinite(lon) && Number.isFinite(lat)) {
      out.push([lon, lat]);
    }
  }
  return out;
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function closeRing(ring: Position[]): Position[] {
  if (ring.length < 3) return ring;
  const first = ring[0]!;
  const last = ring[ring.length - 1]!;
  if (first[0] === last[0] && first[1] === last[1]) return ring;
  return [...ring, [first[0]!, first[1]!]];
}

function collectPlacemarks(node: unknown, out: Record<string, unknown>[]): void {
  if (!node || typeof node !== 'object') return;
  const rec = node as Record<string, unknown>;
  for (const pm of asArray(rec['Placemark'] as Record<string, unknown> | Record<string, unknown>[])) {
    if (pm && typeof pm === 'object') out.push(pm);
  }
  for (const folder of asArray(rec['Folder'] as unknown | unknown[])) {
    collectPlacemarks(folder, out);
  }
  for (const doc of asArray(rec['Document'] as unknown | unknown[])) {
    collectPlacemarks(doc, out);
  }
}

export function parseKmlText(kmlText: string): ParsedVectorResult {
  const parser = new XMLParser({
    ignoreAttributes: false,
    trimValues: true,
  });
  const doc = parser.parse(kmlText) as Record<string, unknown>;
  const kmlRoot = (doc['kml'] ?? doc) as Record<string, unknown>;
  const placemarks: Record<string, unknown>[] = [];
  collectPlacemarks(kmlRoot, placemarks);

  const features: Feature[] = [];
  for (const pm of placemarks) {
    const name = typeof pm['name'] === 'string' ? pm['name'] : undefined;
    const props: Record<string, unknown> = name ? { name } : {};

    const polygon = pm['Polygon'] as Record<string, unknown> | undefined;
    if (polygon) {
      const outerBoundary = polygon['outerBoundaryIs'] as Record<string, unknown> | undefined;
      const linearRing = outerBoundary?.['LinearRing'] as Record<string, unknown> | undefined;
      const coordsRaw = typeof linearRing?.['coordinates'] === 'string' ? linearRing['coordinates'] : '';
      const ring = closeRing(parseCoordString(coordsRaw));
      if (ring.length >= 4) {
        features.push({
          type: 'Feature',
          properties: props,
          geometry: { type: 'Polygon', coordinates: [ring] },
        });
      }
    }

    const point = pm['Point'] as Record<string, unknown> | undefined;
    if (point) {
      const coordsRaw = typeof point['coordinates'] === 'string' ? point['coordinates'] : '';
      const coords = parseCoordString(coordsRaw);
      if (coords[0]) {
        features.push({
          type: 'Feature',
          properties: props,
          geometry: { type: 'Point', coordinates: coords[0] },
        });
      }
    }

    const line = pm['LineString'] as Record<string, unknown> | undefined;
    if (line) {
      const coordsRaw = typeof line['coordinates'] === 'string' ? line['coordinates'] : '';
      const coords = parseCoordString(coordsRaw);
      if (coords.length >= 2) {
        features.push({
          type: 'Feature',
          properties: props,
          geometry: { type: 'LineString', coordinates: coords },
        });
      }
    }
  }

  if (features.length === 0) {
    throw new Error('No Point, LineString, or Polygon placemarks found in KML file.');
  }
  const fc: FeatureCollection = { type: 'FeatureCollection', features };
  return normalizeGeoJsonInput(fc);
}

export async function importKmzZip(buffer: ArrayBuffer): Promise<ParsedVectorResult> {
  const zip = await JSZip.loadAsync(buffer);
  const kmlEntry = Object.values(zip.files).find(
    (f) => !f.dir && f.name.toLowerCase().endsWith('.kml'),
  );
  if (!kmlEntry) {
    throw new Error('KMZ archive does not contain a .kml file.');
  }
  const text = await kmlEntry.async('text');
  return parseKmlText(text);
}
