import { useId, useMemo } from 'react';
import { ACRES_TO_HA, formatArea, formatRate } from '../../engine/units';
import type { GeoPolygon } from '../../types';
import type { ScenarioCalculationResult } from '../../types/results';
import type { FieldRecord, UnitSystem } from '../../types/workspace';

type LonLat = [number, number];
/** One polygon: rings[0] is the outer ring, remaining rings are holes. */
type PolygonRings = LonLat[][];

interface Point2D {
  x: number;
  y: number;
}

interface ZoneShape {
  id: string;
  name: string;
  color: string;
  d: string;
  labelX: number;
  labelY: number;
  labelLines: string[];
}

interface ObstacleShape {
  id: string;
  name: string;
  d: string;
}

interface StagingShape {
  x: number;
  y: number;
  label: string;
}

interface ScaleBarShape {
  x: number;
  y: number;
  width: number;
  label: string;
}

interface LegendEntry {
  kind: 'boundary' | 'zone' | 'obstacle' | 'staging';
  color?: string;
  label: string;
}

interface MapLayout {
  hasContent: boolean;
  map: { x: number; y: number; w: number; h: number };
  legend: { x: number; y: number; w: number; h: number } | null;
  boundaryD: string | null;
  zones: ZoneShape[];
  obstacles: ObstacleShape[];
  staging: StagingShape | null;
  scaleBar: ScaleBarShape | null;
  legendEntries: LegendEntry[];
  extraZoneCount: number;
}

export interface MapSnapshotSvgProps {
  field: FieldRecord | null;
  /** Optional scenario result — adds zone rate labels when available. */
  calc?: ScenarioCalculationResult | null;
  units?: UnitSystem;
  showLegend?: boolean;
  className?: string;
}

const VIEW_W = 720;
const VIEW_H = 470;
const FRAME_PAD = 14;
const MAP_PAD = 28;
const LEGEND_W = 214;
const MAX_LEGEND_ZONES = 8;

function parsePolygons(geometry: GeoPolygon | null | undefined): PolygonRings[] {
  if (!geometry || !geometry.geometry) return [];
  const g = geometry.geometry;
  const rawPolygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  const polygons: PolygonRings[] = [];

  for (const rawPolygon of rawPolygons) {
    const rings: LonLat[][] = [];
    for (const rawRing of rawPolygon) {
      const ring: LonLat[] = [];
      for (const position of rawRing) {
        const lon = position[0];
        const lat = position[1];
        if (
          typeof lon === 'number' &&
          typeof lat === 'number' &&
          Number.isFinite(lon) &&
          Number.isFinite(lat)
        ) {
          ring.push([lon, lat]);
        }
      }
      if (ring.length >= 3) rings.push(ring);
    }
    if (rings.length > 0) polygons.push(rings);
  }

  return polygons;
}

function ringToPath(ring: Point2D[]): string {
  const first = ring[0];
  if (!first) return '';
  let d = `M${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 1; i < ring.length; i += 1) {
    const point = ring[i];
    if (point) d += `L${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
  }
  return `${d}Z`;
}

function centroidOfRing(ring: Point2D[]): { point: Point2D; weight: number } | null {
  const first = ring[0];
  if (!first) return null;
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(area2) < 1e-6) {
    let sx = 0;
    let sy = 0;
    for (const p of ring) {
      sx += p.x;
      sy += p.y;
    }
    return { point: { x: sx / ring.length, y: sy / ring.length }, weight: 1 };
  }
  return {
    point: { x: cx / (3 * area2), y: cy / (3 * area2) },
    weight: Math.abs(area2),
  };
}

