import { describe, expect, it } from 'vitest';
import { parseIsoxmlText } from '../importers/isoxmlParser';

const SAMPLE_TASKDATA = `<?xml version="1.0" encoding="UTF-8"?>
<ISO11783_TaskData VersionMajor="4" VersionMinor="3">
  <PFD A="PFD1" C="North Quarter" D="647497">
    <PLN A="1">
      <LSG A="1">
        <PNT A="1" C="-110.859" D="53.350" />
        <PNT A="2" C="-110.847" D="53.350" />
        <PNT A="3" C="-110.847" D="53.357" />
        <PNT A="4" C="-110.859" D="53.357" />
        <PNT A="5" C="-110.859" D="53.350" />
      </LSG>
    </PLN>
    <PLN A="2">
      <LSG A="1">
        <PNT A="1" C="-110.855" D="53.352" />
        <PNT A="2" C="-110.853" D="53.352" />
        <PNT A="3" C="-110.853" D="53.354" />
        <PNT A="4" C="-110.855" D="53.354" />
      </LSG>
    </PLN>
  </PFD>
</ISO11783_TaskData>`;

describe('isoxmlParser', () => {
  it('extracts PFD field boundary and PLN obstacle polygons in WGS84 [lon, lat]', () => {
    const res = parseIsoxmlText(SAMPLE_TASKDATA);
    expect(res.boundaryCandidates).toHaveLength(1);
    expect(res.boundaryCandidates[0]!.name).toBe('North Quarter');
    expect(res.boundaryCandidates[0]!.areaAcres).toBeCloseTo(160, 0);
    expect(res.obstacleCandidates).toHaveLength(1);

    const ring =
      res.obstacleCandidates[0]!.geometry.geometry.type === 'Polygon'
        ? res.obstacleCandidates[0]!.geometry.geometry.coordinates[0]!
        : [];
    // Auto-closed polygon
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring[0]![0]).toBeCloseTo(-110.855, 3);
    expect(ring[0]![1]).toBeCloseTo(53.352, 3);
  });
});
