import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import type {
  ColorScaleId,
  ImageOverlayPlacement,
  ImportedLayer,
  LayerFormat,
  LayerRole,
  LayerStats,
} from '../../types/layers';
import { computePropertyStats } from '../../gis/importers/statsHelper';

const COLOR_SCALE_STOPS: Record<ColorScaleId, readonly string[]> = {
  ryg: ['#b91c1c', '#ef4444', '#facc15', '#84cc16', '#15803d'],
  blue_orange: ['#1d4ed8', '#60a5fa', '#f1f5f9', '#fb923c', '#c2410c'],
  viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
};

export const COLOR_SCALE_OPTIONS: ReadonlyArray<{ value: ColorScaleId; label: string }> = [
  { value: 'ryg', label: 'Red → Yellow → Green' },
  { value: 'blue_orange', label: 'Blue → Orange' },
  { value: 'viridis', label: 'Viridis' },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [128, 128, 128];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/** Interpolate a heat color (0 = low, 1 = high) for the selected ramp. */
export function colorForValue(scale: ColorScaleId, t: number): string {
  const stops = COLOR_SCALE_STOPS[scale] ?? COLOR_SCALE_STOPS.ryg;
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const scaled = clamped * (stops.length - 1);
  const lower = Math.floor(scaled);
  const upper = Math.min(stops.length - 1, lower + 1);
  const frac = scaled - lower;
  const a = hexToRgb(stops[lower] ?? '#facc15');
  const b = hexToRgb(stops[upper] ?? '#facc15');
  const r = Math.round(a[0] + (b[0] - a[0]) * frac);
  const g = Math.round(a[1] + (b[1] - a[1]) * frac);
  const bl = Math.round(a[2] + (b[2] - a[2]) * frac);
  return `rgb(${r}, ${g}, ${bl})`;
}

/** CSS linear-gradient string for legend swatches. */
export function colorScaleGradientCss(scale: ColorScaleId): string {
  const stops = COLOR_SCALE_STOPS[scale] ?? COLOR_SCALE_STOPS.ryg;
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

function readNumeric(
  props: Feature['properties'] | null | undefined,
  key: string | undefined,
): number | null {
  if (!props || !key) return null;
  const raw = props[key];
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : NaN;
  return Number.isFinite(n) ? n : null;
}

function fallbackColor(role: LayerRole): string {
  switch (role) {
    case 'boundary':
      return '#16a34a';
    case 'prescription':
      return '#f59e0b';
    case 'yield':
      return '#facc15';
    case 'ndvi':
      return '#22c55e';
    case 'soil':
      return '#f97316';
    default:
      return '#38bdf8';
  }
}

function toLatLng(pos: Position): [number, number] | null {
  const lon = pos[0];
  const lat = pos[1];
  if (
    typeof lon !== 'number' ||
    typeof lat !== 'number' ||
    !Number.isFinite(lon) ||
    !Number.isFinite(lat)
  ) {
    return null;
  }
  return [lat, lon];
}

function toLatLngs(positions: Position[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const pos of positions) {
    const ll = toLatLng(pos);
    if (ll) out.push(ll);
  }
  return out;
}

function toRings(coordinates: Position[][]): Array<Array<[number, number]>> {
  const rings: Array<Array<[number, number]>> = [];
  for (const ring of coordinates) {
    const converted = toLatLngs(ring);
    if (converted.length >= 3) rings.push(converted);
  }
  return rings;
}

interface BaseOpacity {
  stroke: number;
  fill: number;
}

interface PaintContext {
  valueProperty?: string;
  stats?: LayerStats;
  scale: ColorScaleId;
  role: LayerRole;
  opacity: number;
}

function resolveFillColor(
  props: Feature['properties'] | null | undefined,
  ctx: PaintContext,
): string {
  const value = readNumeric(props, ctx.valueProperty);
  if (value !== null && ctx.stats) {
    const span = ctx.stats.max - ctx.stats.min;
    const t = span > 0 ? (value - ctx.stats.min) / span : 0.5;
    return colorForValue(ctx.scale, t);
  }
  return fallbackColor(ctx.role);
}

function appendGeometry(
  geometry: Geometry,
  props: Feature['properties'] | null | undefined,
  ctx: PaintContext,
  renderer: L.Canvas,
  radius: number,
  outLayers: L.Path[],
  outOpacities: BaseOpacity[],
): void {
  const color = resolveFillColor(props, ctx);

  switch (geometry.type) {
    case 'Point': {
      const latlng = toLatLng(geometry.coordinates);
      if (!latlng) return;
      const layer = L.circleMarker(latlng, {
        renderer,
        radius,
        stroke: false,
        weight: 0,
        opacity: 0,
        fillColor: color,
        fillOpacity: 0.9 * ctx.opacity,
        interactive: false,
      });
      outLayers.push(layer);
      outOpacities.push({ stroke: 0, fill: 0.9 });
      return;
    }
    case 'MultiPoint': {
      for (const pos of geometry.coordinates) {
        const latlng = toLatLng(pos);
        if (!latlng) continue;
        const layer = L.circleMarker(latlng, {
          renderer,
          radius,
          stroke: false,
          weight: 0,
          opacity: 0,
          fillColor: color,
          fillOpacity: 0.9 * ctx.opacity,
          interactive: false,
        });
        outLayers.push(layer);
        outOpacities.push({ stroke: 0, fill: 0.9 });
      }
      return;
    }
    case 'LineString': {
      const latlngs = toLatLngs(geometry.coordinates);
      if (latlngs.length < 2) return;
      const layer = L.polyline(latlngs, {
        renderer,
        color,
        weight: 2,
        opacity: 0.9 * ctx.opacity,
        fill: false,
        interactive: false,
      });
      outLayers.push(layer);
      outOpacities.push({ stroke: 0.9, fill: 0 });
      return;
    }
    case 'MultiLineString': {
      for (const line of geometry.coordinates) {
        const latlngs = toLatLngs(line);
        if (latlngs.length < 2) continue;
        const layer = L.polyline(latlngs, {
          renderer,
          color,
          weight: 2,
          opacity: 0.9 * ctx.opacity,
          fill: false,
          interactive: false,
        });
        outLayers.push(layer);
        outOpacities.push({ stroke: 0.9, fill: 0 });
      }
      return;
    }
    case 'Polygon': {
      const rings = toRings(geometry.coordinates);
      if (rings.length === 0) return;
      const fillBase = ctx.role === 'boundary' ? 0.14 : 0.55;
      const layer = L.polygon(rings, {
        renderer,
        color,
        weight: ctx.role === 'boundary' ? 3 : 1.5,
        opacity: 0.9 * ctx.opacity,
        fillColor: color,
        fillOpacity: fillBase * ctx.opacity,
        interactive: false,
      });
      outLayers.push(layer);
      outOpacities.push({ stroke: 0.9, fill: fillBase });
      return;
    }
    case 'MultiPolygon': {
      const fillBase = ctx.role === 'boundary' ? 0.14 : 0.55;
      for (const polygon of geometry.coordinates) {
        const rings = toRings(polygon);
        if (rings.length === 0) continue;
        const layer = L.polygon(rings, {
          renderer,
          color,
          weight: ctx.role === 'boundary' ? 3 : 1.5,
          opacity: 0.9 * ctx.opacity,
          fillColor: color,
          fillOpacity: fillBase * ctx.opacity,
          interactive: false,
        });
        outLayers.push(layer);
        outOpacities.push({ stroke: 0.9, fill: fillBase });
      }
      return;
    }
    case 'GeometryCollection': {
      for (const child of geometry.geometries) {
        appendGeometry(child, props, ctx, renderer, radius, outLayers, outOpacities);
      }
      return;
    }
    default:
      return;
  }
}

function buildVectorPaths(
  fc: FeatureCollection,
  ctx: PaintContext,
  renderer: L.Canvas,
): { layers: L.Path[]; baseOpacities: BaseOpacity[] } {
  const layers: L.Path[] = [];
  const baseOpacities: BaseOpacity[] = [];
  const radius = fc.features.length > 5000 ? 2.5 : fc.features.length > 1000 ? 3.2 : 4.2;

  // Polygons & lines first so point markers always paint on top.
  for (const feature of fc.features) {
    const geometry = feature.geometry;
    if (!geometry) continue;
    if (geometry.type === 'Point' || geometry.type === 'MultiPoint') continue;
    appendGeometry(geometry, feature.properties, ctx, renderer, radius, layers, baseOpacities);
  }
  for (const feature of fc.features) {
    const geometry = feature.geometry;
    if (!geometry) continue;
    if (geometry.type !== 'Point' && geometry.type !== 'MultiPoint') continue;
    appendGeometry(geometry, feature.properties, ctx, renderer, radius, layers, baseOpacities);
  }

  return { layers, baseOpacities };
}

// ---------------------------------------------------------------------------
// Rotatable image overlay (CSS transform rotate around image center)
// ---------------------------------------------------------------------------

const IMAGE_PANE_NAME = 'rpasImageOverlayPane';

interface RotatableImageOverlayOptions {
  dataUrl: string;
  placement: ImageOverlayPlacement;
  opacity: number;
  pane: string;
}

class RotatableImageOverlay extends L.Layer {
  private readonly _rpasOptions: RotatableImageOverlayOptions;
  private _rpasPlacement: ImageOverlayPlacement;
  private _rpasOpacity: number;
  private _rpasContainer: HTMLDivElement | null = null;
  private _rpasImg: HTMLImageElement | null = null;
  private _rpasMap: L.Map | null = null;

  constructor(options: RotatableImageOverlayOptions) {
    super();
    this._rpasOptions = options;
    this._rpasPlacement = options.placement;
    this._rpasOpacity = options.opacity;
  }

  setPlacement(placement: ImageOverlayPlacement, opacity: number): void {
    this._rpasPlacement = placement;
    this._rpasOpacity = opacity;
    this._rpasUpdate();
  }

  onAdd(map: L.Map): this {
    this._rpasMap = map;
    const pane = map.getPane(this._rpasOptions.pane) ?? map.getPane('overlayPane');
    if (!pane) return this;

    const container = L.DomUtil.create('div', 'rpas-image-overlay');
    container.style.position = 'absolute';
    container.style.left = '0';
    container.style.top = '0';
    container.style.pointerEvents = 'none';
    container.style.willChange = 'transform';

    const img = document.createElement('img');
    img.src = this._rpasOptions.dataUrl;
    img.alt = '';
    img.draggable = false;
    img.style.display = 'block';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.pointerEvents = 'none';
    img.style.userSelect = 'none';
    img.style.transformOrigin = 'center center';

    container.appendChild(img);
    pane.appendChild(container);
    this._rpasContainer = container;
    this._rpasImg = img;

    this._rpasUpdate();
    map.on('zoom viewreset move', this._rpasUpdate);
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('zoom viewreset move', this._rpasUpdate);
    if (this._rpasContainer?.parentNode) {
      this._rpasContainer.parentNode.removeChild(this._rpasContainer);
    }
    this._rpasContainer = null;
    this._rpasImg = null;
    this._rpasMap = null;
    return this;
  }

  private _rpasUpdate = (): void => {
    const map = this._rpasMap;
    const container = this._rpasContainer;
    const img = this._rpasImg;
    if (!map || !container || !img) return;

    const p = this._rpasPlacement;
    const centerPoint = map.latLngToLayerPoint(L.latLng(p.centerLat, p.centerLon));
    const metersPerPixel =
      (156543.03392 * Math.cos((p.centerLat * Math.PI) / 180)) / Math.pow(2, map.getZoom());
    const safeMpp = Math.max(Math.abs(metersPerPixel), 1e-6);
    const widthPx = Math.max(1, p.widthM / safeMpp);
    const heightPx = Math.max(1, p.heightM / safeMpp);

    container.style.width = `${widthPx}px`;
    container.style.height = `${heightPx}px`;
    container.style.opacity = String(Math.min(1, Math.max(0, this._rpasOpacity)));
    container.style.transform = `translate3d(${centerPoint.x - widthPx / 2}px, ${
      centerPoint.y - heightPx / 2
    }px, 0)`;
    // Rotate the image around its own center without disturbing positioning.
    img.style.transform = `rotate(${p.rotationDeg}deg)`;
    img.style.transformOrigin = 'center center';
  };
}

// ---------------------------------------------------------------------------
// Registry reconciliation
// ---------------------------------------------------------------------------

interface VectorEntry {
  kind: 'vector';
  layers: L.Path[];
  baseOpacities: BaseOpacity[];
  geojson: FeatureCollection;
  valueProperty?: string;
  colorScale?: ColorScaleId;
  role: LayerRole;
  format: LayerFormat;
  sourceStats?: LayerStats;
  visible: boolean;
  opacity: number;
}

interface ImageEntry {
  kind: 'image';
  overlay: RotatableImageOverlay;
  dataUrl: string;
  visible: boolean;
}

type OverlayEntry = VectorEntry | ImageEntry;

function removeEntry(map: L.Map, group: L.LayerGroup, entry: OverlayEntry): void {
  if (entry.kind === 'vector') {
    for (const layer of entry.layers) {
      try {
        group.removeLayer(layer);
      } catch {
        // Ignore already-removed layers.
      }
    }
  } else {
    try {
      if (map.hasLayer(entry.overlay)) map.removeLayer(entry.overlay);
    } catch {
      // Ignore already-removed overlays.
    }
  }
}

function setVectorVisibility(group: L.LayerGroup, entry: VectorEntry, visible: boolean): void {
  if (entry.visible === visible) return;
  for (const layer of entry.layers) {
    try {
      if (visible) group.addLayer(layer);
      else group.removeLayer(layer);
    } catch {
      // Ignore layer membership errors.
    }
  }
  entry.visible = visible;
}

function applyVectorOpacity(entry: VectorEntry, opacity: number): void {
  if (entry.opacity === opacity) return;
  for (let i = 0; i < entry.layers.length; i += 1) {
    const layer = entry.layers[i];
    const base = entry.baseOpacities[i];
    if (!layer || !base) continue;
    try {
      layer.setStyle({
        opacity: base.stroke * opacity,
        fillOpacity: base.fill * opacity,
      });
    } catch {
      // Ignore style update errors.
    }
  }
  entry.opacity = opacity;
}

function syncVectorLayer(
  map: L.Map,
  group: L.LayerGroup,
  renderer: L.Canvas,
  registry: Map<string, OverlayEntry>,
  layer: ImportedLayer,
): void {
  const geojson = layer.geojson;
  if (!geojson) return;

  const existing = registry.get(layer.id);
  const needsRebuild =
    !existing ||
    existing.kind !== 'vector' ||
    existing.geojson !== geojson ||
    existing.valueProperty !== layer.valueProperty ||
    existing.colorScale !== layer.colorScale ||
    existing.role !== layer.role ||
    existing.format !== layer.format ||
    existing.sourceStats !== layer.stats;

  if (!needsRebuild && existing && existing.kind === 'vector') {
    setVectorVisibility(group, existing, layer.visible);
    applyVectorOpacity(existing, layer.opacity);
    return;
  }

  if (existing) {
    removeEntry(map, group, existing);
    registry.delete(layer.id);
  }

  const stats = layer.stats ?? computePropertyStats(geojson, layer.valueProperty);
  const ctx: PaintContext = {
    valueProperty: layer.valueProperty,
    stats,
    scale: layer.colorScale ?? 'ryg',
    role: layer.role,
    opacity: layer.opacity,
  };
  const built = buildVectorPaths(geojson, ctx, renderer);

  const entry: VectorEntry = {
    kind: 'vector',
    layers: built.layers,
    baseOpacities: built.baseOpacities,
    geojson,
    valueProperty: layer.valueProperty,
    colorScale: layer.colorScale,
    role: layer.role,
    format: layer.format,
    sourceStats: layer.stats,
    visible: false,
    opacity: layer.opacity,
  };
  registry.set(layer.id, entry);
  setVectorVisibility(group, entry, layer.visible);
}

export interface OverlayCanvasLayerProps {
  map: L.Map | null;
  layers: readonly ImportedLayer[];
}

export function OverlayCanvasLayer({ map, layers }: OverlayCanvasLayerProps) {
  const registryRef = useRef<Map<string, OverlayEntry>>(new Map());
  const groupRef = useRef<L.LayerGroup | null>(null);
  const rendererRef = useRef<L.Canvas | null>(null);

  // Map-scoped Leaflet resources (canvas renderer, layer group, image pane).
  useEffect(() => {
    if (!map) return;

    if (!map.getPane(IMAGE_PANE_NAME)) {
      map.createPane(IMAGE_PANE_NAME);
    }
    const imagePane = map.getPane(IMAGE_PANE_NAME);
    if (imagePane) imagePane.style.zIndex = '380';

    const group = L.layerGroup();
    group.addTo(map);
    const renderer = L.canvas({ padding: 0.5 });
    const registry = new Map<string, OverlayEntry>();
    registryRef.current = registry;
    groupRef.current = group;
    rendererRef.current = renderer;

    return () => {
      registry.forEach((entry) => {
        if (entry.kind === 'vector') {
          entry.layers.forEach((layer) => {
            try {
              group.removeLayer(layer);
            } catch {
              // ignore
            }
          });
        } else {
          try {
            if (map.hasLayer(entry.overlay)) map.removeLayer(entry.overlay);
          } catch {
            // ignore
          }
        }
      });
      registry.clear();
      try {
        group.clearLayers();
        if (map.hasLayer(group)) map.removeLayer(group);
      } catch {
        // ignore
      }
      try {
        if (map.hasLayer(renderer)) map.removeLayer(renderer);
      } catch {
        // ignore
      }
      registryRef.current = new Map();
      groupRef.current = null;
      rendererRef.current = null;
    };
  }, [map]);

  // Reconcile layer list onto the persistent group/canvas renderer.
  useEffect(() => {
    if (!map) return;
    const group = groupRef.current;
    const renderer = rendererRef.current;
    if (!group || !renderer) return;
    const registry = registryRef.current;

    const desiredIds = new Set(layers.map((l) => l.id));
    for (const [id, entry] of Array.from(registry.entries())) {
      if (!desiredIds.has(id)) {
        removeEntry(map, group, entry);
        registry.delete(id);
      }
    }

    for (const layer of layers) {
      if (layer.format === 'image_overlay' && layer.imageOverlay) {
        const placement = layer.imageOverlay;
        const existing = registry.get(layer.id);
        if (existing && existing.kind === 'image' && existing.dataUrl === placement.dataUrl) {
          existing.overlay.setPlacement(placement, layer.opacity);
          if (existing.visible !== layer.visible) {
            try {
              if (layer.visible) existing.overlay.addTo(map);
              else if (map.hasLayer(existing.overlay)) map.removeLayer(existing.overlay);
            } catch {
              // ignore
            }
            existing.visible = layer.visible;
          }
          continue;
        }
        if (existing) {
          removeEntry(map, group, existing);
          registry.delete(layer.id);
        }
        const overlay = new RotatableImageOverlay({
          dataUrl: placement.dataUrl,
          placement,
          opacity: layer.opacity,
          pane: IMAGE_PANE_NAME,
        });
        if (layer.visible) {
          try {
            overlay.addTo(map);
          } catch {
            // ignore
          }
        }
        registry.set(layer.id, {
          kind: 'image',
          overlay,
          dataUrl: placement.dataUrl,
          visible: layer.visible,
        });
      } else if (layer.geojson) {
        syncVectorLayer(map, group, renderer, registry, layer);
      } else {
        const existing = registry.get(layer.id);
        if (existing) {
          removeEntry(map, group, existing);
          registry.delete(layer.id);
        }
      }
    }
  }, [map, layers]);

  return null;
}

export default OverlayCanvasLayer;
