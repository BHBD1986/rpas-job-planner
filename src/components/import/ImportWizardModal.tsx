import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { AlertTriangle, FileUp, Image as ImageIcon, Loader2, Upload, X } from 'lucide-react';
import JSZip from 'jszip';
import type { FeatureCollection } from 'geojson';
import { Badge, Button, CalloutBanner, Card } from '../ui';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId } from '../../store/defaults';
import { applyRecalculatedGeometry } from '../../gis/geometryOps';
import {
  computePropertyStats,
  extractNumericProperties,
  importIsoxmlZip,
  importKmzZip,
  importShapefileZip,
  loadAndCompressImageOverlay,
  parseCsvPoints,
  parseGeoJsonText,
  parseIsoxmlText,
  parseKmlText,
  type IsoxmlImportResult,
  type ParsedVectorResult,
} from '../../gis/importers';
import { COLOR_SCALE_OPTIONS, colorScaleGradientCss } from '../map/OverlayCanvasLayer';
import { LAYER_FORMAT_LABELS, LAYER_ROLE_LABELS } from '../map/LayerPanel';
import type {
  ColorScaleId,
  ImageOverlayPlacement,
  ImportedLayer,
  LayerRole,
  LayerStats,
} from '../../types/layers';
import type { FieldRecord, GeoPolygon, Obstacle, ObstacleKind } from '../../types';

const ACCEPTED_EXTENSIONS = [
  'zip',
  'xml',
  'geojson',
  'json',
  'kml',
  'kmz',
  'csv',
  'png',
  'jpg',
  'jpeg',
] as const;

const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.map((ext) => `.${ext}`).join(',');

const ACCEPT_EXTENSION_LIST =
  'ZIP (ISOXML/Shapefile), XML (TASKDATA.XML), GeoJSON/JSON, KML, KMZ, CSV, PNG, JPG/JPEG';

const ROLE_OPTIONS: ReadonlyArray<{ value: LayerRole; label: string }> = [
  { value: 'yield', label: 'Yield' },
  { value: 'ndvi', label: 'NDVI' },
  { value: 'soil', label: 'Soil' },
  { value: 'boundary', label: 'Boundary' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'reference', label: 'Reference' },
];

const ROLE_HINTS: Record<LayerRole, string> = {
  yield: 'Quantitative yield-monitor points or polygons used by Yield-Gap analysis (bu/ac or t/ac).',
  ndvi: 'Vegetation index points or zones from drone imagery.',
  soil: 'Soil test points such as Cu ppm, B ppm, pH, or organic matter.',
  boundary: 'Field boundary or outline polygons shown as a reference overlay.',
  prescription: 'Variable-rate or seeding prescription zones.',
  reference: 'Other reference data displayed on the map.',
};

const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400';

const INPUT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200';

const CHECKBOX_CLASS = 'h-4 w-4 accent-emerald-600';

type VectorFormat = 'shapefile' | 'geojson' | 'kml' | 'csv';

interface VectorPreview {
  kind: 'vector';
  format: VectorFormat;
  fileName: string;
  baseName: string;
  geojson: FeatureCollection;
  numericProperties: string[];
  defaultProperty?: string;
  warnings: string[];
  note?: string;
}

interface IsoxmlPreview {
  kind: 'isoxml';
  format: 'isoxml';
  fileName: string;
  baseName: string;
  result: IsoxmlImportResult;
  warnings: string[];
}

interface ImagePreview {
  kind: 'image';
  format: 'image_overlay';
  fileName: string;
  baseName: string;
  placement: ImageOverlayPlacement;
  warnings: string[];
}

type Preview = VectorPreview | IsoxmlPreview | ImagePreview;

interface IsoLayerConfig {
  role: LayerRole;
  valueProperty: string;
  colorScale: ColorScaleId;
}

function defaultColorScaleForRole(role: LayerRole): ColorScaleId {
  if (role === 'soil') return 'blue_orange';
  if (role === 'yield' || role === 'ndvi' || role === 'prescription') return 'ryg';
  return 'viridis';
}

