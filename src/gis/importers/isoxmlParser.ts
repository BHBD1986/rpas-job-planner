import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import type { Feature, FeatureCollection, Position } from 'geojson';
import { SQM_PER_ACRE } from '../../engine/units';
import { createId } from '../../store/defaults';
import type { ImportedLayer } from '../../types/layers';
import type { GeoPolygon } from '../../types/workspace';
import { computePropertyStats, downsampleFeatures } from './statsHelper';

export interface IsoxmlImportResult {
  layers: ImportedLayer[];
  boundaryCandidates: Array<{ name: string; geometry: GeoPolygon; areaAcres: number }>;
  obstacleCandidates: Array<{ name: string; geometry: GeoPolygon }>;
  warnings: string[];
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

function extractLineCoords(lsg: Record<string, unknown>): Position[] {
  const out: Position[] = [];
  for (const pnt of asArray(lsg['PNT'] as Record<string, unknown> | Record<string, unknown>[])) {
    const lon = Number(pnt['@_C']);
    const lat = Number(pnt['@_D']);
    if (Number.isFinite(lon) && Number.isFinite(lat)) {
      out.push([lon, lat]);
    }
  }
  return out;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false,
});

function parseTaskdataXml(
  xmlText: string,
  zipFiles?: Map<string, JSZip.JSZipObject>,
): {
  boundaryCandidates: IsoxmlImportResult['boundaryCandidates'];
  obstacleCandidates: IsoxmlImportResult['obstacleCandidates'];
  zoneFeatures: Feature[];
  gridDefs: Array<{
    name: string;
    originLat: number;
    originLon: number;
    cellLatDeg: number;
    cellLonDeg: number;
    cols: number;
    rows: number;
    filename: string;
    gridType: number;
  }>;
  tlgRefs: string[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const doc = xmlParser.parse(xmlText) as Record<string, unknown>;
  const root = (doc['ISO11783_TaskData'] ?? doc['TaskData'] ?? doc) as Record<string, unknown>;

  const boundaryCandidates: IsoxmlImportResult['boundaryCandidates'] = [];
  const obstacleCandidates: IsoxmlImportResult['obstacleCandidates'] = [];
  const zoneFeatures: Feature[] = [];

  // Partfields (PFD) -> Polygons (PLN)
  for (const pfd of asArray(root['PFD'] as Record<string, unknown> | Record<string, unknown>[])) {
    const pfdName = String(pfd['@_C'] ?? pfd['@_A'] ?? 'ISOXML Field');
    const areaSqm = Number(pfd['@_D']);
    const pfdAcres = Number.isFinite(areaSqm) && areaSqm > 0 ? Math.round((areaSqm / SQM_PER_ACRE) * 100) / 100 : 0;

    for (const pln of asArray(pfd['PLN'] as Record<string, unknown> | Record<string, unknown>[])) {
      const plnType = Number(pln['@_A'] ?? 1);
      const lsgs = asArray(pln['LSG'] as Record<string, unknown> | Record<string, unknown>[]);
      const outerLsg = lsgs.find((l) => String(l['@_A'] ?? '1') === '1') ?? lsgs[0];
      if (!outerLsg) continue;

      const outerRing = closeRing(extractLineCoords(outerLsg));
      if (outerRing.length < 4) continue;

      const rings: Position[][] = [outerRing];
      const interiorLsgs = lsgs.filter((l) => String(l['@_A']) === '2');
      for (const intl of interiorLsgs) {
        const hole = closeRing(extractLineCoords(intl));
        if (hole.length >= 4) {
          rings.push(hole);
          if (plnType === 1) {
            obstacleCandidates.push({
              name: `${pfdName} obstacle`,
              geometry: { type: 'Feature', properties: { name: `${pfdName} obstacle` }, geometry: { type: 'Polygon', coordinates: [hole] } },
            });
          }
        }
      }

      const poly: GeoPolygon = {
        type: 'Feature',
        properties: { name: pfdName, plnType },
        geometry: { type: 'Polygon', coordinates: rings },
      };

      if (plnType === 1) {
        boundaryCandidates.push({ name: pfdName, geometry: poly, areaAcres: pfdAcres });
      } else if (plnType === 2) {
        obstacleCandidates.push({ name: `${pfdName} obstacle`, geometry: poly });
      } else {
        zoneFeatures.push(poly);
      }
    }
  }

  // Extract Grid (GRD) and TimeLog (TLG) references from Tasks (TSK)
  const gridDefs: ReturnType<typeof parseTaskdataXml>['gridDefs'] = [];
  const tlgRefs: string[] = [];

  for (const tsk of asArray(root['TSK'] as Record<string, unknown> | Record<string, unknown>[])) {
    const taskName = String(tsk['@_B'] ?? tsk['@_A'] ?? 'ISOXML Task');
    for (const grd of asArray(tsk['GRD'] as Record<string, unknown> | Record<string, unknown>[])) {
      const originLat = Number(grd['@_A']);
      const originLon = Number(grd['@_B']);
      const cellLatDeg = Number(grd['@_C']);
      const cellLonDeg = Number(grd['@_D']);
      const cols = Number(grd['@_E']);
      const rows = Number(grd['@_F']);
      const filename = String(grd['@_G'] ?? '');
      const gridType = Number(grd['@_I'] ?? 1);
      if (
        Number.isFinite(originLat) &&
        Number.isFinite(originLon) &&
        Number.isFinite(cellLatDeg) &&
        Number.isFinite(cellLonDeg) &&
        cols > 0 &&
        rows > 0 &&
        filename
      ) {
        gridDefs.push({
          name: `${taskName} Grid`,
          originLat,
          originLon,
          cellLatDeg,
          cellLonDeg,
          cols,
          rows,
          filename,
          gridType,
        });
      }
    }
    for (const tlg of asArray(tsk['TLG'] as Record<string, unknown> | Record<string, unknown>[])) {
      const name = String(tlg['@_A'] ?? '');
      if (name) tlgRefs.push(name);
    }
  }

  if (!zipFiles && (gridDefs.length > 0 || tlgRefs.length > 0)) {
    warnings.push(
      'Standalone TASKDATA.XML imported. Upload the full ISOXML .zip archive to also decode GRD/TLG binary yield & prescription layers.',
    );
  }

  return { boundaryCandidates, obstacleCandidates, zoneFeatures, gridDefs, tlgRefs, warnings };
}

function decodeGrdBinary(
  buffer: ArrayBuffer,
  def: ReturnType<typeof parseTaskdataXml>['gridDefs'][number],
): FeatureCollection {
  const view = new DataView(buffer);
  const features: Feature[] = [];
  const totalCells = def.cols * def.rows;
  const maxBytes = view.byteLength;
  const stride = Math.max(1, Math.floor(Math.sqrt(totalCells / 10000)));

  for (let r = 0; r < def.rows; r += stride) {
    for (let c = 0; c < def.cols; c += stride) {
      const idx = r * def.cols + c;
      const offset = idx * 4;
      if (offset + 4 > maxBytes) break;
      const value = view.getInt32(offset, true);
      const lat = def.originLat + (r + 0.5) * def.cellLatDeg;
      const lon = def.originLon + (c + 0.5) * def.cellLonDeg;
      features.push({
        type: 'Feature',
        properties: { value },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      });
    }
  }

  return { type: 'FeatureCollection', features };
}

function decodeTlgBinary(xmlDescText: string, binBuffer: ArrayBuffer): FeatureCollection {
  const doc = xmlParser.parse(xmlDescText) as Record<string, unknown>;
  const root = (doc['TIM'] ?? doc) as Record<string, unknown>;
  const ptn = (root['PTN'] ?? {}) as Record<string, unknown>;
  const hasDate = ptn['@_D'] !== undefined;
  const hasPosNorth = ptn['@_A'] !== undefined;
  const hasPosEast = ptn['@_B'] !== undefined;
  const hasPosUp = ptn['@_C'] !== undefined;
  const hasPosStatus = ptn['@_E'] !== undefined;
  const hasPdop = ptn['@_F'] !== undefined;
  const hasHdop = ptn['@_G'] !== undefined;
  const hasSat = ptn['@_H'] !== undefined;
  const hasGpsUtcTime = ptn['@_I'] !== undefined;
  const hasGpsUtcDate = ptn['@_J'] !== undefined;

  // Determine binary record byte offsets matching ISO 11783-10 TIM binary format.
  let offset = 0;
  const offStartTime = hasDate ? 0 : -1;
  if (hasDate) offset += 6; // 4-byte ms + 2-byte days
  const offNorth = hasPosNorth ? offset : -1;
  if (hasPosNorth) offset += 4;
  const offEast = hasPosEast ? offset : -1;
  if (hasPosEast) offset += 4;
  if (hasPosUp) offset += 4;
  if (hasPosStatus) offset += 1;
  if (hasPdop) offset += 2;
  if (hasHdop) offset += 2;
  if (hasSat) offset += 1;
  if (hasGpsUtcTime) offset += 4;
  if (hasGpsUtcDate) offset += 2;
  void offStartTime;

  const dlvs = asArray(root['DLV'] as Record<string, unknown> | Record<string, unknown>[]).map(
    (dlv, i) => {
      const ddi = String(dlv['@_A'] ?? '').toUpperCase();
      return {
        ddi,
        label:
          ddi === '004C' || ddi === '0050' || ddi === '0056'
            ? `yield_${ddi}`
            : ddi === '0063'
              ? 'moisture'
              : `dlv_${ddi || i}`,
      };
    },
  );

  const view = new DataView(binBuffer);
  const features: Feature[] = [];
  let pos = 0;

  // Simple fixed-header + DLV count byte walk (handles standard ISOXML TLG recordings safely).
  while (pos + offset + 1 <= view.byteLength && features.length < 50000) {
    const recStart = pos;
    const lat = offNorth >= 0 ? view.getInt32(recStart + offNorth, true) * 1e-7 : NaN;
    const lon = offEast >= 0 ? view.getInt32(recStart + offEast, true) * 1e-7 : NaN;
    const dlvCount = view.getUint8(recStart + offset);
    const nextPos = recStart + offset + 1 + dlvCount * 5;
    if (nextPos > view.byteLength) break;

    const props: Record<string, unknown> = {};
    for (let k = 0; k < dlvCount; k++) {
      const dOff = recStart + offset + 1 + k * 5;
      const dlvIdx = view.getUint8(dOff);
      const val = view.getInt32(dOff + 1, true);
      const meta = dlvs[dlvIdx];
      props[meta ? meta.label : `dlv_${dlvIdx}`] = val;
    }

    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0)) {
      features.push({
        type: 'Feature',
        properties: props,
        geometry: { type: 'Point', coordinates: [lon, lat] },
      });
    }
    pos = nextPos;
  }

  return { type: 'FeatureCollection', features: downsampleFeatures(features, 15000) };
}

