import * as turf from '@turf/turf';
import type { ImportedLayer, YieldGapResult } from '../types/layers';
import type { GeoPolygon, ManagementZone } from '../types/workspace';

function numericValue(props: Record<string, unknown> | null | undefined, key: string): number | null {
  if (!props) return null;
  const raw = props[key];
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : NaN;
  return Number.isFinite(n) ? n : null;
}

/**
 * Computes average yield inside a management zone vs. a surrounding healthy reference ring
 * (bufferOuterM minus bufferInnerM, clipped to the field boundary and excluding other zones).
 */
export function computeZoneYieldGap(
  zone: ManagementZone,
  boundary: GeoPolygon | null,
  otherZones: readonly ManagementZone[],
  yieldLayer: ImportedLayer | null | undefined,
  bufferInnerM = 15,
  bufferOuterM = 90,
): YieldGapResult {
  if (!yieldLayer?.geojson || yieldLayer.geojson.features.length === 0) {
    return {
      inZoneMean: null,
      inZoneCount: 0,
      referenceMean: null,
      referenceCount: 0,
      yieldGap: null,
      rawDelta: null,
      confidence: 'none',
      message: 'Import a yield map (ISOXML, Shapefile, GeoJSON, or CSV) for automatic yield-gap calculation.',
    };
  }

  const valueKey = yieldLayer.valueProperty;
  if (!valueKey) {
    return {
      inZoneMean: null,
      inZoneCount: 0,
      referenceMean: null,
      referenceCount: 0,
      yieldGap: null,
      rawDelta: null,
      confidence: 'none',
      message: 'Select a numeric yield attribute on the imported layer.',
    };
  }

  let refRing: GeoPolygon | null = null;
  try {
    const outer = turf.buffer(zone.geometry, bufferOuterM, { units: 'meters' }) as GeoPolygon | undefined;
    const inner = turf.buffer(zone.geometry, bufferInnerM, { units: 'meters' }) as GeoPolygon | undefined;
    if (outer && inner) {
      refRing = turf.difference(turf.featureCollection([outer, inner])) ?? null;
    } else if (outer) {
      refRing = turf.difference(turf.featureCollection([outer, zone.geometry])) ?? null;
    }
    if (refRing && boundary) {
      refRing = turf.intersect(turf.featureCollection([refRing, boundary])) ?? refRing;
    }
    for (const other of otherZones) {
      if (!refRing || other.id === zone.id) continue;
      const diff = turf.difference(turf.featureCollection([refRing, other.geometry]));
      if (diff) refRing = diff;
    }
  } catch {
    refRing = null;
  }

  const inZoneVals: number[] = [];
  const refVals: number[] = [];

  for (const feat of yieldLayer.geojson.features) {
    const val = numericValue(feat.properties, valueKey);
    if (val === null) continue;

    let pt: GeoJSON.Feature<GeoJSON.Point> | null = null;
    if (feat.geometry?.type === 'Point') {
      pt = feat as GeoJSON.Feature<GeoJSON.Point>;
    } else if (feat.geometry) {
      try {
        pt = turf.centerOfMass(feat);
      } catch {
        pt = null;
      }
    }
    if (!pt) continue;

    try {
      if (turf.booleanPointInPolygon(pt, zone.geometry)) {
        inZoneVals.push(val);
      } else if (refRing && turf.booleanPointInPolygon(pt, refRing)) {
        refVals.push(val);
      }
    } catch {
      // Ignore malformed geometry
    }
  }

  const avg = (arr: number[]): number | null =>
    arr.length > 0 ? arr.reduce((s, v) => s + v, 0) / arr.length : null;

  const inZoneMean = avg(inZoneVals);
  const referenceMean = avg(refVals);

  if (inZoneMean === null || referenceMean === null) {
    return {
      inZoneMean,
      inZoneCount: inZoneVals.length,
      referenceMean,
      referenceCount: refVals.length,
      yieldGap: null,
      rawDelta: null,
      confidence: 'none',
      message:
        inZoneMean === null
          ? 'No yield points fall inside this zone.'
          : 'No healthy reference points found in the surrounding buffer ring.',
    };
  }

  const rawDelta = referenceMean - inZoneMean;
  const yieldGap = Math.max(0, rawDelta);
  const confidence = inZoneVals.length >= 5 && refVals.length >= 5 ? 'high' : 'low';

  return {
    inZoneMean: Math.round(inZoneMean * 100) / 100,
    inZoneCount: inZoneVals.length,
    referenceMean: Math.round(referenceMean * 100) / 100,
    referenceCount: refVals.length,
    yieldGap: Math.round(yieldGap * 100) / 100,
    rawDelta: Math.round(rawDelta * 100) / 100,
    confidence,
    message:
      confidence === 'low'
        ? `Low point count (${inZoneVals.length} in zone, ${refVals.length} reference) — consider verifying manually.`
        : undefined,
  };
}
