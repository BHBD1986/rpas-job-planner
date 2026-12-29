import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '@geoman-io/leaflet-geoman-free';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';
import type { Feature, FeatureCollection, GeoJsonObject, Position } from 'geojson';
import type { FieldRecord, GeoPolygon, ObstacleKind, StagingPoint } from '../../types';
import type { ImportedLayer } from '../../types/layers';
import type { BasemapId, MapTool } from './DrawingToolbar';
import { OverlayCanvasLayer } from './OverlayCanvasLayer';

export interface MapFocusRequest {
  id: number;
  lat: number;
  lon: number;
  zoom?: number;
  /** [south, west, north, east] bounds in WGS84 degrees. */
  bbox?: [number, number, number, number];
}

export type GeometryTarget =
  | { kind: 'boundary' }
  | { kind: 'obstacle'; id: string }
  | { kind: 'zone'; id: string }
  | { kind: 'staging' };

export type CreatedShapeKind = 'boundary' | 'obstacle' | 'zone';

export interface FieldMapProps {
  field: FieldRecord | null;
  tool?: MapTool;
  basemap?: BasemapId;
  obstacleKind?: ObstacleKind;
  zoneColor?: string;
  focusRequest?: MapFocusRequest | null;
  /** Imported vector/image-overlay layers rendered with the shared L.canvas() renderer. */
  overlayLayers?: readonly ImportedLayer[];
  onToolChange?: (tool: MapTool) => void;
  onCreatePolygon?: (kind: CreatedShapeKind, geometry: GeoPolygon) => void;
  onStagingChange?: (point: StagingPoint) => void;
  onUpdateGeometry?: (target: GeometryTarget, geometry: GeoPolygon) => void;
  onDeleteFeature?: (target: GeometryTarget) => void;
  onNotice?: (message: string) => void;
  className?: string;
}

export interface BasemapLayerConfig {
  url: string;
  attribution: string;
  maxZoom: number;
  subdomains?: string;
}

export const BASEMAP_LAYERS: Record<BasemapId, BasemapLayerConfig> = {
  esri: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    maxZoom: 19,
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  topo: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    subdomains: 'abc',
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="http://viewfinderpanoramas.org">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    maxZoom: 17,
  },
};

const OBSTACLE_HATCH_ID = 'rpas-obstacle-hatch';

const BOUNDARY_STYLE: L.PathOptions = {
  color: '#16a34a',
  weight: 3,
  fillColor: '#22c55e',
  fillOpacity: 0.12,
};

const OBSTACLE_STYLE: L.PathOptions = {
  color: '#b91c1c',
  weight: 2,
  dashArray: '5 4',
  fillColor: `url(#${OBSTACLE_HATCH_ID})`,
  fillOpacity: 1,
};

function zoneStyle(color: string): L.PathOptions {
  return {
    color,
    weight: 2,
    fillColor: color,
    fillOpacity: 0.28,
  };
}

const STAGING_ICON_HTML = `
<div style="display:flex;align-items:center;justify-content:center;width:38px;height:46px;filter:drop-shadow(0 2px 3px rgba(15,23,42,0.45));">
  <svg xmlns="http://www.w3.org/2000/svg" width="38" height="46" viewBox="0 0 38 46" aria-hidden="true">
    <path d="M19 1.5C10.7 1.5 4 8.2 4 16.5c0 10.6 15 27.5 15 27.5s15-16.9 15-27.5C34 8.2 27.3 1.5 19 1.5z" fill="#0f172a" stroke="#f59e0b" stroke-width="2.5"/>
    <circle cx="19" cy="16.5" r="10" fill="#f59e0b"/>
    <rect x="10.5" y="12" width="9" height="7" rx="1.2" fill="#0f172a"/>
    <path d="M20.3 13.6h3.6l2.6 2.6v2.8h-6.2z" fill="#0f172a"/>
    <circle cx="13" cy="20.2" r="1.8" fill="#0f172a"/>
    <circle cx="23.4" cy="20.2" r="1.8" fill="#0f172a"/>
  </svg>
</div>`;

function createStagingDivIcon(): L.DivIcon {
  return L.divIcon({
    className: 'rpas-staging-pin',
    html: STAGING_ICON_HTML,
    iconSize: [38, 46],
    iconAnchor: [19, 44],
    tooltipAnchor: [0, -40],
  });
}

function createObstacleHatchSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.width = '0';
  svg.style.height = '0';
  svg.style.overflow = 'hidden';

  const defs = document.createElementNS(ns, 'defs');
  const pattern = document.createElementNS(ns, 'pattern');
  pattern.setAttribute('id', OBSTACLE_HATCH_ID);
  pattern.setAttribute('width', '8');
  pattern.setAttribute('height', '8');
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  pattern.setAttribute('patternTransform', 'rotate(45)');

  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', '8');
  bg.setAttribute('height', '8');
  bg.setAttribute('fill', 'rgba(239, 68, 68, 0.18)');

  const line = document.createElementNS(ns, 'line');
  line.setAttribute('x1', '0');
  line.setAttribute('y1', '0');
  line.setAttribute('x2', '0');
  line.setAttribute('y2', '8');
  line.setAttribute('stroke', '#dc2626');
  line.setAttribute('stroke-width', '2');

  pattern.appendChild(bg);
  pattern.appendChild(line);
  defs.appendChild(pattern);
  svg.appendChild(defs);
  return svg;
}

function geometryFromLayer(layer: L.Layer): GeoPolygon | null {
  try {
    const candidate = layer as unknown as {
      toGeoJSON?: () => GeoJsonObject | FeatureCollection;
    };
    const raw = candidate.toGeoJSON?.();
    if (!raw) return null;

    if (raw.type === 'Feature') {
      const feature = raw as Feature;
      const geometry = feature.geometry;
      if (
        geometry &&
        (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon')
      ) {
        return {
          type: 'Feature',
          properties: {},
          geometry,
        };
      }
      return null;
    }

    if (raw.type === 'FeatureCollection') {
      const collection = raw as FeatureCollection;
      const polygons: Position[][][] = [];
      for (const feature of collection.features) {
        const geometry = feature.geometry;
        if (!geometry) continue;
        if (geometry.type === 'Polygon') {
          polygons.push(geometry.coordinates);
        } else if (geometry.type === 'MultiPolygon') {
          polygons.push(...geometry.coordinates);
        }
      }
      if (polygons.length === 0) return null;
      if (polygons.length === 1) {
        return {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: polygons[0]! },
        };
      }
      return {
        type: 'Feature',
        properties: {},
        geometry: { type: 'MultiPolygon', coordinates: polygons },
      };
    }
  } catch {
    return null;
  }
  return null;
}

function coordinatesEqual(a: unknown, b: unknown, tolerance = 1e-9): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= tolerance;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!coordinatesEqual(a[i], b[i], tolerance)) return false;
    }
    return true;
  }
  return a === b;
}

function createPolygonLayer(geom: GeoPolygon, style: L.PathOptions): L.Layer {
  const geoLayer = L.geoJSON(geom, { style: () => ({ ...style }) });
  const children = geoLayer.getLayers();
  if (children.length === 1) {
    const child = children[0]!;
    geoLayer.removeLayer(child);
    return child;
  }
  return geoLayer;
}

function applyLayerStyle(layer: L.Layer, style: L.PathOptions): void {
  if (layer instanceof L.Path) {
    layer.setStyle(style);
    return;
  }
  if (layer instanceof L.LayerGroup) {
    layer.eachLayer((child) => {
      if (child instanceof L.Path) child.setStyle(style);
    });
  }
}

function applyLayerTooltip(layer: L.Layer, text: string, offsetY = 0): void {
  const target = layer as L.Layer & {
    bindTooltip?: (content: string, options?: L.TooltipOptions) => unknown;
    unbindTooltip?: () => unknown;
  };
  if (typeof target.bindTooltip !== 'function') return;
  try {
    target.unbindTooltip?.();
    target.bindTooltip(text, {
      sticky: true,
      direction: 'top',
      offset: [0, offsetY],
      className: 'text-xs',
    });
  } catch {
    // Tooltip is a convenience; ignore malformed layers
  }
}

interface LayerEntry {
  key: string;
  layer: L.Layer;
  kind: 'polygon' | 'marker';
  target: GeometryTarget;
  geometry: GeoPolygon | null;
  styleKey: string;
  tooltip: string;
}

interface DesiredPolygon {
  kind: 'polygon';
  target: GeometryTarget;
  geometry: GeoPolygon;
  style: L.PathOptions;
  tooltip: string;
}