/**
 * Parse standalone TASKDATA.XML text (boundaries, obstacles, task zones).
 */
export function parseIsoxmlText(xmlText: string): IsoxmlImportResult {
  const parsed = parseTaskdataXml(xmlText);
  const layers: ImportedLayer[] = [];
  const now = new Date().toISOString();

  if (parsed.boundaryCandidates.length > 0) {
    layers.push({
      id: createId('lyr'),
      name: `ISOXML Boundaries (${parsed.boundaryCandidates.length})`,
      format: 'isoxml',
      role: 'boundary',
      visible: true,
      opacity: 0.85,
      geojson: {
        type: 'FeatureCollection',
        features: parsed.boundaryCandidates.map((b) => b.geometry),
      },
      importedAt: now,
    });
  }
  if (parsed.zoneFeatures.length > 0) {
    layers.push({
      id: createId('lyr'),
      name: `ISOXML Zones (${parsed.zoneFeatures.length})`,
      format: 'isoxml',
      role: 'prescription',
      visible: true,
      opacity: 0.75,
      geojson: { type: 'FeatureCollection', features: parsed.zoneFeatures },
      importedAt: now,
    });
  }

  return {
    layers,
    boundaryCandidates: parsed.boundaryCandidates,
    obstacleCandidates: parsed.obstacleCandidates,
    warnings: parsed.warnings,
  };
}