function truncateLabel(text: string, maxChars: number): string {
  const cleaned = text.trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxChars - 1))}…`;
}

/** Largest "nice" number (1, 2 or 5 × 10^n) that is <= value. */
function niceFloor(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = 10 ** exponent;
  const fraction = value / base;
  const nice = fraction >= 5 ? 5 : fraction >= 2 ? 2 : 1;
  return nice * base;
}

function emptyLayout(legendVisible: boolean): MapLayout {
  const mapW = legendVisible ? VIEW_W - FRAME_PAD * 2 - LEGEND_W - 12 : VIEW_W - FRAME_PAD * 2;
  return {
    hasContent: false,
    map: { x: FRAME_PAD, y: FRAME_PAD, w: mapW, h: VIEW_H - FRAME_PAD * 2 },
    legend: legendVisible
      ? { x: FRAME_PAD + mapW + 12, y: FRAME_PAD, w: LEGEND_W, h: VIEW_H - FRAME_PAD * 2 }
      : null,
    boundaryD: null,
    zones: [],
    obstacles: [],
    staging: null,
    scaleBar: null,
    legendEntries: [],
    extraZoneCount: 0,
  };
}

function buildLayout(
  field: FieldRecord | null,
  calc: ScenarioCalculationResult | null | undefined,
  units: UnitSystem,
  showLegend: boolean,
): MapLayout {
  if (!field) return emptyLayout(showLegend);

  const mapW = showLegend ? VIEW_W - FRAME_PAD * 2 - LEGEND_W - 12 : VIEW_W - FRAME_PAD * 2;
  const map = { x: FRAME_PAD, y: FRAME_PAD, w: mapW, h: VIEW_H - FRAME_PAD * 2 };
  const legend = showLegend
    ? { x: map.x + map.w + 12, y: FRAME_PAD, w: LEGEND_W, h: VIEW_H - FRAME_PAD * 2 }
    : null;

  const boundaryPolys = parsePolygons(field.boundary);
  const obstacleGroups = field.obstacles
    .map((obstacle) => ({ obstacle, polys: parsePolygons(obstacle.geometry) }))
    .filter((item) => item.polys.length > 0);
  const zoneGroups = field.zones
    .map((zone) => ({ zone, polys: parsePolygons(zone.geometry) }))
    .filter((item) => item.polys.length > 0);

  const stagingPoint = field.stagingPoint;
  const hasStaging =
    !!stagingPoint &&
    Number.isFinite(stagingPoint.lat) &&
    Number.isFinite(stagingPoint.lon) &&
    Math.abs(stagingPoint.lat) <= 90 &&
    Math.abs(stagingPoint.lon) <= 180;

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const extend = (lon: number, lat: number): void => {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  };

  const walk = (polys: PolygonRings[]): void => {
    for (const poly of polys) {
      for (const ring of poly) {
        for (const [lon, lat] of ring) extend(lon, lat);
      }
    }
  };

  walk(boundaryPolys);
  for (const group of obstacleGroups) walk(group.polys);
  for (const group of zoneGroups) walk(group.polys);
  if (hasStaging && stagingPoint) extend(stagingPoint.lon, stagingPoint.lat);

  if (
    !Number.isFinite(minLon) ||
    !Number.isFinite(maxLon) ||
    !Number.isFinite(minLat) ||
    !Number.isFinite(maxLat)
  ) {
    return emptyLayout(showLegend);
  }

  // Equirectangular projection with cosine correction at the field's mid-latitude.
  const lon0 = (minLon + maxLon) / 2;
  const lat0 = (minLat + maxLat) / 2;
  const lat0Rad = (lat0 * Math.PI) / 180;
  const metersPerDegLon = 111320 * Math.max(0.01, Math.cos(lat0Rad));
  const metersPerDegLat = 110540;

  const toMeters = (lon: number, lat: number): Point2D => ({
    x: (lon - lon0) * metersPerDegLon,
    y: (lat - lat0) * metersPerDegLat,
  });

  const cornerA = toMeters(minLon, minLat);
  const cornerB = toMeters(maxLon, maxLat);
  const mMinX = Math.min(cornerA.x, cornerB.x);
  const mMaxX = Math.max(cornerA.x, cornerB.x);
  const mMinY = Math.min(cornerA.y, cornerB.y);
  const mMaxY = Math.max(cornerA.y, cornerB.y);
  const spanX = Math.max(0, mMaxX - mMinX);
  const spanY = Math.max(0, mMaxY - mMinY);

  const usableW = Math.max(10, map.w - MAP_PAD * 2);
  const usableH = Math.max(10, map.h - MAP_PAD * 2);
  const scaleX = spanX > 1e-6 ? usableW / spanX : Infinity;
  const scaleY = spanY > 1e-6 ? usableH / spanY : Infinity;
  let scale = Math.min(scaleX, scaleY);
  if (!Number.isFinite(scale) || scale <= 0) scale = 1;

  const offsetX = map.x + (map.w - spanX * scale) / 2;
  const offsetY = map.y + (map.h - spanY * scale) / 2;

  const toScreen = (lon: number, lat: number): Point2D => {
    const m = toMeters(lon, lat);
    return {
      x: offsetX + (m.x - mMinX) * scale,
      y: offsetY + (mMaxY - m.y) * scale,
    };
  };

  const projectPolygons = (
    polys: PolygonRings[],
  ): { d: string; centroid: Point2D | null } => {
    const projected = polys.map((poly) =>
      poly.map((ring) => ring.map(([lon, lat]) => toScreen(lon, lat))),
    );
    const d = projected
      .map((poly) => poly.map((ring) => ringToPath(ring)).join(' '))
      .join(' ');
    let totalWeight = 0;
    let cx = 0;
    let cy = 0;
    for (const poly of projected) {
      const outer = poly[0];
      if (!outer) continue;
      const centroid = centroidOfRing(outer);
      if (!centroid) continue;
      totalWeight += centroid.weight;
      cx += centroid.point.x * centroid.weight;
      cy += centroid.point.y * centroid.weight;
    }
    return {
      d,
      centroid: totalWeight > 0 ? { x: cx / totalWeight, y: cy / totalWeight } : null,
    };
  };

  const boundaryProjected =
    boundaryPolys.length > 0 ? projectPolygons(boundaryPolys) : null;
  const boundaryD = boundaryProjected?.d ?? null;

  const obstacles: ObstacleShape[] = obstacleGroups.map((group) => ({
    id: group.obstacle.id,
    name: group.obstacle.name,
    d: projectPolygons(group.polys).d,
  }));

  const zones: ZoneShape[] = [];
  for (const group of zoneGroups) {
    const projected = projectPolygons(group.polys);
    if (!projected.centroid || !projected.d) continue;
    const zone = group.zone;
    const color = zone.color && zone.color.trim() ? zone.color : '#3b82f6';
    const zr = calc?.zones.find((item) => item.zoneId === zone.id);
    const detailParts: string[] = [];

    if (Number.isFinite(zone.netAreaAcres)) {
      detailParts.push(
        units === 'metric'
          ? `${(zone.netAreaAcres * ACRES_TO_HA).toFixed(1)} ha`
          : `${zone.netAreaAcres.toFixed(1)} ac`,
      );
    }
    if (zr) {
      const water = zr.waterVolumeGpa;
      const rate = zr.appliedProductRatePerAc;
      if (water !== null && water !== undefined && Number.isFinite(water) && water > 0) {
        detailParts.push(formatRate(water, units, 'liquid', 1));
      } else if (rate !== null && Number.isFinite(rate) && rate > 0) {
        detailParts.push(formatRate(rate, units, 'dry', 1));
      }
    }

    zones.push({
      id: zone.id,
      name: zone.name,
      color,
      d: projected.d,
      labelX: projected.centroid.x,
      labelY: projected.centroid.y,
      labelLines: [
        truncateLabel(zone.name, 20),
        ...(detailParts.length > 0 ? [detailParts.join(' · ')] : []),
      ],
    });
  }

  const staging: StagingShape | null =
    hasStaging && stagingPoint
      ? (() => {
          const p = toScreen(stagingPoint.lon, stagingPoint.lat);
          return {
            x: p.x,
            y: p.y,
            label: stagingPoint.label?.trim() || 'Staging',
          };
        })()
      : null;

  // Scale bar sized to roughly 24% of the map frame width.
  const maxMeters = (map.w * 0.24) / scale;
  let barMeters = 0;
  let barLabel = '';
  if (Number.isFinite(maxMeters) && maxMeters > 0) {
    if (units === 'imperial') {
      const feet = niceFloor(maxMeters / 0.3048);
      barMeters = feet * 0.3048;
      if (feet >= 5280) {
        const miles = feet / 5280;
        barLabel = `${Number.isInteger(miles) ? miles : miles.toFixed(1)} mi`;
      } else {
        barLabel = `${Math.round(feet)} ft`;
      }
    } else {
      barMeters = niceFloor(maxMeters);
      if (barMeters >= 1000) {
        const km = barMeters / 1000;
        barLabel = `${Number.isInteger(km) ? km : km.toFixed(1)} km`;
      } else {
        barLabel = `${Math.round(barMeters)} m`;
      }
    }
  }
  const scaleBar: ScaleBarShape | null =
    barMeters > 0
      ? {
          x: map.x + 14,
          y: map.y + map.h - 20,
          width: Math.max(18, Math.min(map.w * 0.4, barMeters * scale)),
          label: barLabel,
        }
      : null;

  const legendEntries: LegendEntry[] = [];
  if (boundaryD) legendEntries.push({ kind: 'boundary', label: 'Field boundary' });
  for (const zone of zones.slice(0, MAX_LEGEND_ZONES)) {
    legendEntries.push({ kind: 'zone', color: zone.color, label: zone.name });
  }
  if (obstacles.length > 0) {
    legendEntries.push({ kind: 'obstacle', label: 'Obstacle / no-spray zone' });
  }
  if (staging) legendEntries.push({ kind: 'staging', label: staging.label });

  return {
    hasContent: Boolean(boundaryD || zones.length > 0 || obstacles.length > 0 || staging),
    map,
    legend,
    boundaryD,
    zones,
    obstacles,
    staging,
    scaleBar,
    legendEntries,
    extraZoneCount: Math.max(0, zones.length - MAX_LEGEND_ZONES),
  };
}

/**
 * Pure inline-SVG field map snapshot for the PA 300 classroom report.
 * Projects GeoJSON (boundary, management zones, hatched obstacles and the staging pin)
 * with a local equirectangular cosine-corrected projection — zero tile servers, zero
 * CORS/canvas tainting, and razor-sharp vector output in Print → Save as PDF.
 */
export function MapSnapshotSvg({
  field,
  calc = null,
  units = 'imperial',
  showLegend = true,
  className = '',
}: MapSnapshotSvgProps) {
  const rawId = useId();
  const hatchId = `rpas-map-hatch-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const layout = useMemo(
    () => buildLayout(field, calc, units, showLegend),
    [field, calc, units, showLegend],
  );

  const svgClass = `h-auto w-full ${className}`.trim();

  if (!layout.hasContent) {
    return (
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label="Field map snapshot — no geometry drawn yet"
        className={svgClass}
        xmlns="http://www.w3.org/2000/svg"
        data-testid="map-snapshot-svg"
      >
        <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#ffffff" />
        <rect
          x={FRAME_PAD}
          y={FRAME_PAD}
          width={VIEW_W - FRAME_PAD * 2}
          height={VIEW_H - FRAME_PAD * 2}
          rx="8"
          fill="#f8fafc"
          stroke="#cbd5e1"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />
        <text
          x={VIEW_W / 2}
          y={VIEW_H / 2 - 8}
          textAnchor="middle"
          fontSize="15"
          fontWeight="600"
          fill="#64748b"
        >
          No field geometry to display yet
        </text>
        <text
          x={VIEW_W / 2}
          y={VIEW_H / 2 + 16}
          textAnchor="middle"
          fontSize="12"
          fill="#94a3b8"
        >
          Draw a field boundary and management zones on the Field Map to populate this vector
          snapshot.
        </text>
      </svg>
    );
  }

  const { map, legend, boundaryD, zones, obstacles, staging, scaleBar } = layout;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      role="img"
      aria-label={
        field ? `Field map snapshot for ${field.name}` : 'Field map snapshot'
      }
      className={svgClass}
      xmlns="http://www.w3.org/2000/svg"
      data-testid="map-snapshot-svg"
    >
      <defs>
        <pattern
          id={hatchId}
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="8" height="8" fill="#fee2e2" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="#dc2626" strokeWidth="2" />
        </pattern>
      </defs>

      {/* Sheet background + map frame */}
      <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#ffffff" />
      <rect
        x={map.x}
        y={map.y}
        width={map.w}
        height={map.h}
        rx="6"
        fill="#f8fafc"
        stroke="#cbd5e1"
        strokeWidth="1"
      />

      {/* Field boundary */}
      {boundaryD && (
        <path
          d={boundaryD}
          fill="#22c55e"
          fillOpacity="0.14"
          fillRule="evenodd"
          stroke="#16a34a"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      )}

      {/* Management zones */}
      {zones.map((zone) => (
        <path
          key={`zone-fill-${zone.id}`}
          d={zone.d}
          fill={zone.color}
          fillOpacity="0.34"
          fillRule="evenodd"
          stroke={zone.color}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      ))}

      {/* Obstacles (red hatched) */}
      {obstacles.map((obstacle) => (
        <path
          key={`obstacle-${obstacle.id}`}
          d={obstacle.d}
          fill={`url(#${hatchId})`}
          fillRule="evenodd"
          stroke="#b91c1c"
          strokeWidth="1.6"
          strokeDasharray="5 3"
          strokeLinejoin="round"
        >
          <title>{obstacle.name}</title>
        </path>
      ))}

      {/* Zone labels */}
      {zones.map((zone) => (
        <text
          key={`zone-label-${zone.id}`}
          x={zone.labelX}
          y={zone.labelY}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="700"
          fill="#0f172a"
          stroke="#ffffff"
          strokeWidth="3"
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {zone.labelLines.map((line, index) => (
            <tspan
              key={`${zone.id}-line-${index}`}
              x={zone.labelX}
              dy={index === 0 ? 0 : 12}
              fontSize={index === 0 ? 10.5 : 9.5}
              fontWeight={index === 0 ? 700 : 500}
            >
              {line}
            </tspan>
          ))}
        </text>
      ))}

      {/* Staging / launch pin */}
      {staging && (
        <g transform={`translate(${staging.x.toFixed(1)}, ${staging.y.toFixed(1)})`}>
          <ellipse cx="0" cy="0.5" rx="5.5" ry="2" fill="#0f172a" fillOpacity="0.2" />
          <path
            d="M0 0 C-3.5 -6 -8 -10 -8 -15 A8 8 0 1 1 8 -15 C8 -10 3.5 -6 0 0 Z"
            fill="#f59e0b"
            stroke="#0f172a"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="-15" r="3.2" fill="#0f172a" />
          <text
            x="0"
            y="13"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="700"
            fill="#0f172a"
            stroke="#ffffff"
            strokeWidth="3"
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            {truncateLabel(staging.label, 18)}
          </text>
        </g>
      )}

      {/* North arrow */}
      <g transform={`translate(${map.x + map.w - 30}, ${map.y + 12})`}>
        <rect
          x="-16"
          y="-4"
          width="32"
          height="48"
          rx="5"
          fill="#ffffff"
          fillOpacity="0.88"
          stroke="#cbd5e1"
        />
        <text
          x="0"
          y="8"
          textAnchor="middle"
          fontSize="10"
          fontWeight="700"
          fill="#0f172a"
        >
          N
        </text>
        <path d="M0 12 L7 32 L0 27 L-7 32 Z" fill="#0f172a" />
      </g>

      {/* Scale bar */}
      {scaleBar && (
        <g transform={`translate(${scaleBar.x.toFixed(1)}, ${scaleBar.y.toFixed(1)})`}>
          <rect
            x="-6"
            y="-20"
            width={Math.max(scaleBar.width + 12, 64)}
            height="34"
            rx="4"
            fill="#ffffff"
            fillOpacity="0.88"
            stroke="#cbd5e1"
          />
          <line x1="0" y1="6" x2={scaleBar.width} y2="6" stroke="#0f172a" strokeWidth="2" />
          <line x1="0" y1="0" x2="0" y2="11" stroke="#0f172a" strokeWidth="2" />
          <line
            x1={scaleBar.width}
            y1="0"
            x2={scaleBar.width}
            y2="11"
            stroke="#0f172a"
            strokeWidth="2"
          />
          <line
            x1={scaleBar.width / 2}
            y1="3"
            x2={scaleBar.width / 2}
            y2="9"
            stroke="#0f172a"
            strokeWidth="1.2"
          />
          <text
            x={scaleBar.width / 2}
            y="-4"
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="#0f172a"
          >
            {scaleBar.label}
          </text>
        </g>
      )}

      {/* Legend panel */}
      {legend && (
        <g>
          <rect
            x={legend.x}
            y={legend.y}
            width={legend.w}
            height={legend.h}
            rx="6"
            fill="#ffffff"
            stroke="#cbd5e1"
          />
          <text
            x={legend.x + 12}
            y={legend.y + 22}
            fontSize="10"
            fontWeight="700"
            letterSpacing="1.2"
            fill="#475569"
          >
            LEGEND
          </text>
          <line
            x1={legend.x + 12}
            y1={legend.y + 29}
            x2={legend.x + legend.w - 12}
            y2={legend.y + 29}
            stroke="#e2e8f0"
          />

          {layout.legendEntries.map((entry, index) => {
            const rowY = legend.y + 46 + index * 21;
            return (
              <g
                key={`legend-${entry.kind}-${index}`}
                transform={`translate(${legend.x + 12}, ${rowY})`}
              >
                {entry.kind === 'boundary' && (
                  <rect
                    x="0"
                    y="-9"
                    width="18"
                    height="10"
                    fill="#22c55e"
                    fillOpacity="0.2"
                    stroke="#16a34a"
                    strokeWidth="1.6"
                  />
                )}
                {entry.kind === 'zone' && (
                  <rect
                    x="0"
                    y="-9"
                    width="18"
                    height="10"
                    fill={entry.color ?? '#3b82f6'}
                    fillOpacity="0.42"
                    stroke={entry.color ?? '#3b82f6'}
                    strokeWidth="1.2"
                  />
                )}
                {entry.kind === 'obstacle' && (
                  <rect
                    x="0"
                    y="-9"
                    width="18"
                    height="10"
                    fill={`url(#${hatchId})`}
                    stroke="#b91c1c"
                    strokeWidth="1.2"
                    strokeDasharray="3 2"
                  />
                )}
                {entry.kind === 'staging' && (
                  <g transform="translate(9, 0)">
                    <path
                      d="M0 2 C-2 -1.5 -4.5 -3.5 -4.5 -6 A4.5 4.5 0 1 1 4.5 -6 C4.5 -3.5 2 -1.5 0 2 Z"
                      fill="#f59e0b"
                      stroke="#0f172a"
                      strokeWidth="1"
                    />
                  </g>
                )}
                <text x="24" y="0" fontSize="10.5" fill="#1e293b">
                  {truncateLabel(entry.label, 27)}
                </text>
              </g>
            );
          })}

          {layout.extraZoneCount > 0 && (
            <text
              x={legend.x + 36}
              y={legend.y + 46 + layout.legendEntries.length * 21}
              fontSize="10"
              fontStyle="italic"
              fill="#64748b"
            >
              +{layout.extraZoneCount} more zone{layout.extraZoneCount === 1 ? '' : 's'}
            </text>
          )}

          <line
            x1={legend.x + 12}
            y1={legend.y + legend.h - 66}
            x2={legend.x + legend.w - 12}
            y2={legend.y + legend.h - 66}
            stroke="#e2e8f0"
          />
          <text
            x={legend.x + 12}
            y={legend.y + legend.h - 48}
            fontSize="10.5"
            fontWeight="700"
            fill="#0f172a"
          >
            {truncateLabel(field?.name ?? 'Field', 28)}
          </text>
          <text
            x={legend.x + 12}
            y={legend.y + legend.h - 33}
            fontSize="9.5"
            fill="#475569"
          >
            {field
              ? `Gross ${formatArea(field.grossAreaAcres, units, 0)} · Net ${formatArea(
                  field.netTreatableAcres,
                  units,
                  0,
                )}`
              : ''}
          </text>
          <text
            x={legend.x + 12}
            y={legend.y + legend.h - 18}
            fontSize="9"
            fill="#94a3b8"
          >
            WGS84 · equirectangular (cos φ) · not for navigation
          </text>
        </g>
      )}
    </svg>
  );
}

export default MapSnapshotSvg;
