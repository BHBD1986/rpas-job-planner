import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Move,
  Trash2,
} from 'lucide-react';
import { Badge, Button, Card, type BadgeTone } from '../ui';
import type { ColorScaleId, ImportedLayer, LayerFormat, LayerRole } from '../../types/layers';
import { colorScaleGradientCss } from './OverlayCanvasLayer';

export const LAYER_ROLE_LABELS: Record<LayerRole, string> = {
  yield: 'Yield',
  ndvi: 'NDVI',
  soil: 'Soil',
  boundary: 'Boundary',
  prescription: 'Prescription',
  reference: 'Reference',
};

const ROLE_TONES: Record<LayerRole, BadgeTone> = {
  yield: 'emerald',
  ndvi: 'sky',
  soil: 'amber',
  boundary: 'emerald',
  prescription: 'sky',
  reference: 'neutral',
};

export const LAYER_FORMAT_LABELS: Record<LayerFormat, string> = {
  isoxml: 'ISOXML',
  shapefile: 'Shapefile',
  geojson: 'GeoJSON',
  kml: 'KML',
  csv: 'CSV',
  image_overlay: 'Image',
};

const COLOR_SCALE_LABELS: Record<ColorScaleId, string> = {
  ryg: 'Red → Yellow → Green',
  blue_orange: 'Blue → Orange',
  viridis: 'Viridis',
};

function formatStat(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) return Math.round(value).toLocaleString();
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 10) return value.toFixed(1);
  return Number(value.toFixed(2)).toString();
}

function layerFeatureCount(layer: ImportedLayer): number | null {
  if (layer.geojson) return layer.geojson.features.length;
  return null;
}

export interface LayerPanelProps {
  layers: readonly ImportedLayer[];
  onToggleVisibility: (layerId: string) => void;
  onOpacityChange: (layerId: string, opacity: number) => void;
  onDeleteLayer: (layerId: string) => void;
  onAlignImage: (layerId: string) => void;
  /** Currently open image overlay in the aligner (highlights its Align button). */
  activeImageId?: string | null;
}

export function LayerPanel({
  layers,
  onToggleVisibility,
  onOpacityChange,
  onDeleteLayer,
  onAlignImage,
  activeImageId = null,
}: LayerPanelProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <Card
      title="Imported Layers"
      subtitle={`${layers.length} layer${layers.length === 1 ? '' : 's'} on this field`}
      bodyClassName={collapsed ? 'hidden' : ''}
      actions={
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand layer panel' : 'Collapse layer panel'}
          title={collapsed ? 'Expand layer panel' : 'Collapse layer panel'}
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          {collapsed ? (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </Button>
      }
    >
      {layers.length === 0 ? (
        <p className="text-xs leading-relaxed text-slate-500">
          No imported layers yet. Use <strong>Import Data</strong> to bring in ISOXML, Shapefile,
          KML/KMZ, GeoJSON, CSV yield points, or a calibrated PNG/JPG screenshot overlay.
        </p>
      ) : (
        <ul className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto pr-0.5">
          {layers.map((layer) => {
            const opacityPct = Math.round(Math.min(1, Math.max(0, layer.opacity)) * 100);
            const featureCount = layerFeatureCount(layer);
            const hasLegend =
              Boolean(layer.valueProperty) &&
              Boolean(layer.stats) &&
              (layer.stats?.count ?? 0) > 0;
            const scale = layer.colorScale ?? 'ryg';
            const isImage = layer.format === 'image_overlay' && Boolean(layer.imageOverlay);
            const isAligning = activeImageId === layer.id;

            return (
              <li
                key={layer.id}
                className={`rounded-lg border bg-slate-50/70 p-2.5 ${
                  isAligning ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold ${
                          isImage
                            ? 'border-sky-200 bg-sky-50 text-sky-600'
                            : 'border-slate-200 bg-white text-slate-500'
                        }`}
                        aria-hidden="true"
                      >
                        {isImage ? <ImageIcon className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
                      </span>
                      <p
                        className="truncate text-xs font-semibold text-slate-800"
                        title={layer.name}
                      >
                        {layer.name}
                      </p>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge tone={ROLE_TONES[layer.role]}>{LAYER_ROLE_LABELS[layer.role]}</Badge>
                      <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        {LAYER_FORMAT_LABELS[layer.format]}
                      </span>
                      {featureCount !== null && (
                        <span className="text-[10px] text-slate-500">
                          {featureCount.toLocaleString()} feature{featureCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onToggleVisibility(layer.id)}
                      aria-pressed={layer.visible}
                      aria-label={`${layer.visible ? 'Hide' : 'Show'} layer ${layer.name}`}
                      title={layer.visible ? 'Hide layer' : 'Show layer'}
                      className={layer.visible ? 'text-slate-700' : 'text-slate-400'}
                    >
                      {layer.visible ? (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onDeleteLayer(layer.id)}
                      aria-label={`Delete layer ${layer.name}`}
                      title="Delete layer"
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="mt-2">
                  <label className="flex items-center gap-2">
                    <span className="w-14 shrink-0 text-[10px] font-medium text-slate-500">
                      Opacity
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={opacityPct}
                      onChange={(event) => onOpacityChange(layer.id, Number(event.target.value) / 100)}
                      aria-label={`Opacity for ${layer.name}`}
                      className="h-1.5 w-full flex-1 cursor-pointer accent-emerald-600"
                    />
                    <span className="w-9 shrink-0 text-right text-[10px] tabular-nums text-slate-600">
                      {opacityPct}%
                    </span>
                  </label>
                </div>

                {hasLegend && layer.stats && (
                  <div className="mt-2 rounded-md border border-slate-200 bg-white px-2 py-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-medium text-slate-600">
                      <span className="truncate" title={layer.valueProperty}>
                        {layer.valueProperty}
                        {layer.valueUnit ? ` (${layer.valueUnit})` : ''}
                      </span>
                      <span className="shrink-0 text-slate-400">
                        {COLOR_SCALE_LABELS[scale]}
                      </span>
                    </div>
                    <div
                      className="mt-1 h-2.5 w-full rounded-full border border-slate-200"
                      style={{ backgroundImage: colorScaleGradientCss(scale) }}
                      role="img"
                      aria-label={`${COLOR_SCALE_LABELS[scale]} color ramp from ${formatStat(
                        layer.stats.min,
                      )} to ${formatStat(layer.stats.max)}`}
                    />
                    <div className="mt-0.5 flex items-center justify-between text-[10px] tabular-nums text-slate-500">
                      <span>{formatStat(layer.stats.min)}</span>
                      <span className="text-slate-400">
                        mean {formatStat(layer.stats.mean)} · n={layer.stats.count.toLocaleString()}
                      </span>
                      <span>{formatStat(layer.stats.max)}</span>
                    </div>
                  </div>
                )}

                {isImage && layer.imageOverlay && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[10px] tabular-nums text-slate-500">
                      {Math.round(layer.imageOverlay.widthM)} m ×{' '}
                      {Math.round(layer.imageOverlay.heightM)} m ·{' '}
                      {layer.imageOverlay.rotationDeg.toFixed(1)}°
                    </p>
                    <Button
                      size="sm"
                      variant={isAligning ? 'primary' : 'secondary'}
                      onClick={() => onAlignImage(layer.id)}
                      aria-label={`Align Image ${layer.name}`}
                    >
                      <Move className="h-3.5 w-3.5" aria-hidden="true" />
                      {isAligning ? 'Aligning…' : 'Align Image'}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export default LayerPanel;