function inferDefaultRole(preview: Preview): LayerRole {
  if (preview.kind === 'image') return 'reference';
  if (preview.kind === 'isoxml') return 'prescription';
  const prop = (preview.defaultProperty ?? '').toLowerCase();
  if (/yield|bu_ac|bu\/ac|mass|ton|t_ac/.test(prop)) return 'yield';
  if (/ndvi|ndre|gndvi|evi|vigor/.test(prop)) return 'ndvi';
  if (/soil|ppm|cu|copper|boron|om|ph|nitrate|phosph|potass|potassium/.test(prop)) return 'soil';
  if (preview.format === 'csv') return 'yield';
  const firstType = preview.geojson.features[0]?.geometry?.type;
  if (firstType === 'Polygon' || firstType === 'MultiPolygon') return 'boundary';
  return 'reference';
}

function guessObstacleKind(name: string): ObstacleKind {
  const lower = name.toLowerCase();
  if (/slough|water|wet|pond/.test(lower)) return 'slough';
  if (/bush|tree|wood|grove/.test(lower)) return 'bush';
  if (/power|line|utility/.test(lower)) return 'powerline';
  if (/yard|farmstead|building/.test(lower)) return 'yard';
  return 'other';
}

function formatStat(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) return Math.round(value).toLocaleString();
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 10) return value.toFixed(1);
  return Number(value.toFixed(2)).toString();
}

function describeGeometry(fc: FeatureCollection): string {
  let points = 0;
  let lines = 0;
  let polygons = 0;
  let other = 0;
  for (const feature of fc.features) {
    switch (feature.geometry?.type) {
      case 'Point':
      case 'MultiPoint':
        points += 1;
        break;
      case 'LineString':
      case 'MultiLineString':
        lines += 1;
        break;
      case 'Polygon':
      case 'MultiPolygon':
        polygons += 1;
        break;
      default:
        other += 1;
        break;
    }
  }
  const parts: string[] = [];
  if (points > 0) parts.push(`${points.toLocaleString()} point${points === 1 ? '' : 's'}`);
  if (lines > 0) parts.push(`${lines.toLocaleString()} line${lines === 1 ? '' : 's'}`);
  if (polygons > 0) parts.push(`${polygons.toLocaleString()} polygon${polygons === 1 ? '' : 's'}`);
  if (other > 0) parts.push(`${other.toLocaleString()} other`);
  return parts.join(' • ') || 'No geometry';
}

function toVectorPreview(
  format: VectorFormat,
  fileName: string,
  baseName: string,
  result: ParsedVectorResult,
  note?: string,
): VectorPreview {
  return {
    kind: 'vector',
    format,
    fileName,
    baseName,
    geojson: result.geojson,
    numericProperties: result.numericProperties,
    defaultProperty: result.defaultProperty,
    warnings: result.warnings,
    note,
  };
}

