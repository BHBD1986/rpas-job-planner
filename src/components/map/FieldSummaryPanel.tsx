import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Pencil,
  Plus,
  Trash2,
  Truck,
  Wheat,
  X,
} from 'lucide-react';
import { Badge, Button, CalloutBanner, Card } from '../ui';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId } from '../../store/defaults';
import {
  SAMPLE_DATASETS,
  sampleToFieldRecord,
  type SampleDataset,
} from '../../data/sampleDatasets';
import {
  calcAverageFerryDistanceM,
  calcTotalObstacleAcres,
  calcZoneCoverageSummary,
} from '../../gis/geometryOps';
import { formatArea, mToFt } from '../../engine/units';
import type { FieldRecord, GeoPolygon } from '../../types';

export interface FieldSummaryPanelProps {
  onSampleLoaded?: (field: FieldRecord) => void;
  onFieldAdded?: (field: FieldRecord) => void;
  className?: string;
}

const SAMPLE_BUTTON_LABELS: Record<string, string> = {
  'sample-vermilion-ab-crop': 'Vermilion Crop AB',
  'sample-lloydminster-sk-pasture': 'Lloydminster Pasture SK',
  'sample-brandon-mb-grain': 'Brandon Crop MB',
};

function sampleButtonLabel(sample: SampleDataset): string {
  return SAMPLE_BUTTON_LABELS[sample.id] ?? `${sample.shortName} ${sample.province}`;
}

