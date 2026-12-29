import { useState } from 'react';
import {
  Ban,
  Layers,
  MousePointer2,
  Pentagon,
  Trash2,
  Truck,
} from 'lucide-react';
import { Button } from '../ui';
import type { ObstacleKind } from '../../types';

export type MapTool = 'select' | 'boundary' | 'obstacle' | 'zone' | 'staging' | 'delete';

export type BasemapId = 'esri' | 'osm' | 'topo';

export const ZONE_COLOR_PALETTE = [
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#f59e0b', // amber
  '#10b981', // emerald
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#f97316', // orange
  '#84cc16', // lime
] as const;

export const DEFAULT_ZONE_COLOR: string = ZONE_COLOR_PALETTE[0];

export const OBSTACLE_KIND_OPTIONS: ReadonlyArray<{ value: ObstacleKind; label: string }> = [
  { value: 'slough', label: 'Slough' },
  { value: 'bush', label: 'Bush' },
  { value: 'powerline', label: 'Powerline' },
  { value: 'yard', label: 'Yard' },
  { value: 'setback', label: 'Setback' },
  { value: 'other', label: 'Other' },
];

export const OBSTACLE_KIND_LABELS: Record<ObstacleKind, string> = {
  slough: 'Slough',
  bush: 'Bush',
  powerline: 'Powerline',
  yard: 'Yard',
  setback: 'Setback',
  other: 'Other',
};

export const BASEMAP_OPTIONS: ReadonlyArray<{ id: BasemapId; label: string }> = [
  { id: 'esri', label: 'Esri World Imagery' },
  { id: 'osm', label: 'OpenStreetMap' },
  { id: 'topo', label: 'OpenTopoMap' },
];

interface ToolButtonConfig {
  id: MapTool;
  label: string;
  title: string;
  icon: typeof MousePointer2;
}

const TOOL_BUTTONS: ReadonlyArray<ToolButtonConfig> = [
  {
    id: 'select',
    label: 'Select / Edit',
    title: 'Select / Edit: drag vertices or whole shapes',
    icon: MousePointer2,
  },
  {
    id: 'boundary',
    label: 'Field Boundary',
    title: 'Draw field boundary (replaces an existing boundary after confirmation)',
    icon: Pentagon,
  },
  {
    id: 'obstacle',
    label: 'Obstacle',
    title: 'Draw impassable obstacle: slough, bush, powerline, yard, setback, or other',
    icon: Ban,
  },
  {
    id: 'zone',
    label: 'Management Zone',
    title: 'Draw management zone with a distinct color',
    icon: Layers,
  },
  {
    id: 'staging',
    label: 'Staging Pin',
    title: 'Place staging / truck launch pin',
    icon: Truck,
  },
  {
    id: 'delete',
    label: 'Delete Shape',
    title: 'Delete a shape or the staging pin',
    icon: Trash2,
  },
];

const TOOL_HINTS: Record<MapTool, string> = {
  select:
    'Drag vertices or whole shapes to adjust geometry. Areas recalculate and save automatically.',
  boundary:
    'Click to place boundary vertices; click the first vertex or double-click to finish. One outer boundary per field.',
  obstacle:
    'Draw a polygon around an impassable area. It is subtracted from gross area and clipped out of management zones.',
  zone:
    'Draw a prescription zone, then name it and pick a distinct color. Overlapping obstacles are excluded from zone acres.',
  staging:
    'Click the map to set the truck / RPAS launch point. Average ferry distance updates immediately.',
  delete: 'Click the trash icon on a shape, or click the staging pin, to remove it.',
};

export interface DrawingToolbarProps {
  tool?: MapTool;
  onToolChange?: (tool: MapTool) => void;
  obstacleKind?: ObstacleKind;
  onObstacleKindChange?: (kind: ObstacleKind) => void;
  zoneColor?: string;
  onZoneColorChange?: (color: string) => void;
  basemap?: BasemapId;
  onBasemapChange?: (basemap: BasemapId) => void;
  /** Disable map drawing modes (for example when no field is active). Basemap switching stays available. */
  disabled?: boolean;
  className?: string;
}

