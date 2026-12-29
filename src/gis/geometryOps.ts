import * as turf from '@turf/turf';
import { SQM_PER_ACRE } from '../engine/units';
import type { FieldRecord, GeoPolygon, ManagementZone, Obstacle, StagingPoint } from '../types/workspace';

function cleanPolygon(geom: GeoPolygon): GeoPolygon {
  try {
    const cleaned = turf.cleanCoords(geom) as GeoPolygon;
    return cleaned;
  } catch {
    return geom;
  }
}

function safeDifference(a: GeoPolygon, b: GeoPolygon): GeoPolygon | null {
  try {
    const res = turf.difference(turf.featureCollection([cleanPolygon(a), cleanPolygon(b)]));
    return res ?? null;
  } catch {
    try {
      const ba = turf.buffer(cleanPolygon(a), 0, { units: 'meters' }) as GeoPolygon | undefined;
      const bb = turf.buffer(cleanPolygon(b), 0, { units: 'meters' }) as GeoPolygon | undefined;
      if (!ba || !bb) return a;
      return turf.difference(turf.featureCollection([ba, bb])) ?? null;
    } catch {
      return a;
    }
  }
}

function safeIntersect(a: GeoPolygon, b: GeoPolygon): GeoPolygon | null {
  try {
    const res = turf.intersect(turf.featureCollection([cleanPolygon(a), cleanPolygon(b)]));
    return res ?? null;
  } catch {
    try {
      const ba = turf.buffer(cleanPolygon(a), 0, { units: 'meters' }) as GeoPolygon | undefined;
      const bb = turf.buffer(cleanPolygon(b), 0, { units: 'meters' }) as GeoPolygon | undefined;
      if (!ba || !bb) return null;
      return turf.intersect(turf.featureCollection([ba, bb])) ?? null;
    } catch {
      return null;
    }
  }
}

export function calcAreaAcres(geom: GeoPolygon | null | undefined): number {
  if (!geom) return 0;
  try {
    const sqm = turf.area(geom);
    return Number.isFinite(sqm) && sqm > 0 ? sqm / SQM_PER_ACRE : 0;
  } catch {
    return 0;
  }
}

export function findPolygonCenter(geom: GeoPolygon): [number, number] {
  try {
    const c = turf.centerOfMass(geom);
    const [lon, lat] = c.geometry.coordinates;
    if (lon !== undefined && lat !== undefined && Number.isFinite(lat) && Number.isFinite(lon)) {
      return [lat, lon];
    }
  } catch {
    // Fallback below
  }
  const bb = turf.bbox(geom);
  return [(bb[1] + bb[3]) / 2, (bb[0] + bb[2]) / 2];
}

export interface RecalculatedFieldGeometry {
  grossAreaAcres: number;
  netTreatableAcres: number;
  netTreatableGeometry: GeoPolygon | null;
  obstacles: Obstacle[];
  zones: ManagementZone[];
  warnings: string[];
}

/**
 * Recomputes gross field acres, obstacle areas, net treatable polygon (boundary minus obstacles),
 * and clipped net area for every management zone so sloughs/powerlines inside zones are never billed.
 */
export function recalculateFieldGeometry(field: FieldRecord): RecalculatedFieldGeometry {
  const warnings: string[] = [];
  const grossAreaAcres = calcAreaAcres(field.boundary);

  const obstacles: Obstacle[] = field.obstacles.map((obs) => ({
    ...obs,
    areaAcres: Math.round(calcAreaAcres(obs.geometry) * 100) / 100,
  }));

  let netTreatableGeometry: GeoPolygon | null = field.boundary ? cleanPolygon(field.boundary) : null;
  if (netTreatableGeometry) {
    for (const obs of obstacles) {
      if (!netTreatableGeometry) break;
      const diff = safeDifference(netTreatableGeometry, obs.geometry);
      if (diff) {
        netTreatableGeometry = diff;
      } else {
        warnings.push(`Obstacle "${obs.name}" removed the entire remaining treatable area.`);
        netTreatableGeometry = null;
      }
    }
  }

  const netTreatableAcres = netTreatableGeometry
    ? Math.round(calcAreaAcres(netTreatableGeometry) * 100) / 100
    : 0;

  const zones: ManagementZone[] = field.zones.map((zone) => {
    if (!netTreatableGeometry) {
      return {
        ...zone,
        netAreaAcres: Math.round(calcAreaAcres(zone.geometry) * 100) / 100,
      };
    }
    const clipped = safeIntersect(zone.geometry, netTreatableGeometry);
    return {
      ...zone,
      netAreaAcres: clipped ? Math.round(calcAreaAcres(clipped) * 100) / 100 : 0,
    };
  });

  return {
    grossAreaAcres: Math.round(grossAreaAcres * 100) / 100,
    netTreatableAcres,
    netTreatableGeometry,
    obstacles,
    zones,
    warnings,
  };
}

/**
 * Convenience wrapper returning an updated FieldRecord with recalculated acreages.
 */
export function applyRecalculatedGeometry(field: FieldRecord): FieldRecord {
  const recalc = recalculateFieldGeometry(field);
  return {
    ...field,
    grossAreaAcres: recalc.grossAreaAcres,
    netTreatableAcres: recalc.netTreatableAcres,
    obstacles: recalc.obstacles,
    zones: recalc.zones,
  };
}

/**
 * Computes mean distance (meters) from the staging/truck launch pin to target polygon centroids.
 */
export function calcAverageFerryDistanceM(
  stagingPoint: StagingPoint | null,
  targetGeoms: readonly GeoPolygon[],
): number {
  if (!stagingPoint || targetGeoms.length === 0) return 0;
  const origin = turf.point([stagingPoint.lon, stagingPoint.lat]);
  let sumM = 0;
  let count = 0;

  for (const geom of targetGeoms) {
    try {
      const [lat, lon] = findPolygonCenter(geom);
      const distKm = turf.distance(origin, turf.point([lon, lat]), { units: 'kilometers' });
      if (Number.isFinite(distKm)) {
        sumM += distKm * 1000;
        count += 1;
      }
    } catch {
      // Skip malformed geometry
    }
  }

  return count > 0 ? Math.round(sumM / count) : 0;
}

/**
 * Total obstacle area inside the field (summed across individual obstacles).
 */
export function calcTotalObstacleAcres(field: FieldRecord): number {
  return Math.round(field.obstacles.reduce((s, o) => s + o.areaAcres, 0) * 100) / 100;
}

/**
 * Total zoned net area and unzoned remainder.
 */
export function calcZoneCoverageSummary(field: FieldRecord): {
  zonedAcres: number;
  unzonedAcres: number;
} {
  const zonedAcres = Math.round(field.zones.reduce((s, z) => s + z.netAreaAcres, 0) * 100) / 100;
  const unzonedAcres = Math.round(Math.max(0, field.netTreatableAcres - zonedAcres) * 100) / 100;
  return { zonedAcres, unzonedAcres };
}