/**
 * Parse an ISOXML .zip archive containing TASKDATA.XML plus optional GRD/TLG binary files.
 */
export async function importIsoxmlZip(buffer: ArrayBuffer): Promise<IsoxmlImportResult> {
  const zip = await JSZip.loadAsync(buffer);
  const filesByBase = new Map<string, JSZip.JSZipObject>();
  for (const [fullPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const base = fullPath.split('/').pop()?.toUpperCase();
    if (base) filesByBase.set(base, entry);
  }

  const taskdataEntry = filesByBase.get('TASKDATA.XML');
  if (!taskdataEntry) {
    throw new Error('ISOXML ZIP does not contain TASKDATA.XML.');
  }

  const xmlText = await taskdataEntry.async('text');
  const parsed = parseTaskdataXml(xmlText, filesByBase);
  const layers: ImportedLayer[] = [];
  const warnings = [...parsed.warnings];
  const now = new Date().toISOString();

  if (parsed.boundaryCandidates.length > 0) {
    layers.push({
      id: createId('lyr'),
      name: `ISOXML Boundaries (${parsed.boundaryCandidates.length})`,
      format: 'isoxml',
      role: 'boundary',
      visible: true,
      opacity: 0.85,
      geojson: {
        type: 'FeatureCollection',
        features: parsed.boundaryCandidates.map((b) => b.geometry),
      },
      importedAt: now,
    });
  }

  if (parsed.zoneFeatures.length > 0) {
    layers.push({
      id: createId('lyr'),
      name: `ISOXML Zones (${parsed.zoneFeatures.length})`,
      format: 'isoxml',
      role: 'prescription',
      visible: true,
      opacity: 0.75,
      geojson: { type: 'FeatureCollection', features: parsed.zoneFeatures },
      importedAt: now,
    });
  }

  for (const grd of parsed.gridDefs) {
    const binEntry =
      filesByBase.get(`${grd.filename.toUpperCase()}.BIN`) ??
      filesByBase.get(grd.filename.toUpperCase());
    if (!binEntry) {
      warnings.push(`Grid file "${grd.filename}.BIN" referenced in TASKDATA.XML was not found in ZIP.`);
      continue;
    }
    try {
      const binBuf = await binEntry.async('arraybuffer');
      const fc = decodeGrdBinary(binBuf, grd);
      if (fc.features.length > 0) {
        layers.push({
          id: createId('lyr'),
          name: grd.name,
          format: 'isoxml',
          role: 'prescription',
          visible: true,
          opacity: 0.8,
          colorScale: 'ryg',
          valueProperty: 'value',
          geojson: fc,
          stats: computePropertyStats(fc, 'value'),
          importedAt: now,
        });
      }
    } catch {
      warnings.push(`Could not decode ISOXML grid "${grd.filename}.BIN".`);
    }
  }

  for (const tlgName of parsed.tlgRefs) {
    const xmlEntry = filesByBase.get(`${tlgName.toUpperCase()}.XML`);
    const binEntry = filesByBase.get(`${tlgName.toUpperCase()}.BIN`);
    if (!xmlEntry || !binEntry) {
      continue;
    }
    try {
      const descText = await xmlEntry.async('text');
      const binBuf = await binEntry.async('arraybuffer');
      const fc = decodeTlgBinary(descText, binBuf);
      if (fc.features.length > 0) {
        const firstProps = Object.keys(fc.features[0]?.properties ?? {});
        const valueProp = firstProps.find((p) => p.startsWith('yield_')) ?? firstProps[0];
        layers.push({
          id: createId('lyr'),
          name: `ISOXML TimeLog ${tlgName}`,
          format: 'isoxml',
          role: valueProp?.startsWith('yield_') ? 'yield' : 'reference',
          visible: true,
          opacity: 0.85,
          colorScale: 'ryg',
          valueProperty: valueProp,
          geojson: fc,
          stats: computePropertyStats(fc, valueProp),
          importedAt: now,
        });
      }
    } catch {
      warnings.push(`Could not decode ISOXML time log "${tlgName}".`);
    }
  }

  return {
    layers,
    boundaryCandidates: parsed.boundaryCandidates,
    obstacleCandidates: parsed.obstacleCandidates,
    warnings,
  };
}
