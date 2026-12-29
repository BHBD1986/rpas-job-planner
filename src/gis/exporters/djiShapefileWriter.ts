import type { Position } from 'geojson';
import type { GeoPolygon } from '../../types/workspace';

/**
 * Pure TypeScript ESRI Polygon Shapefile (.shp / .shx / .dbf / .prj) writer in WGS84.
 * Zero Node polyfills, zero Buffer globals — works cleanly in Vite & modern browsers.
 */

export const WGS84_PRJ =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

export interface DbfFieldDef {
  name: string; // max 10 ASCII chars
  type: 'C' | 'N';
  length: number;
  decimals: number;
}

export interface ShapefileFeatureRecord {
  geometry: GeoPolygon;
  attributes: Record<string, string | number | null | undefined>;
}

export interface ShapefileArtifacts {
  shp: Uint8Array;
  shx: Uint8Array;
  dbf: Uint8Array;
  prj: string;
}

export const DJI_DBF_SCHEMA: DbfFieldDef[] = [
  { name: 'ZONE_NAME', type: 'C', length: 32, decimals: 0 },
  { name: 'AREA_AC', type: 'N', length: 10, decimals: 2 },
  { name: 'AREA_HA', type: 'N', length: 10, decimals: 2 },
  { name: 'RATE_KGHA', type: 'N', length: 10, decimals: 2 },
  { name: 'RATE_LBAC', type: 'N', length: 10, decimals: 2 },
  { name: 'WATER_LHA', type: 'N', length: 10, decimals: 2 },
  { name: 'WATER_GPA', type: 'N', length: 10, decimals: 2 },
  { name: 'PRODUCT', type: 'C', length: 32, decimals: 0 },
  { name: 'PLANNER', type: 'C', length: 16, decimals: 0 },
];

const textEncoder = new TextEncoder();

function signedRingArea(ring: readonly Position[]): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const p1 = ring[i]!;
    const p2 = ring[i + 1]!;
    area += p1[0]! * p2[1]! - p2[0]! * p1[1]!;
  }
  return area / 2;
}

function closeRing(ring: readonly Position[]): Position[] {
  if (ring.length < 3) return [];
  const copy = ring.map((p): Position => [p[0]!, p[1]!]);
  const first = copy[0]!;
  const last = copy[copy.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    copy.push([first[0]!, first[1]!]);
  }
  return copy;
}

/**
 * ESRI Shapefile requires OUTER rings clockwise (negative signed area in lon/lat)
 * and HOLE rings counter-clockwise (positive signed area).
 */
function normalizePolygonRings(geom: GeoPolygon): Position[][] {
  const polygons =
    geom.geometry.type === 'Polygon'
      ? [geom.geometry.coordinates]
      : geom.geometry.coordinates;

  const allParts: Position[][] = [];
  for (const rings of polygons) {
    rings.forEach((rawRing, idx) => {
      const ring = closeRing(rawRing);
      if (ring.length < 4) return;
      const area = signedRingArea(ring);
      if (idx === 0 && area > 0) {
        ring.reverse();
      } else if (idx > 0 && area < 0) {
        ring.reverse();
      }
      allParts.push(ring);
    });
  }
  return allParts;
}

function computeBbox(parts: readonly Position[][]): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of parts) {
    for (const pt of ring) {
      const x = pt[0]!;
      const y = pt[1]!;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) return [0, 0, 0, 0];
  return [minX, minY, maxX, maxY];
}

function writeShpHeader(
  view: DataView,
  fileLengthWords: number,
  bbox: [number, number, number, number],
): void {
  view.setInt32(0, 9994, false); // Big-endian file code
  // Bytes 4–23 unused zeros
  view.setInt32(24, fileLengthWords, false); // Big-endian length in 16-bit words
  view.setInt32(28, 1000, true); // Little-endian version
  view.setInt32(32, 5, true); // Little-endian shape type 5 = Polygon
  view.setFloat64(36, bbox[0], true); // Xmin
  view.setFloat64(44, bbox[1], true); // Ymin
  view.setFloat64(52, bbox[2], true); // Xmax
  view.setFloat64(60, bbox[3], true); // Ymax
  // Bytes 68–99 Z/M bounds = 0
}

function toAsciiFixed(value: string, width: number, alignRight: boolean): Uint8Array {
  const clean = value.replace(/[^\x20-\x7E]/g, ' ');
  const sliced = clean.slice(0, width);
  const padded = alignRight ? sliced.padStart(width, ' ') : sliced.padEnd(width, ' ');
  return textEncoder.encode(padded);
}

