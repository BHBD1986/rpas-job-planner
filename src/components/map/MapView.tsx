import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Upload, X } from 'lucide-react';
import { Button, CalloutBanner, Card } from '../ui';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId } from '../../store/defaults';
import { applyRecalculatedGeometry, calcAreaAcres } from '../../gis/geometryOps';
import { formatArea } from '../../engine/units';
import type {
  FieldRecord,
  GeoPolygon,
  ImageOverlayPlacement,
  ImportedLayer,
  ObstacleKind,
  StagingPoint,
  UnitSystem,
} from '../../types';
import { DlsSearchBar, type GeoFocusTarget } from './DlsSearchBar';
import {
  DEFAULT_ZONE_COLOR,
  DrawingToolbar,
  OBSTACLE_KIND_LABELS,
  OBSTACLE_KIND_OPTIONS,
  ZONE_COLOR_PALETTE,
  type BasemapId,
  type MapTool,
} from './DrawingToolbar';
import {
  FieldMap,
  type CreatedShapeKind,
  type GeometryTarget,
  type MapFocusRequest,
} from './FieldMap';
import { FieldSummaryPanel } from './FieldSummaryPanel';
import { LayerPanel } from './LayerPanel';
import { ImageOverlayAligner } from './ImageOverlayAligner';
import { ImportWizardModal } from '../import/ImportWizardModal';

interface DraftShape {
  kind: 'obstacle' | 'zone';
  geometry: GeoPolygon;
}

/** [south, west, north, east] bounds for any Polygon / MultiPolygon feature. */
function geometryBBox(geom: GeoPolygon): [number, number, number, number] | undefined {
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;

  const visit = (coords: unknown): void => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const lon = coords[0];
      const lat = coords[1];
      if (lon < west) west = lon;
      if (lon > east) east = lon;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
      return;
    }
    for (const child of coords) visit(child);
  };

  visit(geom.geometry.coordinates);
  if (![south, west, north, east].every(Number.isFinite)) return undefined;
  return [south, west, north, east];
}

interface DraftShapeModalProps {
  draft: DraftShape;
  defaultName: string;
  defaultObstacleKind: ObstacleKind;
  defaultZoneColor: string;
  units: UnitSystem;
  onCancel: () => void;
  onSaveObstacle: (name: string, kind: ObstacleKind) => void;
  onSaveZone: (name: string, color: string, notes: string) => void;
}