export function FieldSummaryPanel({
  onSampleLoaded,
  onFieldAdded,
  className = '',
}: FieldSummaryPanelProps) {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const addField = useWorkspaceStore((s) => s.addField);
  const updateField = useWorkspaceStore((s) => s.updateField);
  const deleteField = useWorkspaceStore((s) => s.deleteField);
  const setActiveField = useWorkspaceStore((s) => s.setActiveField);

  const activeField =
    workspace.fields.find((field) => field.id === workspace.activeFieldId) ?? null;
  const units = workspace.units;

  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    setRenaming(false);
    setNameDraft(activeField?.name ?? '');
  }, [activeField?.id, activeField?.name]);

  const grossAcres = activeField?.grossAreaAcres ?? 0;
  const obstacleAcres = activeField ? calcTotalObstacleAcres(activeField) : 0;
  const netAcres = activeField?.netTreatableAcres ?? 0;
  const zoneCoverage = activeField
    ? calcZoneCoverageSummary(activeField)
    : { zonedAcres: 0, unzonedAcres: 0 };

  const ferryTargets: GeoPolygon[] = activeField
    ? activeField.zones.length > 0
      ? activeField.zones.map((zone) => zone.geometry)
      : activeField.boundary
        ? [activeField.boundary]
        : []
    : [];
  const hasFerry =
    Boolean(activeField?.stagingPoint) && ferryTargets.length > 0;
  const avgFerryM =
    hasFerry && activeField?.stagingPoint
      ? calcAverageFerryDistanceM(activeField.stagingPoint, ferryTargets)
      : 0;
  const avgFerryFt = Math.round(mToFt(avgFerryM));
  const ferryDisplay = hasFerry
    ? units === 'metric'
      ? `${avgFerryM} m (${avgFerryFt} ft)`
      : `${avgFerryFt} ft (${avgFerryM} m)`
    : '—';

  const metrics: ReadonlyArray<{ label: string; value: string; valueClass: string }> = [
    { label: 'Gross', value: formatArea(grossAcres, units), valueClass: 'text-slate-800' },
    { label: 'Obstacle', value: formatArea(obstacleAcres, units), valueClass: 'text-rose-700' },
    {
      label: 'Net Treatable',
      value: formatArea(netAcres, units),
      valueClass: 'text-emerald-700',
    },
    {
      label: 'Zoned',
      value: formatArea(zoneCoverage.zonedAcres, units),
      valueClass: 'text-sky-700',
    },
    {
      label: 'Unzoned',
      value: formatArea(zoneCoverage.unzonedAcres, units),
      valueClass: 'text-slate-700',
    },
    {
      label: 'Avg Ferry Distance',
      value: ferryDisplay,
      valueClass: 'text-amber-700',
    },
  ];

  const handleAddField = () => {
    const now = new Date().toISOString();
    const newField: FieldRecord = {
      id: createId('field'),
      name: `New Field ${workspace.fields.length + 1}`,
      province: 'AB',
      cropOrPastureType: 'Crop land',
      boundary: null,
      grossAreaAcres: 0,
      netTreatableAcres: 0,
      obstacles: [],
      zones: [],
      stagingPoint: null,
      layers: [],
      scenarios: [],
      createdAt: now,
      updatedAt: now,
    };
    addField(newField);
    onFieldAdded?.(newField);
  };

  const startRename = () => {
    if (!activeField) return;
    setNameDraft(activeField.name);
    setRenaming(true);
  };

  const cancelRename = () => {
    setRenaming(false);
    setNameDraft(activeField?.name ?? '');
  };

  const handleRenameSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeField) return;
    const trimmed = nameDraft.trim();
    if (trimmed) {
      const fieldId = activeField.id;
      updateField(fieldId, (field) => ({ ...field, name: trimmed }));
    }
    setRenaming(false);
  };

  const handleDeleteField = () => {
    if (!activeField) return;
    deleteField(activeField.id);
  };

  const handleLoadSample = (sample: SampleDataset) => {
    const existing = workspace.fields.find((field) => field.id === sample.id);
    if (existing) {
      setActiveField(existing.id);
      onSampleLoaded?.(existing);
      return;
    }
    const record = sampleToFieldRecord(sample);
    addField(record);
    onSampleLoaded?.(record);
  };

  return (
    <Card
      title="Field Summary"
      subtitle={
        activeField
          ? `${activeField.province} · ${activeField.cropOrPastureType}`
          : 'Prairie field workspace'
      }
      actions={activeField ? <Badge tone="emerald">{activeField.province}</Badge> : undefined}
      className={className}
    >
      <div className="flex flex-col gap-4">
        {activeField ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            {renaming ? (
              <form onSubmit={handleRenameSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="Field name"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') cancelRename();
                  }}
                  autoFocus
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
                <Button type="submit" size="sm" variant="primary" aria-label="Save field name">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={cancelRename}
                  aria-label="Cancel rename"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </form>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">
                    {activeField.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {activeField.legalLandDesc
                      ? `${activeField.legalLandDesc} · `
                      : ''}
                    {activeField.cropOrPastureType}
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : (
          <CalloutBanner tone="info">
            No active field yet. Load one of the Prairie sample fields below or add a new
            blank field, then draw its boundary on the map.
          </CalloutBanner>
        )}

        <div>
          <label
            htmlFor="field-summary-switch"
            className="text-xs font-medium text-slate-700"
          >
            Switch Field
          </label>
          <select
            id="field-summary-switch"
            aria-label="Switch active field"
            value={activeField?.id ?? ''}
            onChange={(e) => setActiveField(e.target.value || null)}
            disabled={workspace.fields.length === 0}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
          >
            {workspace.fields.length === 0 ? (
              <option value="">No fields yet</option>
            ) : (
              workspace.fields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.name} ({field.province})
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={handleAddField}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Field
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={startRename}
            disabled={!activeField || renaming}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Rename
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={handleDeleteField}
            disabled={!activeField}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete Field
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
            >
              <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                {metric.label}
              </p>
              <p className={`mt-0.5 text-sm font-semibold ${metric.valueClass}`}>
                {metric.value}
              </p>
            </div>
          ))}
        </div>

        {activeField && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="min-w-0">
              {activeField.stagingPoint ? (
                <>
                  <p className="font-semibold">Staging pin</p>
                  <p className="mt-0.5 break-words text-[11px] text-amber-800">
                    {activeField.stagingPoint.label || 'Staging / launch point'}
                  </p>
                  <p className="mt-1 text-[11px] text-amber-800">
                    Mean distance to{' '}
                    {activeField.zones.length > 0 ? 'zone centers' : 'field center'}:{' '}
                    <strong>{ferryDisplay}</strong>
                  </p>
                </>
              ) : (
                <p>
                  No staging pin yet. Choose <strong>Staging Pin</strong> in the drawing
                  toolbar and click the map to update average ferry distance.
                </p>
              )}
            </div>
          </div>
        )}

        <div>
          <p className="text-xs font-semibold text-slate-700">Quick-Load Sample Field</p>
          <div className="mt-1.5 flex flex-col gap-1.5">
            {SAMPLE_DATASETS.map((sample) => (
              <Button
                key={sample.id}
                size="sm"
                variant="secondary"
                onClick={() => handleLoadSample(sample)}
                className="justify-start"
                title={`${sample.name} — ${sample.legalLandDesc}`}
              >
                <Wheat className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                {sampleButtonLabel(sample)}
              </Button>
            ))}
          </div>
        </div>

        {activeField && activeField.zones.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-700">
              Management Zones ({activeField.zones.length})
            </p>
            <ul className="mt-1.5 space-y-1">
              {activeField.zones.map((zone) => (
                <li
                  key={zone.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2 py-1 text-[11px]"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: zone.color }}
                    />
                    <span className="truncate text-slate-700">{zone.name}</span>
                  </span>
                  <span className="shrink-0 font-medium text-slate-600">
                    {formatArea(zone.netAreaAcres, units)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeField && activeField.obstacles.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-700">
              Obstacles ({activeField.obstacles.length})
            </p>
            <ul className="mt-1.5 space-y-1">
              {activeField.obstacles.map((obstacle) => (
                <li
                  key={obstacle.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-rose-100 bg-rose-50/60 px-2 py-1 text-[11px]"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-rose-700 bg-rose-400" />
                    <span className="truncate text-slate-700">
                      {obstacle.name}{' '}
                      <span className="text-slate-400">({obstacle.kind})</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-medium text-rose-700">
                    {formatArea(obstacle.areaAcres, units)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

export default FieldSummaryPanel;