async function parseFile(file: File, field: FieldRecord | null): Promise<Preview> {
  const name = file.name;
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
  const baseName = dot > 0 ? name.slice(0, dot) : name;

  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new Error(
      `Unsupported file type "${ext ? `.${ext}` : name}". Accepted formats: ${ACCEPT_EXTENSION_LIST}`,
    );
  }

  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
    const placement = await loadAndCompressImageOverlay(file, field);
    return { kind: 'image', format: 'image_overlay', fileName: name, baseName, placement, warnings: [] };
  }

  if (ext === 'csv') {
    const text = await file.text();
    const result = parseCsvPoints(text);
    return toVectorPreview(
      'csv',
      name,
      baseName,
      result,
      `Detected latitude column "${result.latColumn}" and longitude column "${result.lonColumn}".`,
    );
  }

  if (ext === 'kml') {
    const text = await file.text();
    return toVectorPreview('kml', name, baseName, parseKmlText(text));
  }

  if (ext === 'kmz') {
    const buffer = await file.arrayBuffer();
    return toVectorPreview('kml', name, baseName, await importKmzZip(buffer));
  }

  if (ext === 'geojson' || ext === 'json') {
    const text = await file.text();
    return toVectorPreview('geojson', name, baseName, parseGeoJsonText(text));
  }

  if (ext === 'xml') {
    const text = await file.text();
    if (!/ISO11783_TaskData|<PFD[\s>]|<PLN[\s>]/i.test(text)) {
      throw new Error(
        'This XML file does not appear to be ISOXML (TASKDATA.XML). Upload TASKDATA.XML or the full ISOXML .zip archive.',
      );
    }
    const result = parseIsoxmlText(text);
    if (
      result.layers.length === 0 &&
      result.boundaryCandidates.length === 0 &&
      result.obstacleCandidates.length === 0
    ) {
      throw new Error('No ISOXML fields, boundaries, or data layers were found in this XML file.');
    }
    return {
      kind: 'isoxml',
      format: 'isoxml',
      fileName: name,
      baseName,
      result,
      warnings: result.warnings,
    };
  }

  // .zip — inspect the archive first to detect ISOXML (TASKDATA.XML) vs Shapefile vs KMZ.
  const buffer = await file.arrayBuffer();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('Could not read ZIP archive. Upload a valid ISOXML or Shapefile .zip file.');
  }
  const fileNames = Object.values(zip.files)
    .filter((entry) => !entry.dir)
    .map((entry) => entry.name);
  const hasTaskData = fileNames.some(
    (entryName) => (entryName.split('/').pop() ?? '').toUpperCase() === 'TASKDATA.XML',
  );
  if (hasTaskData) {
    const result = await importIsoxmlZip(buffer);
    return {
      kind: 'isoxml',
      format: 'isoxml',
      fileName: name,
      baseName,
      result,
      warnings: result.warnings,
    };
  }
  if (fileNames.some((entryName) => entryName.toLowerCase().endsWith('.shp'))) {
    return toVectorPreview('shapefile', name, baseName, await importShapefileZip(buffer));
  }
  if (fileNames.some((entryName) => entryName.toLowerCase().endsWith('.kml'))) {
    return toVectorPreview('kml', name, baseName, await importKmzZip(buffer));
  }
  throw new Error(
    'ZIP archive contains neither TASKDATA.XML (ISOXML) nor a .shp Shapefile. Check that the archive was not re-zipped incorrectly.',
  );
}

function StatsSummary({ stats, unit }: { stats?: LayerStats; unit?: string }) {
  if (!stats) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] tabular-nums text-slate-500">
      <span>min {formatStat(stats.min)}</span>
      <span>mean {formatStat(stats.mean)}</span>
      <span>max {formatStat(stats.max)}</span>
      <span>
        n = {stats.count.toLocaleString()}
        {unit ? ` (${unit})` : ''}
      </span>
    </div>
  );
}

function WarningsBlock({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <CalloutBanner tone="warning" title="Import notes">
      <ul className="list-disc space-y-0.5 pl-4">
        {warnings.map((warning, index) => (
          <li key={`${index}-${warning}`}>{warning}</li>
        ))}
      </ul>
    </CalloutBanner>
  );
}

export interface ImportWizardModalProps {
  open: boolean;
  /** Active field that receives the imported layer(s) and optional ISOXML geometry. */
  field: FieldRecord | null;
  onClose: () => void;
  /** Called after a successful import with a user-facing summary message. */
  onImported?: (message: string) => void;
}