export function DrawingToolbar({
  tool,
  onToolChange,
  obstacleKind,
  onObstacleKindChange,
  zoneColor,
  onZoneColorChange,
  basemap,
  onBasemapChange,
  disabled = false,
  className = '',
}: DrawingToolbarProps) {
  const [internalTool, setInternalTool] = useState<MapTool>('select');
  const [internalObstacleKind, setInternalObstacleKind] = useState<ObstacleKind>('slough');
  const [internalZoneColor, setInternalZoneColor] = useState<string>(DEFAULT_ZONE_COLOR);
  const [internalBasemap, setInternalBasemap] = useState<BasemapId>('esri');

  const activeTool = tool ?? internalTool;
  const activeObstacleKind = obstacleKind ?? internalObstacleKind;
  const activeZoneColor = zoneColor ?? internalZoneColor;
  const activeBasemap = basemap ?? internalBasemap;

  const selectTool = (next: MapTool) => {
    if (disabled) return;
    if (tool === undefined) setInternalTool(next);
    onToolChange?.(next);
  };

  const selectObstacleKind = (next: ObstacleKind) => {
    if (obstacleKind === undefined) setInternalObstacleKind(next);
    onObstacleKindChange?.(next);
  };

  const selectZoneColor = (next: string) => {
    if (zoneColor === undefined) setInternalZoneColor(next);
    onZoneColorChange?.(next);
  };

  const selectBasemap = (next: BasemapId) => {
    if (basemap === undefined) setInternalBasemap(next);
    onBasemapChange?.(next);
  };

  return (
    <div
      className={`flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-sm ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">Drawing Tools</span>
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Basemap switcher"
        >
          <span className="text-[11px] font-medium text-slate-500">Basemap:</span>
          {BASEMAP_OPTIONS.map((option) => {
            const isActive = activeBasemap === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => selectBasemap(option.id)}
                aria-pressed={isActive}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Map drawing modes"
      >
        {TOOL_BUTTONS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTool === item.id;
          const activeVariant = item.id === 'delete' ? 'danger' : 'primary';
          return (
            <Button
              key={item.id}
              size="sm"
              variant={isActive ? activeVariant : 'secondary'}
              onClick={() => selectTool(item.id)}
              disabled={disabled}
              aria-pressed={isActive}
              title={item.title}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {item.label}
            </Button>
          );
        })}
      </div>

      {activeTool === 'obstacle' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-rose-50/70 px-2.5 py-2">
          <label
            htmlFor="map-obstacle-kind"
            className="text-xs font-medium text-rose-900"
          >
            Obstacle kind
          </label>
          <select
            id="map-obstacle-kind"
            value={activeObstacleKind}
            onChange={(e) => selectObstacleKind(e.target.value as ObstacleKind)}
            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs text-slate-800 shadow-sm focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-200"
          >
            {OBSTACLE_KIND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-rose-800">
            Saved as a red hatched polygon and excluded from net treatable acres.
          </span>
        </div>
      )}

      {activeTool === 'zone' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-sky-50/70 px-2.5 py-2">
          <span className="text-xs font-medium text-sky-900">Zone color</span>
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Zone color palette"
          >
            {ZONE_COLOR_PALETTE.map((color) => {
              const isSelected = activeZoneColor.toLowerCase() === color.toLowerCase();
              return (
                <button
                  key={color}
                  type="button"
                  onClick={() => selectZoneColor(color)}
                  aria-label={`Zone color ${color}`}
                  aria-pressed={isSelected}
                  title={color}
                  className={`h-6 w-6 rounded-full border-2 transition-transform ${
                    isSelected
                      ? 'scale-110 border-slate-800 ring-2 ring-sky-300'
                      : 'border-white shadow'
                  }`}
                  style={{ backgroundColor: color }}
                />
              );
            })}
          </div>
          <span className="text-[11px] text-sky-800">
            Pick a distinct color for each prescription zone.
          </span>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-slate-500">
        {disabled
          ? 'Load a sample field or add a new field in the Field Summary panel to enable drawing tools.'
          : TOOL_HINTS[activeTool]}
      </p>
    </div>
  );
}

export default DrawingToolbar;
