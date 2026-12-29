import type { Position } from 'geojson';
import type { ScenarioCalculationResult } from '../../types/results';
import type { FieldRecord, GeoPolygon } from '../../types/workspace';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function ringToKmlCoords(ring: readonly Position[]): string {
  return ring.map((pt) => `${pt[0]!},${pt[1]!},0`).join(' ');
}

function polygonToKmlGeometry(geom: GeoPolygon): string {
  const poly = geom.geometry.type === 'Polygon' ? geom.geometry.coordinates : geom.geometry.coordinates[0] ?? [];
  const outer = poly[0] ?? [];
  const holes = poly.slice(1);
  const innerXml = holes
    .map(
      (h) =>
        `<innerBoundaryIs><LinearRing><coordinates>${ringToKmlCoords(h)}</coordinates></LinearRing></innerBoundaryIs>`,
    )
    .join('');
  return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${ringToKmlCoords(outer)}</coordinates></LinearRing></outerBoundaryIs>${innerXml}</Polygon>`;
}

/**
 * Generates KML containing Field Boundary, Obstacles, Management Zones, and Staging Pin
 * for import into DJI SmartFarm / RC Plus or Google Earth.
 */
export function buildFieldKml(field: FieldRecord, calc?: ScenarioCalculationResult): string {
  const placemarks: string[] = [];

  if (field.boundary) {
    placemarks.push(`
    <Placemark>
      <name>${escapeXml(field.name)} (Boundary)</name>
      <description>${escapeXml(`Gross: ${field.grossAreaAcres.toFixed(1)} ac | Net treatable: ${field.netTreatableAcres.toFixed(1)} ac`)}</description>
      <styleUrl>#boundaryStyle</styleUrl>
      ${polygonToKmlGeometry(field.boundary)}
    </Placemark>`);
  }

  for (const obs of field.obstacles) {
    placemarks.push(`
    <Placemark>
      <name>${escapeXml(`Obstacle: ${obs.name}`)}</name>
      <description>${escapeXml(`Type: ${obs.kind} | Area: ${obs.areaAcres.toFixed(2)} ac`)}</description>
      <styleUrl>#obstacleStyle</styleUrl>
      ${polygonToKmlGeometry(obs.geometry)}
    </Placemark>`);
  }

  for (const zone of field.zones) {
    const zCalc = calc?.zones.find((z) => z.zoneId === zone.id);
    const rateNote = zCalc
      ? `Product: ${zCalc.productName} | Rate: ${zCalc.appliedProductRatePerAc?.toFixed(2) ?? 'N/A'}`
      : 'Management zone';
    placemarks.push(`
    <Placemark>
      <name>${escapeXml(zone.name)}</name>
      <description>${escapeXml(`Net area: ${zone.netAreaAcres.toFixed(2)} ac | ${rateNote}`)}</description>
      <styleUrl>#zoneStyle</styleUrl>
      ${polygonToKmlGeometry(zone.geometry)}
    </Placemark>`);
  }

  if (field.stagingPoint) {
    placemarks.push(`
    <Placemark>
      <name>${escapeXml(`Staging: ${field.stagingPoint.label}`)}</name>
      <styleUrl>#stagingStyle</styleUrl>
      <Point><coordinates>${field.stagingPoint.lon},${field.stagingPoint.lat},0</coordinates></Point>
    </Placemark>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(field.name)}</name>
    <Style id="boundaryStyle">
      <LineStyle><color>ff10b981</color><width>3</width></LineStyle>
      <PolyStyle><color>2210b981</color></PolyStyle>
    </Style>
    <Style id="obstacleStyle">
      <LineStyle><color>ff4444ef</color><width>2</width></LineStyle>
      <PolyStyle><color>664444ef</color></PolyStyle>
    </Style>
    <Style id="zoneStyle">
      <LineStyle><color>fff59e0b</color><width>2</width></LineStyle>
      <PolyStyle><color>44f59e0b</color></PolyStyle>
    </Style>
    <Style id="stagingStyle">
      <IconStyle><scale>1.1</scale></IconStyle>
    </Style>
    ${placemarks.join('\n')}
  </Document>
</kml>`;
}