function writeDbf(records: readonly ShapefileFeatureRecord[], fields: readonly DbfFieldDef[]): Uint8Array {
  const recordLength = 1 + fields.reduce((sum, f) => sum + f.length, 0);
  const headerLength = 32 + fields.length * 32 + 1;
  const totalBytes = headerLength + records.length * recordLength + 1; // +1 EOF byte 0x1A
  const buf = new ArrayBuffer(totalBytes);
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);

  const now = new Date();
  bytes[0] = 0x03; // dBASE III+ without memo
  bytes[1] = now.getUTCFullYear() - 1900;
  bytes[2] = now.getUTCMonth() + 1;
  bytes[3] = now.getUTCDate();
  view.setUint32(4, records.length, true);
  view.setUint16(8, headerLength, true);
  view.setUint16(10, recordLength, true);

  let fieldOffset = 32;
  for (const field of fields) {
    const nameBytes = textEncoder.encode(field.name.toUpperCase().slice(0, 10));
    bytes.set(nameBytes, fieldOffset);
    bytes[fieldOffset + 11] = field.type.charCodeAt(0);
    bytes[fieldOffset + 16] = field.length;
    bytes[fieldOffset + 17] = field.decimals;
    fieldOffset += 32;
  }
  bytes[headerLength - 1] = 0x0d; // Header terminator

  let recOffset = headerLength;
  for (const rec of records) {
    bytes[recOffset] = 0x20; // Active record flag (space)
    let colOffset = recOffset + 1;
    for (const field of fields) {
      const raw = rec.attributes[field.name];
      if (field.type === 'N') {
        const num = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
        const formatted = num.toFixed(field.decimals);
        bytes.set(toAsciiFixed(formatted, field.length, true), colOffset);
      } else {
        const str = raw === null || raw === undefined ? '' : String(raw);
        bytes.set(toAsciiFixed(str, field.length, false), colOffset);
      }
      colOffset += field.length;
    }
    recOffset += recordLength;
  }

  bytes[totalBytes - 1] = 0x1a; // dBASE EOF marker
  return bytes;
}

/**
 * Generates WGS84 ESRI Polygon Shapefile binary artifacts (.shp, .shx, .dbf, .prj).
 */
export function writePolygonShapefile(
  records: readonly ShapefileFeatureRecord[],
  fields: readonly DbfFieldDef[] = DJI_DBF_SCHEMA,
): ShapefileArtifacts {
  const prepared = records.map((rec) => {
    const parts = normalizePolygonRings(rec.geometry);
    const bbox = computeBbox(parts);
    const numParts = parts.length;
    const numPoints = parts.reduce((s, r) => s + r.length, 0);
    // Content bytes = 4 (shapeType) + 32 (bbox) + 4 (numParts) + 4 (numPoints) + 4*numParts + 16*numPoints
    const contentBytes = 44 + 4 * numParts + 16 * numPoints;
    return { rec, parts, bbox, numParts, numPoints, contentBytes };
  });

  const globalBbox = computeBbox(prepared.flatMap((p) => p.parts));
  const totalShpBytes = 100 + prepared.reduce((s, p) => s + 8 + p.contentBytes, 0);
  const totalShxBytes = 100 + prepared.length * 8;

  const shpBuf = new ArrayBuffer(totalShpBytes);
  const shpView = new DataView(shpBuf);
  writeShpHeader(shpView, totalShpBytes / 2, globalBbox);

  const shxBuf = new ArrayBuffer(totalShxBytes);
  const shxView = new DataView(shxBuf);
  writeShpHeader(shxView, totalShxBytes / 2, globalBbox);

  let shpOffset = 100;
  let shxOffset = 100;

  prepared.forEach((item, index) => {
    const recordNumber = index + 1;
    const contentWords = item.contentBytes / 2;

    // SHX entry
    shxView.setInt32(shxOffset, shpOffset / 2, false);
    shxView.setInt32(shxOffset + 4, contentWords, false);
    shxOffset += 8;

    // SHP record header (big-endian)
    shpView.setInt32(shpOffset, recordNumber, false);
    shpView.setInt32(shpOffset + 4, contentWords, false);
    shpOffset += 8;

    // SHP Polygon record content (little-endian)
    shpView.setInt32(shpOffset, 5, true); // Polygon
    shpView.setFloat64(shpOffset + 4, item.bbox[0], true);
    shpView.setFloat64(shpOffset + 12, item.bbox[1], true);
    shpView.setFloat64(shpOffset + 20, item.bbox[2], true);
    shpView.setFloat64(shpOffset + 28, item.bbox[3], true);
    shpView.setInt32(shpOffset + 36, item.numParts, true);
    shpView.setInt32(shpOffset + 40, item.numPoints, true);

    let partIdxOffset = shpOffset + 44;
    let runningPtIndex = 0;
    for (const ring of item.parts) {
      shpView.setInt32(partIdxOffset, runningPtIndex, true);
      partIdxOffset += 4;
      runningPtIndex += ring.length;
    }

    let ptOffset = partIdxOffset;
    for (const ring of item.parts) {
      for (const pt of ring) {
        shpView.setFloat64(ptOffset, pt[0]!, true); // X = lon
        shpView.setFloat64(ptOffset + 8, pt[1]!, true); // Y = lat
        ptOffset += 16;
      }
    }

    shpOffset += item.contentBytes;
  });

  return {
    shp: new Uint8Array(shpBuf),
    shx: new Uint8Array(shxBuf),
    dbf: writeDbf(records, fields),
    prj: WGS84_PRJ,
  };
}