function DraftShapeModal({
  draft,
  defaultName,
  defaultObstacleKind,
  defaultZoneColor,
  units,
  onCancel,
  onSaveObstacle,
  onSaveZone,
}: DraftShapeModalProps) {
  const isObstacle = draft.kind === 'obstacle';
  const [name, setName] = useState(defaultName);
  const [kind, setKind] = useState<ObstacleKind>(defaultObstacleKind);
  const [color, setColor] = useState(defaultZoneColor);
  const [soilNotes, setSoilNotes] = useState('');
  const drawnAreaText = formatArea(calcAreaAcres(draft.geometry), units);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim() || defaultName;
    if (isObstacle) {
      onSaveObstacle(trimmed, kind);
    } else {
      onSaveZone(trimmed, color, soilNotes);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isObstacle ? 'Obstacle details' : 'Management zone details'}
    >
      <Card
        title={isObstacle ? 'Name Impassable Obstacle' : 'Name Management Zone'}
        subtitle={`Drawn area: ${drawnAreaText}`}
        className="w-full max-w-md"
        actions={
          <Button size="sm" variant="ghost" onClick={onCancel} aria-label="Close dialog">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        }
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-700">
              {isObstacle ? 'Obstacle name' : 'Zone name'}
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </label>

          {isObstacle ? (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">Obstacle kind</span>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as ObstacleKind)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              >
                {OBSTACLE_KIND_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-slate-500">
                Saved as a red hatched polygon. Subtracted from gross area and clipped out of
                management zones.
              </span>
            </label>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-slate-700">Zone color</span>
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Zone color palette"
                >
                  {ZONE_COLOR_PALETTE.map((swatch) => {
                    const selected = color.toLowerCase() === swatch.toLowerCase();
                    return (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setColor(swatch)}
                        aria-label={`Zone color ${swatch}`}
                        aria-pressed={selected}
                        title={swatch}
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          selected
                            ? 'scale-110 border-slate-800 ring-2 ring-emerald-300'
                            : 'border-white shadow'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    );
                  })}
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-slate-700">
                  Soil / management notes (optional)
                </span>
                <textarea
                  value={soilNotes}
                  onChange={(e) => setSoilNotes(e.target.value)}
                  rows={2}
                  placeholder="e.g., Low Cu knoll — variable-rate micronutrient trial"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </label>
            </>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {isObstacle ? 'Add Obstacle' : 'Add Zone'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export function MapView() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const updateField = useWorkspaceStore((s) => s.updateField);

  const activeField =
    workspace.fields.find((field) => field.id === workspace.activeFieldId) ?? null;

  const [tool, setTool] = useState<MapTool>('select');
  const [basemap, setBasemap] = useState<BasemapId>('esri');
  const [obstacleKind, setObstacleKind] = useState<ObstacleKind>('slough');
  const [zoneColor, setZoneColor] = useState<string>(DEFAULT_ZONE_COLOR);
  const [focusRequest, setFocusRequest] = useState<MapFocusRequest | null>(null);
  const [pendingBoundaryReplace, setPendingBoundaryReplace] = useState(false);
  const [draft, setDraft] = useState<DraftShape | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [alignLayerId, setAlignLayerId] = useState<string | null>(null);
  const focusCounterRef = useRef(0);

  const activeFieldId = activeField?.id ?? null;

  // Reset transient drawing state when switching fields.
  useEffect(() => {
    setTool('select');
    setPendingBoundaryReplace(false);
    setDraft(null);
    setAlignLayerId(null);
  }, [activeFieldId]);

  const activeLayers = activeField?.layers ?? [];
  const aligningLayer = alignLayerId
    ? (activeLayers.find(
        (layer) => layer.id === alignLayerId && layer.format === 'image_overlay'
      ) ?? null)
    : null;

  const updateActiveLayers = (updater: (layers: ImportedLayer[]) => ImportedLayer[]) => {
    if (!activeField) return;
    const fieldId = activeField.id;
    updateField(fieldId, (field) => ({ ...field, layers: updater(field.layers) }));
  };

  const handleToggleLayerVisibility = (layerId: string) => {
    updateActiveLayers((layers) =>
      layers.map((layer) =>
        layer.id === layerId ? { ...layer, visible: !layer.visible } : layer
      )
    );
  };

  const handleLayerOpacityChange = (layerId: string, opacity: number) => {
    const clamped = Math.min(1, Math.max(0, opacity));
    updateActiveLayers((layers) =>
      layers.map((layer) => {
        if (layer.id !== layerId) return layer;
        if (!layer.imageOverlay) return { ...layer, opacity: clamped };
        return {
          ...layer,
          opacity: clamped,
          imageOverlay: { ...layer.imageOverlay, opacity: clamped },
        };
      })
    );
  };

  const handleOverlayPlacementChange = (
    layerId: string,
    placement: ImageOverlayPlacement
  ) => {
    updateActiveLayers((layers) =>
      layers.map((layer) =>
        layer.id === layerId && layer.format === 'image_overlay'
          ? { ...layer, opacity: placement.opacity, imageOverlay: placement }
          : layer
      )
    );
  };

  const handleDeleteLayer = (layerId: string) => {
    updateActiveLayers((layers) => layers.filter((layer) => layer.id !== layerId));
    setAlignLayerId((current) => (current === layerId ? null : current));
    setNotice('Layer deleted.');
  };

  const commitField = (fieldId: string, updater: (field: FieldRecord) => FieldRecord) => {
    // Every geometry mutation flows through applyRecalculatedGeometry() before persisting
    // through the Zustand workspace store (which auto-saves to IndexedDB).
    updateField(fieldId, (field) => applyRecalculatedGeometry(updater(field)));
  };

  const pushFocus = (target: GeoFocusTarget) => {
    focusCounterRef.current += 1;
    setFocusRequest({
      id: focusCounterRef.current,
      lat: target.lat,
      lon: target.lon,
      zoom: target.zoom,
      bbox: target.bbox,
    });
  };

  const focusOnField = (field: FieldRecord) => {
    if (!field.boundary) return;
    const bbox = geometryBBox(field.boundary);
    if (!bbox) return;
    const [south, west, north, east] = bbox;
    focusCounterRef.current += 1;
    setFocusRequest({
      id: focusCounterRef.current,
      lat: (south + north) / 2,
      lon: (west + east) / 2,
      zoom: 17,
      bbox,
    });
  };

  const handleToolChange = (nextTool: MapTool) => {
    if (nextTool === 'boundary' && activeField?.boundary) {
      setPendingBoundaryReplace(true);
      return;
    }
    setPendingBoundaryReplace(false);
    setTool(nextTool);
  };

  const confirmBoundaryReplace = () => {
    setPendingBoundaryReplace(false);
    setTool('boundary');
  };

  const cancelBoundaryReplace = () => {
    setPendingBoundaryReplace(false);
  };

  const handleCreatePolygon = (kind: CreatedShapeKind, geometry: GeoPolygon) => {
    if (!activeField) return;
    if (kind === 'boundary') {
      const fieldId = activeField.id;
      commitField(fieldId, (field) => ({ ...field, boundary: geometry }));
      setNotice(
        'Field boundary saved. Obstacles and management zones were recalculated against the new boundary.'
      );
      return;
    }
    setDraft({ kind, geometry });
  };

  const handleSaveObstacle = (name: string, kind: ObstacleKind) => {
    if (!activeField || !draft || draft.kind !== 'obstacle') return;
    const fieldId = activeField.id;
    const geometry = draft.geometry;
    const obstacleName = name.trim() || OBSTACLE_KIND_LABELS[kind];
    commitField(fieldId, (field) => ({
      ...field,
      obstacles: [
        ...field.obstacles,
        {
          id: createId('obs'),
          name: obstacleName,
          kind,
          geometry,
          areaAcres: 0,
        },
      ],
    }));
    setDraft(null);
    setNotice(`Added obstacle "${obstacleName}" — net treatable area recalculated.`);
  };

  const handleSaveZone = (name: string, color: string, notes: string) => {
    if (!activeField || !draft || draft.kind !== 'zone') return;
    const fieldId = activeField.id;
    const geometry = draft.geometry;
    const zoneName = name.trim() || 'Management Zone';
    const trimmedNotes = notes.trim();
    commitField(fieldId, (field) => ({
      ...field,
      zones: [
        ...field.zones,
        {
          id: createId('zone'),
          name: zoneName,
          color,
          geometry,
          netAreaAcres: 0,
          soilNotes: trimmedNotes ? trimmedNotes : undefined,
          observedYieldInZone: null,
          referenceYield: null,
        },
      ],
    }));
    setDraft(null);
    setNotice(`Added management zone "${zoneName}" — zone acres clipped to net treatable area.`);
  };

  const handleStagingChange = (point: StagingPoint) => {
    if (!activeField) return;
    const fieldId = activeField.id;
    commitField(fieldId, (field) => ({ ...field, stagingPoint: point }));
    setNotice('Staging pin updated — average ferry distance recalculated.');
  };

  const handleUpdateGeometry = (target: GeometryTarget, geometry: GeoPolygon) => {
    if (!activeField || target.kind === 'staging') return;
    const fieldId = activeField.id;
    commitField(fieldId, (field) => {
      if (target.kind === 'boundary') {
        return { ...field, boundary: geometry };
      }
      if (target.kind === 'obstacle') {
        return {
          ...field,
          obstacles: field.obstacles.map((obstacle) =>
            obstacle.id === target.id ? { ...obstacle, geometry } : obstacle
          ),
        };
      }
      return {
        ...field,
        zones: field.zones.map((zone) =>
          zone.id === target.id ? { ...zone, geometry } : zone
        ),
      };
    });
  };

  const handleDeleteFeature = (target: GeometryTarget) => {
    if (!activeField) return;
    const fieldId = activeField.id;
    commitField(fieldId, (field) => {
      if (target.kind === 'boundary') return { ...field, boundary: null };
      if (target.kind === 'staging') return { ...field, stagingPoint: null };
      if (target.kind === 'obstacle') {
        return {
          ...field,
          obstacles: field.obstacles.filter((obstacle) => obstacle.id !== target.id),
        };
      }
      return {
        ...field,
        zones: field.zones.filter((zone) => zone.id !== target.id),
      };
    });
    setNotice('Shape deleted — areas recalculated.');
  };

  const draftDefaultName =
    draft && activeField
      ? draft.kind === 'obstacle'
        ? `${OBSTACLE_KIND_LABELS[obstacleKind]} ${activeField.obstacles.length + 1}`
        : `Zone ${activeField.zones.length + 1}`
      : '';

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <DlsSearchBar onFocusLocation={pushFocus} />

          <DrawingToolbar
            tool={tool}
            onToolChange={handleToolChange}
            obstacleKind={obstacleKind}
            onObstacleKindChange={setObstacleKind}
            zoneColor={zoneColor}
            onZoneColorChange={setZoneColor}
            basemap={basemap}
            onBasemapChange={setBasemap}
            disabled={!activeField}
          />

          {pendingBoundaryReplace && (
            <CalloutBanner tone="warning" title="Replace the existing field boundary?">
              <p>
                Drawing a new boundary replaces the current outer boundary for{' '}
                <strong>{activeField?.name}</strong>. Existing obstacles and management zones
                are kept and clipped to the new boundary.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="danger" onClick={confirmBoundaryReplace}>
                  Replace Boundary
                </Button>
                <Button size="sm" variant="secondary" onClick={cancelBoundaryReplace}>
                  Cancel
                </Button>
              </div>
            </CalloutBanner>
          )}

          {notice && (
            <CalloutBanner tone="info">
              <div className="flex items-start justify-between gap-2">
                <span>{notice}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  aria-label="Dismiss map notice"
                  className="rounded p-0.5 hover:bg-sky-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </CalloutBanner>
          )}

          <div className="relative">
            <FieldMap
              field={activeField}
              tool={tool}
              basemap={basemap}
              obstacleKind={obstacleKind}
              zoneColor={zoneColor}
              focusRequest={focusRequest}
              overlayLayers={activeLayers}
              onToolChange={setTool}
              onCreatePolygon={handleCreatePolygon}
              onStagingChange={handleStagingChange}
              onUpdateGeometry={handleUpdateGeometry}
              onDeleteFeature={handleDeleteFeature}
              onNotice={setNotice}
            />

            {!activeField && (
              <div className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center bg-slate-900/35 p-4">
                <div className="pointer-events-auto max-w-sm rounded-xl bg-white/95 p-4 text-center shadow-lg">
                  <p className="text-sm font-semibold text-slate-800">
                    No active field yet
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Load a Prairie sample field or add a new field in the Field Summary
                    panel to start drawing boundaries, obstacles, management zones, and a
                    staging pin.
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 shadow-sm">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-5 rounded bg-emerald-600" />
              Field boundary
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm border border-rose-700"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(45deg, #ef4444 0 2px, transparent 2px 5px)',
                }}
              />
              Obstacle (deducted)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
              Management zone
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-slate-900" />
              Staging / launch pin
            </span>
            <span className="ml-auto hidden text-slate-400 sm:inline">
              Select / Edit lets you drag vertices and whole shapes.
            </span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-800">Imported Field Data</p>
              <p className="text-[11px] text-slate-500">
                ISOXML, Shapefile, KML/KMZ, GeoJSON, CSV yield points, or a screenshot overlay
              </p>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => setImportOpen(true)}
              disabled={!activeField}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import Data
            </Button>
          </div>

          <LayerPanel
            layers={activeLayers}
            activeImageId={aligningLayer?.id ?? null}
            onToggleVisibility={handleToggleLayerVisibility}
            onOpacityChange={handleLayerOpacityChange}
            onDeleteLayer={handleDeleteLayer}
            onAlignImage={(layerId) => setAlignLayerId(layerId)}
          />

          <FieldSummaryPanel
            onSampleLoaded={(field) => {
              focusOnField(field);
              setTool('select');
              setNotice(`Loaded ${field.name} — zoomed to the field.`);
            }}
            onFieldAdded={(field) =>
              setNotice(`Added "${field.name}". Draw a field boundary to begin.`)
            }
          />
        </div>
      </div>

      {draft && activeField && (
        <DraftShapeModal
          key={`${draft.kind}-${activeField.id}`}
          draft={draft}
          defaultName={draftDefaultName}
          defaultObstacleKind={obstacleKind}
          defaultZoneColor={zoneColor}
          units={workspace.units}
          onCancel={() => setDraft(null)}
          onSaveObstacle={handleSaveObstacle}
          onSaveZone={handleSaveZone}
        />
      )}

      {importOpen && (
        <ImportWizardModal
          open={importOpen}
          field={activeField}
          onClose={() => setImportOpen(false)}
          onImported={(message) => setNotice(message)}
        />
      )}

      <ImageOverlayAligner
        layer={aligningLayer}
        open={Boolean(aligningLayer)}
        onClose={() => setAlignLayerId(null)}
        onChange={handleOverlayPlacementChange}
      />
    </div>
  );
}

export default MapView;
