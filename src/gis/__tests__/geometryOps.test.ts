import { describe, expect, it } from 'vitest';
import * as turf from '@turf/turf';
import type { FieldRecord, GeoPolygon } from '../../types/workspace';
import {
  calcAreaAcres,
  calcAverageFerryDistanceM,
  recalculateFieldGeometry,
} from '../geometryOps';

function rect(lonMin: number, latMin: number, lonMax: number, latMax: number): GeoPolygon {
  return turf.polygon([
    [
      [lonMin, latMin],
      [lonMax, latMin],
      [lonMax, latMax],
      [lonMin, latMax],
      [lonMin, latMin],
    ],
  ]);
}

describe('geometryOps', () => {
  it('subtracts obstacles from boundary and clips overlapping zone area', () => {
    const boundary = rect(-110.86, 53.35, -110.848, 53.357);
    const obstacle = rect(-110.856, 53.352, -110.852, 53.355);
    const overlappingZone = rect(-110.858, 53.351, -110.852, 53.355);

    const field: FieldRecord = {
      id: 'f1',
      name: 'Test Quarter',
      province: 'AB',
      cropOrPastureType: 'Wheat',
      boundary,
      grossAreaAcres: 0,
      netTreatableAcres: 0,
      obstacles: [{ id: 'o1', name: 'Slough', kind: 'slough', geometry: obstacle, areaAcres: 0 }],
      zones: [
        {
          id: 'z1',
          name: 'Zone 1',
          color: '#10b981',
          geometry: overlappingZone,
          netAreaAcres: 0,
        },
      ],
      stagingPoint: { lat: 53.35, lon: -110.86, label: 'Approach' },
      layers: [],
      scenarios: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const grossExpected = calcAreaAcres(boundary);
    const obsExpected = calcAreaAcres(obstacle);
    const rawZoneAcres = calcAreaAcres(overlappingZone);

    const recalc = recalculateFieldGeometry(field);

    expect(recalc.grossAreaAcres).toBeCloseTo(grossExpected, 1);
    expect(recalc.obstacles[0]!.areaAcres).toBeCloseTo(obsExpected, 1);
    expect(recalc.netTreatableAcres).toBeCloseTo(grossExpected - obsExpected, 1);
    expect(recalc.zones[0]!.netAreaAcres).toBeCloseTo(rawZoneAcres - obsExpected, 1);
    expect(recalc.warnings).toHaveLength(0);
  });

  it('computes mean ferry distance in meters from staging pin to polygons', () => {
    const z1 = rect(-110.855, 53.353, -110.853, 53.355);
    const dist = calcAverageFerryDistanceM({ lat: 53.354, lon: -110.86, label: 'Truck' }, [z1]);
    expect(dist).toBeGreaterThan(250);
    expect(dist).toBeLessThan(600);
    expect(calcAverageFerryDistanceM(null, [z1])).toBe(0);
  });
});