interface DesiredMarker {
  kind: 'marker';
  target: GeometryTarget;
  latlng: [number, number];
  tooltip: string;
}

type DesiredEntry = DesiredPolygon | DesiredMarker;

function isSamePolygon(a: GeoPolygon, b: GeoPolygon): boolean {
  return (
    a.geometry.type === b.geometry.type &&
    coordinatesEqual(a.geometry.coordinates, b.geometry.coordinates)
  );
}

export function FieldMap({
  field,
  tool = 'select',
  basemap = 'esri',
  obstacleKind = 'slough',
  zoneColor = '#3b82f6',
  focusRequest = null,
  overlayLayers = [],
  onToolChange,
  onCreatePolygon,
  onStagingChange,
  onUpdateGeometry,
  onDeleteFeature,
  onNotice,
  className = '',
}: FieldMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [mapReady, setMapReady] = useState<L.Map | null>(null);
  const basemapRef = useRef<L.TileLayer | null>(null);
  const registryRef = useRef<Map<string, LayerEntry>>(new Map());
  const lastCommittedRef = useRef<Map<string, string>>(new Map());
  const currentFieldIdRef = useRef<string | null>(null);
  const lastFittedRef = useRef<string | null>(null);

  const fieldRef = useRef<FieldRecord | null>(field);
  const toolRef = useRef<MapTool>(tool);
  const zoneColorRef = useRef<string>(zoneColor);
  const callbacksRef = useRef({
    onToolChange,
    onCreatePolygon,
    onStagingChange,
    onUpdateGeometry,
    onDeleteFeature,
    onNotice,
  });

  fieldRef.current = field;
  toolRef.current = tool;
  zoneColorRef.current = zoneColor;
  callbacksRef.current = {
    onToolChange,
    onCreatePolygon,
    onStagingChange,
    onUpdateGeometry,
    onDeleteFeature,
    onNotice,
  };

  // -------------------------------------------------------------------------
  // Map lifecycle: create map, attach listeners, clean up completely on unmount
  // -------------------------------------------------------------------------
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: L.Map;
    try {
      map = L.map(container, {
        center: [52.6, -106.4],
        zoom: 5,
        minZoom: 3,
        maxZoom: 20,
        zoomControl: true,
        attributionControl: true,
        worldCopyJump: true,
        preferCanvas: false,
      });
    } catch {
      return;
    }
    mapRef.current = map;
    setMapReady(map);

    // Inline SVG <pattern> used for the red hatched obstacle fill.
    const hatchSvg = createObstacleHatchSvg();
    container.appendChild(hatchSvg);

    try {
      map.pm?.setGlobalOptions({
        allowSelfIntersection: false,
        continueDrawing: false,
        finishOnEnter: true,
      });
    } catch {
      // Geoman options are best-effort
    }

    const handleCreate = (event: L.LeafletEvent) => {
      const payload = event as unknown as { layer?: L.Layer };
      const layer = payload.layer;
      const activeTool = toolRef.current;
      const currentField = fieldRef.current;
      try {
        if (layer) {
          if (activeTool === 'staging' && layer instanceof L.Marker) {
            const latlng = layer.getLatLng();
            map.removeLayer(layer);
            if (currentField) {
              callbacksRef.current.onStagingChange?.({
                lat: latlng.lat,
                lon: latlng.lng,
                label: currentField.stagingPoint?.label || 'Staging / launch point',
              });
            }
          } else if (
            activeTool === 'boundary' ||
            activeTool === 'obstacle' ||
            activeTool === 'zone'
          ) {
            const geometry = geometryFromLayer(layer);
            map.removeLayer(layer);
            if (geometry && currentField) {
              callbacksRef.current.onCreatePolygon?.(activeTool, geometry);
            }
          } else {
            map.removeLayer(layer);
          }
        }
      } catch {
        callbacksRef.current.onNotice?.('Could not read the drawn shape. Please try again.');
      } finally {
        try {
          if (map.pm?.globalDrawModeEnabled()) map.pm.disableDraw();
        } catch {
          // ignore
        }
        callbacksRef.current.onToolChange?.('select');
      }
    };

    map.on('pm:create', handleCreate as (event: L.LeafletEvent) => void);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        try {
          map.invalidateSize();
        } catch {
          // ignore
        }
      });
      resizeObserver.observe(container);
    }
    const initialResizeTimer = window.setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {
        // ignore
      }
    }, 60);

    return () => {
      window.clearTimeout(initialResizeTimer);
      resizeObserver?.disconnect();
      try {
        map.off('pm:create', handleCreate as (event: L.LeafletEvent) => void);
      } catch {
        // ignore
      }
      try {
        if (map.pm?.globalDrawModeEnabled()) map.pm.disableDraw();
        if (map.pm?.globalRemovalModeEnabled()) map.pm.disableGlobalRemovalMode();
      } catch {
        // ignore
      }
      registryRef.current.forEach((entry) => {
        try {
          entry.layer.off();
          map.removeLayer(entry.layer);
        } catch {
          // ignore
        }
      });
      registryRef.current.clear();
      try {
        if (map.pm?.globalEditModeEnabled()) map.pm.disableGlobalEditMode();
      } catch {
        // ignore
      }
      if (basemapRef.current) {
        try {
          map.removeLayer(basemapRef.current);
        } catch {
          // ignore
        }
        basemapRef.current = null;
      }
      try {
        map.off();
        map.remove();
      } catch {
        // ignore
      }
      if (hatchSvg.parentNode) hatchSvg.parentNode.removeChild(hatchSvg);
      mapRef.current = null;
      setMapReady(null);
      lastCommittedRef.current.clear();
      currentFieldIdRef.current = null;
      lastFittedRef.current = null;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Basemap tile layer (default Esri World Imagery) + visible attribution
  // -------------------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const config = BASEMAP_LAYERS[basemap] ?? BASEMAP_LAYERS.esri;

    if (basemapRef.current) {
      try {
        map.removeLayer(basemapRef.current);
      } catch {
        // ignore
      }
      basemapRef.current = null;
    }

    const tileLayer = L.tileLayer(config.url, {
      attribution: config.attribution,
      maxZoom: config.maxZoom,
      subdomains: config.subdomains ?? 'abc',
    });
    tileLayer.addTo(map);
    tileLayer.bringToBack();
    basemapRef.current = tileLayer;
  }, [basemap]);

  // -------------------------------------------------------------------------
  // DLS / town / lat-lon jump requests
  // -------------------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusRequest) return;
    try {
      if (focusRequest.bbox) {
        const [south, west, north, east] = focusRequest.bbox;
        if (
          Number.isFinite(south) &&
          Number.isFinite(west) &&
          Number.isFinite(north) &&
          Number.isFinite(east) &&
          south < north &&
          west < east
        ) {
          const bounds = L.latLngBounds([south, west], [north, east]);
          map.fitBounds(bounds, {
            padding: [24, 24],
            maxZoom: focusRequest.zoom ?? 17,
            animate: true,
          });
          return;
        }
      }
      map.setView([focusRequest.lat, focusRequest.lon], focusRequest.zoom ?? 15, {
        animate: true,
      });
    } catch {
      // ignore navigation errors
    }
  }, [focusRequest]);

  // Fit the view when a field with a boundary first becomes active.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const fieldId = field?.id ?? null;
    const boundary = field?.boundary ?? null;
    if (!fieldId || !boundary) {
      lastFittedRef.current = null;
      return;
    }
    if (lastFittedRef.current === fieldId) return;
    lastFittedRef.current = fieldId;
    try {
      const bounds = L.geoJSON(boundary).getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.15), { maxZoom: 17, animate: true });
      }
    } catch {
      // ignore fit errors
    }
  }, [field?.id, field?.boundary]);

  // -------------------------------------------------------------------------
  // Sync field geometry, obstacles, zones, and staging pin to Leaflet layers
  // -------------------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const registry = registryRef.current;

    if (field && currentFieldIdRef.current !== field.id) {
      currentFieldIdRef.current = field.id;
      lastCommittedRef.current.clear();
    }

    const desired = new Map<string, DesiredEntry>();

    if (field) {
      if (field.boundary) {
        desired.set('boundary', {
          kind: 'polygon',
          target: { kind: 'boundary' },
          geometry: field.boundary,
          style: BOUNDARY_STYLE,
          tooltip: `Field boundary${field.name ? ` — ${field.name}` : ''}`,
        });
      }

      for (const obstacle of field.obstacles) {
        desired.set(`obstacle:${obstacle.id}`, {
          kind: 'polygon',
          target: { kind: 'obstacle', id: obstacle.id },
          geometry: obstacle.geometry,
          style: OBSTACLE_STYLE,
          tooltip: `${obstacle.name} (${obstacle.kind}) — ${obstacle.areaAcres.toFixed(1)} ac`,
        });
      }

      for (const zone of field.zones) {
        desired.set(`zone:${zone.id}`, {
          kind: 'polygon',
          target: { kind: 'zone', id: zone.id },
          geometry: zone.geometry,
          style: zoneStyle(zone.color),
          tooltip: `${zone.name} — ${zone.netAreaAcres.toFixed(1)} ac`,
        });
      }

      if (field.stagingPoint) {
        desired.set('staging', {
          kind: 'marker',
          target: { kind: 'staging' },
          latlng: [field.stagingPoint.lat, field.stagingPoint.lon],
          tooltip: field.stagingPoint.label || 'Staging / launch point',
        });
      }
    }

    // Remove stale layers
    for (const [key, entry] of Array.from(registry.entries())) {
      if (!desired.has(key)) {
        try {
          map.removeLayer(entry.layer);
        } catch {
          // ignore
        }
        registry.delete(key);
        lastCommittedRef.current.delete(key);
      }
    }

    const handleLayerEdit = (key: string, entry: LayerEntry) => {
      const geometry = geometryFromLayer(entry.layer);
      if (!geometry) return;
      const geometryKey = JSON.stringify(geometry.geometry.coordinates);
      if (lastCommittedRef.current.get(key) === geometryKey) return;
      lastCommittedRef.current.set(key, geometryKey);
      entry.geometry = geometry;
      callbacksRef.current.onUpdateGeometry?.(entry.target, geometry);
    };

    // Add or update desired layers
    for (const [key, want] of desired) {
      const existing = registry.get(key);

      if (want.kind === 'marker') {
        if (existing && existing.kind === 'marker') {
          const marker = existing.layer as L.Marker;
          const current = marker.getLatLng();
          if (
            Math.abs(current.lat - want.latlng[0]) > 1e-9 ||
            Math.abs(current.lng - want.latlng[1]) > 1e-9
          ) {
            marker.setLatLng(want.latlng);
          }
          if (existing.tooltip !== want.tooltip) {
            applyLayerTooltip(marker, want.tooltip, -40);
            existing.tooltip = want.tooltip;
          }
          existing.target = want.target;
          continue;
        }
        if (existing) {
          try {
            map.removeLayer(existing.layer);
          } catch {
            // ignore
          }
          registry.delete(key);
        }

        const marker = L.marker(want.latlng, {
          icon: createStagingDivIcon(),
          draggable: true,
          autoPan: true,
          zIndexOffset: 1000,
          pmIgnore: true,
        });
        marker.addTo(map);
        applyLayerTooltip(marker, want.tooltip, -40);
        marker.on('dragend', () => {
          const latlng = marker.getLatLng();
          const label =
            fieldRef.current?.stagingPoint?.label || 'Staging / launch point';
          callbacksRef.current.onStagingChange?.({
            lat: latlng.lat,
            lon: latlng.lng,
            label,
          });
        });
        marker.on('click', () => {
          if (toolRef.current === 'delete') {
            callbacksRef.current.onDeleteFeature?.({ kind: 'staging' });
          }
        });
        const dragging = (marker as unknown as { dragging?: L.Handler }).dragging;
        try {
          if (dragging) {
            if (toolRef.current === 'select') dragging.enable();
            else dragging.disable();
          }
        } catch {
          // ignore drag handler state errors
        }

        registry.set(key, {
          key,
          layer: marker,
          kind: 'marker',
          target: want.target,
          geometry: null,
          styleKey: 'marker',
          tooltip: want.tooltip,
        });
        continue;
      }

      const styleKey = JSON.stringify(want.style);

      if (existing && existing.kind === 'polygon' && existing.geometry) {
        const currentGeometry = geometryFromLayer(existing.layer);
        if (currentGeometry && isSamePolygon(currentGeometry, want.geometry)) {
          existing.geometry = want.geometry;
          existing.target = want.target;
          lastCommittedRef.current.set(
            key,
            JSON.stringify(want.geometry.geometry.coordinates)
          );
          if (existing.styleKey !== styleKey) {
            applyLayerStyle(existing.layer, want.style);
            existing.styleKey = styleKey;
          }
          if (existing.tooltip !== want.tooltip) {
            applyLayerTooltip(existing.layer, want.tooltip);
            existing.tooltip = want.tooltip;
          }
          continue;
        }
        try {
          map.removeLayer(existing.layer);
        } catch {
          // ignore
        }
        registry.delete(key);
      } else if (existing) {
        try {
          map.removeLayer(existing.layer);
        } catch {
          // ignore
        }
        registry.delete(key);
      }

      const layer = createPolygonLayer(want.geometry, want.style);
      layer.addTo(map);
      applyLayerTooltip(layer, want.tooltip);

      const entry: LayerEntry = {
        key,
        layer,
        kind: 'polygon',
        target: want.target,
        geometry: want.geometry,
        styleKey,
        tooltip: want.tooltip,
      };

      const onEdit = () => handleLayerEdit(key, entry);
      layer.on('pm:edit', onEdit);
      layer.on('pm:update', onEdit);
      layer.on('pm:dragend', onEdit);
      layer.on('pm:markerdragend', onEdit);
      layer.on('pm:remove', () => {
        callbacksRef.current.onDeleteFeature?.(want.target);
      });

      registry.set(key, entry);
      lastCommittedRef.current.set(
        key,
        JSON.stringify(want.geometry.geometry.coordinates)
      );
    }
  }, [field]);

  // -------------------------------------------------------------------------
  // Leaflet-Geoman mode state: Select/Edit, draw modes, staging pin, Delete
  // -------------------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.pm) return;
    const pm = map.pm;

    // Toggle staging pin dragging based on the active tool
    const stagingEntry = registryRef.current.get('staging');
    if (stagingEntry && stagingEntry.kind === 'marker') {
      const dragging = (stagingEntry.layer as L.Marker as unknown as {
        dragging?: L.Handler;
      }).dragging;
      try {
        if (dragging) {
          if (tool === 'select') dragging.enable();
          else dragging.disable();
        }
      } catch {
        // ignore
      }
    }

    try {
      if (pm.globalDrawModeEnabled()) pm.disableDraw();
    } catch {
      // ignore
    }
    try {
      if (pm.globalEditModeEnabled()) pm.disableGlobalEditMode();
    } catch {
      // ignore
    }
    try {
      if (pm.globalRemovalModeEnabled()) pm.disableGlobalRemovalMode();
    } catch {
      // ignore
    }

    if (!fieldRef.current) return;

    try {
      if (tool === 'select') {
        pm.enableGlobalEditMode({ allowSelfIntersection: false });
      } else if (tool === 'boundary') {
        pm.enableDraw('Polygon', {
          allowSelfIntersection: false,
          continueDrawing: false,
          pathOptions: BOUNDARY_STYLE,
          templineStyle: { color: '#16a34a' },
          hintlineStyle: { color: '#16a34a', dashArray: '5,5' },
        });
      } else if (tool === 'obstacle') {
        pm.enableDraw('Polygon', {
          allowSelfIntersection: false,
          continueDrawing: false,
          pathOptions: {
            ...OBSTACLE_STYLE,
            fillColor: '#ef4444',
            fillOpacity: 0.3,
          },
          templineStyle: { color: '#dc2626' },
          hintlineStyle: { color: '#dc2626', dashArray: '5,5' },
        });
      } else if (tool === 'zone') {
        const color = zoneColorRef.current;
        pm.enableDraw('Polygon', {
          allowSelfIntersection: false,
          continueDrawing: false,
          pathOptions: { color, weight: 2, fillColor: color, fillOpacity: 0.3 },
          templineStyle: { color },
          hintlineStyle: { color, dashArray: '5,5' },
        });
      } else if (tool === 'staging') {
        pm.enableDraw('Marker', {
          continueDrawing: false,
          markerStyle: { icon: createStagingDivIcon(), draggable: false },
        });
      } else if (tool === 'delete') {
        pm.enableGlobalRemovalMode();
      }
    } catch {
      callbacksRef.current.onNotice?.('Drawing mode could not be started. Try reloading the map.');
    }
  }, [tool, zoneColor]);

  return (
    <>
      <div
        ref={containerRef}
        className={`relative z-0 h-[420px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-[520px] lg:h-[600px] ${className}`.trim()}
        role="application"
        aria-label="Prairie field map"
        data-testid="field-map"
      />
      {mapReady && <OverlayCanvasLayer map={mapReady} layers={overlayLayers} />}
    </>
  );
}

export default FieldMap;