export function ImportWizardModal({
  open,
  field,
  onClose,
  onImported,
}: ImportWizardModalProps) {
  const updateField = useWorkspaceStore((s) => s.updateField);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const parseRequestRef = useRef(0);
  const inputId = useId();

  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [dragging, setDragging] = useState(false);

  const [layerName, setLayerName] = useState('');
  const [role, setRole] = useState<LayerRole>('reference');
  const [valueProperty, setValueProperty] = useState('');
  const [colorScale, setColorScale] = useState<ColorScaleId>('ryg');
  const [valueUnit, setValueUnit] = useState('');

  const [isoConfigs, setIsoConfigs] = useState<Record<string, IsoLayerConfig>>({});
  const [importBoundary, setImportBoundary] = useState(false);
  const [importObstacles, setImportObstacles] = useState(false);

  const resetWizard = (): void => {
    parseRequestRef.current += 1;
    setParsing(false);
    setError(null);
    setPreview(null);
    setDragging(false);
    setLayerName('');
    setRole('reference');
    setValueProperty('');
    setColorScale('ryg');
    setValueUnit('');
    setIsoConfigs({});
    setImportBoundary(false);
    setImportObstacles(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (open) {
      resetWizard();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const vectorStats = useMemo(() => {
    if (!preview || preview.kind !== 'vector') return undefined;
    return computePropertyStats(preview.geojson, valueProperty || undefined);
  }, [preview, valueProperty]);

  const isoLayerRows = useMemo(() => {
    if (!preview || preview.kind !== 'isoxml') return [];
    return preview.result.layers.map((layer) => {
      const config = isoConfigs[layer.id];
      const numericProps = layer.geojson ? extractNumericProperties(layer.geojson) : [];
      const prop = config?.valueProperty || undefined;
      const stats =
        prop && layer.geojson ? computePropertyStats(layer.geojson, prop) : layer.stats;
      return { layer, numericProps, stats };
    });
  }, [preview, isoConfigs]);

  if (!open) return null;

  const handleFile = async (file: File): Promise<void> => {
    const requestId = parseRequestRef.current + 1;
    parseRequestRef.current = requestId;
    setParsing(true);
    setError(null);
    setPreview(null);

    try {
      const parsed = await parseFile(file, field);
      if (parseRequestRef.current !== requestId) return;

      setPreview(parsed);
      setLayerName(parsed.baseName.slice(0, 80).trim() || 'Imported Layer');

      const inferredRole = inferDefaultRole(parsed);
      setRole(inferredRole);
      setColorScale(defaultColorScaleForRole(inferredRole));
      setValueUnit('');

      if (parsed.kind === 'vector') {
        setValueProperty(parsed.defaultProperty ?? '');
      } else {
        setValueProperty('');
      }

      if (parsed.kind === 'isoxml') {
        const configs: Record<string, IsoLayerConfig> = {};
        for (const layer of parsed.result.layers) {
          const props = layer.geojson ? extractNumericProperties(layer.geojson) : [];
          const prop =
            layer.valueProperty && props.includes(layer.valueProperty)
              ? layer.valueProperty
              : (layer.valueProperty ?? props[0] ?? '');
          configs[layer.id] = {
            role: layer.role,
            valueProperty: prop,
            colorScale: layer.colorScale ?? defaultColorScaleForRole(layer.role),
          };
        }
        setIsoConfigs(configs);
        setImportBoundary(parsed.result.boundaryCandidates.length > 0);
        setImportObstacles(parsed.result.obstacleCandidates.length > 0);
      } else {
        setIsoConfigs({});
        setImportBoundary(false);
        setImportObstacles(false);
      }
    } catch (err) {
      if (parseRequestRef.current !== requestId) return;
      const message =
        err instanceof Error
          ? err.message
          : 'Could not parse the file. Check that it is a supported precision-ag file.';
      setError(message);
    } finally {
      if (parseRequestRef.current === requestId) {
        setParsing(false);
      }
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void handleFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragging(false);
    if (parsing) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    if (!parsing) setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragging(false);
  };

  const handleRoleChange = (nextRole: LayerRole): void => {
    setRole(nextRole);
    setColorScale(defaultColorScaleForRole(nextRole));
  };

  const handleIsoConfigChange = (
    layerId: string,
    changes: Partial<IsoLayerConfig>,
  ): void => {
    setIsoConfigs((current) => {
      const existing = current[layerId];
      if (!existing) return current;
      return { ...current, [layerId]: { ...existing, ...changes } };
    });
  };

  const isoSelectionCount =
    preview?.kind === 'isoxml'
      ? preview.result.layers.length +
        (importBoundary && preview.result.boundaryCandidates.length > 0 ? 1 : 0) +
        (importObstacles ? preview.result.obstacleCandidates.length : 0)
      : preview
        ? 1
        : 0;

  const handleImport = (): void => {
    if (!preview || !field) return;

    const now = new Date().toISOString();
    const trimmedName = layerName.trim();
    const displayName = trimmedName || preview.baseName || 'Imported Layer';
    let newLayers: ImportedLayer[] = [];
    let boundary: GeoPolygon | null = null;
    let newObstacles: Obstacle[] = [];
    let message = '';

    if (preview.kind === 'vector') {
      const prop = valueProperty || undefined;
      const stats = computePropertyStats(preview.geojson, prop);
      const layer: ImportedLayer = {
        id: createId('lyr'),
        name: displayName,
        format: preview.format,
        role,
        visible: true,
        opacity: 0.85,
        colorScale: prop ? colorScale : undefined,
        valueProperty: prop,
        valueUnit: prop && valueUnit.trim() ? valueUnit.trim() : undefined,
        geojson: preview.geojson,
        stats,
        importedAt: now,
      };
      newLayers = [layer];
      const count = preview.geojson.features.length;
      message = `Imported "${layer.name}" (${count.toLocaleString()} feature${
        count === 1 ? '' : 's'
      }) as ${LAYER_ROLE_LABELS[role]}.`;
    } else if (preview.kind === 'image') {
      const placement: ImageOverlayPlacement = {
        ...preview.placement,
        opacity: Math.min(1, Math.max(0, preview.placement.opacity)),
      };
      const layer: ImportedLayer = {
        id: createId('lyr'),
        name: displayName,
        format: 'image_overlay',
        role,
        visible: true,
        opacity: placement.opacity,
        imageOverlay: placement,
        importedAt: now,
      };
      newLayers = [layer];
      message = `Imported image overlay "${layer.name}". Use "Align Image" in the Layer Panel to calibrate it.`;
    } else {
      newLayers = preview.result.layers.map((layer) => {
        const config = isoConfigs[layer.id];
        if (!config) return layer;
        const prop = config.valueProperty || undefined;
        const stats =
          prop && layer.geojson ? computePropertyStats(layer.geojson, prop) : undefined;
        return {
          ...layer,
          role: config.role,
          valueProperty: prop,
          colorScale: prop ? config.colorScale : layer.colorScale,
          stats: prop ? stats : layer.stats,
        };
      });

      if (importBoundary) {
        const candidate = preview.result.boundaryCandidates[0];
        if (candidate) {
          boundary = candidate.geometry;
        }
      }
      if (importObstacles) {
        newObstacles = preview.result.obstacleCandidates.map((candidate, index) => ({
          id: createId('obs'),
          name: candidate.name || `Imported obstacle ${index + 1}`,
          kind: guessObstacleKind(candidate.name),
          geometry: candidate.geometry,
          areaAcres: 0,
        }));
      }

      if (newLayers.length === 0 && !boundary && newObstacles.length === 0) {
        setError('Nothing is selected to import. Choose a layer, boundary, or obstacle option.');
        return;
      }

      const parts: string[] = [];
      if (newLayers.length > 0) {
        parts.push(`${newLayers.length} layer${newLayers.length === 1 ? '' : 's'}`);
      }
      if (boundary) parts.push('field boundary');
      if (newObstacles.length > 0) {
        parts.push(`${newObstacles.length} obstacle${newObstacles.length === 1 ? '' : 's'}`);
      }
      message = `Imported ISOXML data: ${parts.join(', ')}${
        boundary || newObstacles.length > 0 ? ' — field areas recalculated.' : '.'
      }`;
    }

    const fieldId = field.id;
    updateField(fieldId, (current) => {
      let next: FieldRecord = { ...current, layers: [...current.layers, ...newLayers] };
      if (boundary) {
        next = { ...next, boundary };
      }
      if (newObstacles.length > 0) {
        next = { ...next, obstacles: [...next.obstacles, ...newObstacles] };
      }
      return boundary || newObstacles.length > 0 ? applyRecalculatedGeometry(next) : next;
    });

    onImported?.(message);
    onClose();
  };

  const importDisabled = !field || parsing || !preview || isoSelectionCount === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import precision agriculture data"
    >
      <Card
        title="Import Field Data"
        subtitle="Files are parsed locally in your browser — nothing is uploaded."
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto"
        actions={
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close import wizard">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          {!field && (
            <CalloutBanner tone="warning" title="No active field">
              Load a Prairie sample field or add a field before importing data layers.
            </CalloutBanner>
          )}

          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            onChange={handleInputChange}
            className="sr-only"
            disabled={parsing}
          />

          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
              dragging
                ? 'border-emerald-400 bg-emerald-50'
                : 'border-slate-300 bg-slate-50/70'
            }`}
          >
            {parsing ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-700">Parsing file…</p>
                <p className="text-xs text-slate-500">
                  Reading coordinates, attributes, and building a preview.
                </p>
              </>
            ) : (
              <>
                <Upload className="h-6 w-6 text-emerald-600" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-700">
                  Drop a precision-ag file here, or choose a file
                </p>
                <p className="max-w-md text-[11px] leading-relaxed text-slate-500">
                  Accepts ISOXML (.zip or TASKDATA.XML), zipped Shapefile (.zip), GeoJSON
                  (.geojson/.json), KML/KMZ, CSV yield/soil points, and PNG/JPG screenshot
                  overlays.
                </p>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={parsing}
                >
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  Choose File
                </Button>
              </>
            )}
          </div>

          {error && (
            <CalloutBanner tone="danger" title="Import failed">
              <p>{error}</p>
              <p className="mt-1 text-[11px] opacity-80">
                Supported formats: {ACCEPT_EXTENSION_LIST}.
              </p>
            </CalloutBanner>
          )}

          {preview && !parsing && (
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="emerald">{LAYER_FORMAT_LABELS[preview.format]}</Badge>
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800" title={preview.fileName}>
                  {preview.fileName}
                </span>
                {preview.kind === 'vector' && (
                  <span className="text-[11px] text-slate-500">
                    {preview.geojson.features.length.toLocaleString()} features ·{' '}
                    {describeGeometry(preview.geojson)}
                  </span>
                )}
                {preview.kind === 'image' && (
                  <span className="text-[11px] text-slate-500">
                    {Math.round(preview.placement.widthM)} m ×{' '}
                    {Math.round(preview.placement.heightM)} m ·{' '}
                    {preview.placement.dataUrl.startsWith('data:image') ? 'JPEG preview ready' : 'Image ready'}
                  </span>
                )}
                {preview.kind === 'isoxml' && (
                  <span className="text-[11px] text-slate-500">
                    {preview.result.layers.length} layer
                    {preview.result.layers.length === 1 ? '' : 's'} ·{' '}
                    {preview.result.boundaryCandidates.length} boundary candidate
                    {preview.result.boundaryCandidates.length === 1 ? '' : 's'} ·{' '}
                    {preview.result.obstacleCandidates.length} obstacle candidate
                    {preview.result.obstacleCandidates.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              <WarningsBlock warnings={preview.warnings} />

              {preview.kind === 'vector' && (
                <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">Layer name</span>
                      <input
                        type="text"
                        value={layerName}
                        onChange={(event) => setLayerName(event.target.value)}
                        className={INPUT_CLASS}
                        placeholder="e.g., 2026 Harvest Yield"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">Layer role</span>
                      <select
                        value={role}
                        onChange={(event) => handleRoleChange(event.target.value as LayerRole)}
                        className={SELECT_CLASS}
                      >
                        {ROLE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500">{ROLE_HINTS[role]}</p>

                  {preview.note && (
                    <p className="text-[11px] text-slate-500">{preview.note}</p>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">
                        Numeric value column
                      </span>
                      <select
                        value={valueProperty}
                        onChange={(event) => setValueProperty(event.target.value)}
                        className={SELECT_CLASS}
                      >
                        <option value="">No numeric column (plain geometry)</option>
                        {preview.numericProperties.map((prop) => (
                          <option key={prop} value={prop}>
                            {prop}
                          </option>
                        ))}
                      </select>
                      {preview.numericProperties.length === 0 && (
                        <span className="text-[11px] text-slate-500">
                          No numeric attribute columns were detected — the layer will use its
                          role color.
                        </span>
                      )}
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">Value unit</span>
                      <input
                        type="text"
                        value={valueUnit}
                        onChange={(event) => setValueUnit(event.target.value)}
                        className={INPUT_CLASS}
                        placeholder="e.g., bu/ac, t/ac, ppm, NDVI"
                        disabled={!valueProperty}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">Color ramp</span>
                      <select
                        value={colorScale}
                        onChange={(event) => setColorScale(event.target.value as ColorScaleId)}
                        className={SELECT_CLASS}
                        disabled={!valueProperty}
                      >
                        {COLOR_SCALE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex flex-col justify-end gap-1">
                      <span className="text-xs font-medium text-slate-700">Legend preview</span>
                      <div
                        className="h-2.5 w-full rounded-full border border-slate-200"
                        style={{ backgroundImage: colorScaleGradientCss(colorScale) }}
                        aria-hidden="true"
                      />
                      <StatsSummary stats={vectorStats} unit={valueUnit.trim() || undefined} />
                    </div>
                  </div>
                  {valueProperty && !vectorStats && (
                    <CalloutBanner tone="info">
                      No valid numeric values were found in column "{valueProperty}". Pick a
                      different column or import as plain geometry.
                    </CalloutBanner>
                  )}
                </div>
              )}

              {preview.kind === 'image' && (
                <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="flex h-32 w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:w-48 sm:shrink-0">
                      <img
                        src={preview.placement.dataUrl}
                        alt="Image overlay preview"
                        className="max-h-28 max-w-full object-contain"
                        draggable={false}
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-3">
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-slate-700">Layer name</span>
                        <input
                          type="text"
                          value={layerName}
                          onChange={(event) => setLayerName(event.target.value)}
                          className={INPUT_CLASS}
                          placeholder="e.g., FieldView Yield Map Screenshot"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-slate-700">Layer role</span>
                        <select
                          value={role}
                          onChange={(event) => handleRoleChange(event.target.value as LayerRole)}
                          className={SELECT_CLASS}
                        >
                          {ROLE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Compressed and centered on the active field/boundary. Use Align Image in the
                    Layer Panel to nudge, scale, rotate, and fade the overlay.
                  </div>
                  <p className="text-[11px] tabular-nums text-slate-500">
                    Center {preview.placement.centerLat.toFixed(5)}, {preview.placement.centerLon.toFixed(5)} ·{' '}
                    {Math.round(preview.placement.widthM)} m × {Math.round(preview.placement.heightM)} m
                  </p>
                </div>
              )}

              {preview.kind === 'isoxml' && (
                <div className="flex flex-col gap-3">
                  {(preview.result.boundaryCandidates.length > 0 ||
                    preview.result.obstacleCandidates.length > 0) && (
                    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3">
                      <h4 className="text-xs font-semibold text-slate-700">
                        Import into active field
                      </h4>
                      {preview.result.boundaryCandidates.length > 0 && (
                        <div className="flex flex-col gap-1">
                          <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              checked={importBoundary}
                              onChange={(event) => setImportBoundary(event.target.checked)}
                              className={`mt-0.5 ${CHECKBOX_CLASS}`}
                            />
                            <span>
                              Set field boundary from ISOXML{' '}
                              <strong>{preview.result.boundaryCandidates[0]?.name}</strong>
                              {preview.result.boundaryCandidates.length > 1 &&
                                ` (first of ${preview.result.boundaryCandidates.length} candidates)`}
                              <span className="block text-[11px] text-slate-500">
                                Replaces the current boundary; obstacles and management zones are
                                recalculated with applyRecalculatedGeometry.
                              </span>
                            </span>
                          </label>
                        </div>
                      )}
                      {preview.result.obstacleCandidates.length > 0 && (
                        <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={importObstacles}
                            onChange={(event) => setImportObstacles(event.target.checked)}
                            className={`mt-0.5 ${CHECKBOX_CLASS}`}
                          />
                          <span>
                            Add {preview.result.obstacleCandidates.length} ISOXML obstacle
                            {preview.result.obstacleCandidates.length === 1 ? '' : 's'} to the
                            field
                            <span className="block text-[11px] text-slate-500">
                              Added as deducted obstacles (named from ISOXML); gross/net areas
                              recalculated automatically.
                            </span>
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  {isoLayerRows.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No GRD/TLG/boundary data layers were detected in this ISOXML file — only
                      the field geometry options above are available.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <h4 className="text-xs font-semibold text-slate-700">
                        Detected data layers
                      </h4>
                      {isoLayerRows.map(({ layer, numericProps, stats }) => {
                        const config = isoConfigs[layer.id];
                        if (!config) return null;
                        return (
                          <div
                            key={layer.id}
                            className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-800">{layer.name}</p>
                              <span className="text-[10px] uppercase tracking-wide text-slate-400">
                                {layer.geojson
                                  ? `${layer.geojson.features.length.toLocaleString()} features`
                                  : 'No features'}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                              <label className="flex flex-col gap-1">
                                <span className="text-[11px] font-medium text-slate-600">
                                  Role
                                </span>
                                <select
                                  value={config.role}
                                  onChange={(event) =>
                                    handleIsoConfigChange(layer.id, {
                                      role: event.target.value as LayerRole,
                                      colorScale: defaultColorScaleForRole(
                                        event.target.value as LayerRole,
                                      ),
                                    })
                                  }
                                  className={SELECT_CLASS}
                                >
                                  {ROLE_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="flex flex-col gap-1">
                                <span className="text-[11px] font-medium text-slate-600">
                                  Value column
                                </span>
                                <select
                                  value={config.valueProperty}
                                  onChange={(event) =>
                                    handleIsoConfigChange(layer.id, {
                                      valueProperty: event.target.value,
                                    })
                                  }
                                  className={SELECT_CLASS}
                                  disabled={numericProps.length === 0}
                                >
                                  <option value="">No numeric column</option>
                                  {numericProps.map((prop) => (
                                    <option key={prop} value={prop}>
                                      {prop}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="flex flex-col gap-1">
                                <span className="text-[11px] font-medium text-slate-600">
                                  Color ramp
                                </span>
                                <select
                                  value={config.colorScale}
                                  onChange={(event) =>
                                    handleIsoConfigChange(layer.id, {
                                      colorScale: event.target.value as ColorScaleId,
                                    })
                                  }
                                  className={SELECT_CLASS}
                                  disabled={!config.valueProperty}
                                >
                                  {COLOR_SCALE_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                            <div
                              className="h-2 w-full rounded-full border border-slate-200"
                              style={{
                                backgroundImage: colorScaleGradientCss(config.colorScale),
                              }}
                              aria-hidden="true"
                            />
                            <StatsSummary stats={stats} />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              {preview && (
                <Button size="sm" variant="ghost" onClick={resetWizard} disabled={parsing}>
                  Choose Different File
                </Button>
              )}
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={handleImport}
              disabled={importDisabled}
            >
              {preview?.kind === 'image'
                ? 'Import Image Overlay'
                : preview?.kind === 'isoxml'
                  ? 'Import ISOXML Data'
                  : 'Import Layer'}
            </Button>
          </div>

          {error && !preview && (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              If a .zip fails, confirm it contains TASKDATA.XML (ISOXML) or .shp/.dbf/.shx
              (Shapefile) at any folder depth.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}

export default ImportWizardModal;
