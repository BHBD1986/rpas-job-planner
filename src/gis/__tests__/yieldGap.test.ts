import { describe, expect, it } from 'vitest';
import * as turf from '@turf/turf';
import { createSampleFieldRecords } from '../../data/sampleDatasets';
import { computeZoneYieldGap } from '../yieldGap';
import type { ImportedLayer } from '../../types/layers';
import type { ManagementZone } from '../../types/workspace';

describe('computeZoneYieldGap', () => {
  it('computes exact yield gap between low-yield zone and surrounding reference ring', () => {
    const boundary = turf.polygon([
      [
        [-110.86, 53.35],
        [-110.848, 53.35],
        [-110.848, 53.358],
        [-110.86, 53.358],
        [-110.86, 53.35],
      ],
    ]);
    const zoneGeom = turf.polygon([
      [
        [-110.855, 53.353],
        [-110.853, 53.353],
        [-110.853, 53.355],
        [-110.855, 53.355],
        [-110.855, 53.353],
      ],
    ]);
    const zone: ManagementZone = {
      id: 'z1',
      name: 'Cu Deficient Knoll',
      color: '#3b82f6',
      geometry: zoneGeom,
      netAreaAcres: 5,
    };

    const yieldLayer: ImportedLayer = {
      id: 'y1',
      name: 'Yield',
      format: 'geojson',
      role: 'yield',
      visible: true,
      opacity: 1,
      valueProperty: 'yield_bu_ac',
      geojson: {
        type: 'FeatureCollection',
        features: [
          turf.point([-110.854, 53.354], { yield_bu_ac: 40 }),
          turf.point([-110.8542, 53.3538], { yield_bu_ac: 42 }),
          // ~50m east of zone edge inside reference ring
          turf.point([-110.8522, 53.354], { yield_bu_ac: 62 }),
          turf.point([-110.8522, 53.3545], { yield_bu_ac: 60 }),
        ],
      },
      importedAt: '2026-01-01T00:00:00Z',
    };

    const gap = computeZoneYieldGap(zone, boundary, [], yieldLayer, 15, 90);
    expect(gap.inZoneMean).toBeCloseTo(41, 2);
    expect(gap.referenceMean).toBeCloseTo(61, 2);
    expect(gap.yieldGap).toBeCloseTo(20, 2);
    expect(gap.confidence).toBe('low');
  });

  it('auto-detects positive yield gaps on the built-in Vermilion AB sample field', () => {
    const vermilion = createSampleFieldRecords().find((f) => f.province === 'AB')!;
    const yieldLayer = vermilion.layers.find((l) => l.role === 'yield')!;
    const cuZone = vermilion.zones[0]!;
    const otherZones = vermilion.zones.slice(1);

    const gap = computeZoneYieldGap(cuZone, vermilion.boundary, otherZones, yieldLayer, 10, 200);
    expect(gap.inZoneCount).toBeGreaterThan(0);
    expect(gap.referenceCount).toBeGreaterThan(0);
    expect(gap.yieldGap).not.toBeNull();
    expect(gap.yieldGap!).toBeGreaterThan(8);
  });
});
