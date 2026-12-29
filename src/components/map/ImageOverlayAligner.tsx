import { useEffect, useState } from 'react';
import { Lock, RotateCcw, Unlock, X } from 'lucide-react';
import { Button, CalloutBanner, Card, NumberInput } from '../ui';
import type { ImageOverlayPlacement, ImportedLayer } from '../../types/layers';

const METERS_PER_DEG_LAT = 111319.9;
const MAX_NUDGE_M = 250;
const MIN_SIZE_M = 10;
const MAX_SIZE_M = 5000;

interface AlignerDraft {
  northM: number;
  eastM: number;
  widthM: number;
  heightM: number;
  rotationDeg: number;
  opacityPct: number;
}

interface RangeControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  ariaLabel: string;
}

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  disabled = false,
  ariaLabel,
}: RangeControlProps) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700">{label}</span>
        <span className="text-[11px] tabular-nums text-slate-500">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        disabled={disabled}
        aria-label={ariaLabel}
        className="h-1.5 w-full cursor-pointer accent-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
      />
    </div>
  );
}

export interface ImageOverlayAlignerProps {
  layer: ImportedLayer | null;
  open: boolean;
  onClose: () => void;
  /** Persists an updated placement through the workspace store (IndexedDB). */
  onChange: (layerId: string, placement: ImageOverlayPlacement) => void;
}

export function ImageOverlayAligner({ layer, open, onClose, onChange }: ImageOverlayAlignerProps) {
  const placement = layer?.format === 'image_overlay' ? layer.imageOverlay : undefined;
  const [baseCenter, setBaseCenter] = useState<{ lat: number; lon: number } | null>(null);
  const [initialDraft, setInitialDraft] = useState<AlignerDraft>({
    northM: 0,
    eastM: 0,
    widthM: 100,
    heightM: 100,
    rotationDeg: 0,
    opacityPct: 65,
  });
  const [draft, setDraft] = useState<AlignerDraft>(initialDraft);
  const [locked, setLocked] = useState(false);
  const [loadedLayerId, setLoadedLayerId] = useState<string | null>(null);

  // Capture a fresh baseline whenever the modal opens for a new image layer.
  useEffect(() => {
    if (!open) {
      setLoadedLayerId(null);
      return;
    }
    if (!layer || !placement) return;
    if (loadedLayerId === layer.id) return;

    const snapshot: AlignerDraft = {
      northM: 0,
      eastM: 0,
      widthM: placement.widthM,
      heightM: placement.heightM,
      rotationDeg: placement.rotationDeg,
      opacityPct: Math.round(placement.opacity * 100),
    };
    setLoadedLayerId(layer.id);
    setBaseCenter({ lat: placement.centerLat, lon: placement.centerLon });
    setInitialDraft(snapshot);
    setDraft(snapshot);
    setLocked(false);
  }, [open, layer, placement, loadedLayerId]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || !layer || !placement) return null;

  const dataUrl = placement.dataUrl;

  const emit = (next: AlignerDraft): void => {
    setDraft(next);
    if (!baseCenter) return;
    const mPerDegLon = Math.max(
      METERS_PER_DEG_LAT * Math.cos((baseCenter.lat * Math.PI) / 180),
      1e-6,
    );
    onChange(layer.id, {
      dataUrl,
      centerLat: baseCenter.lat + next.northM / METERS_PER_DEG_LAT,
      centerLon: baseCenter.lon + next.eastM / mPerDegLon,
      widthM: Math.max(MIN_SIZE_M, next.widthM),
      heightM: Math.max(MIN_SIZE_M, next.heightM),
      rotationDeg: next.rotationDeg,
      opacity: Math.min(1, Math.max(0, next.opacityPct / 100)),
    });
  };

  const patch = (changes: Partial<AlignerDraft>): void => {
    emit({ ...draft, ...changes });
  };

  const mPerDegLon = baseCenter
    ? Math.max(METERS_PER_DEG_LAT * Math.cos((baseCenter.lat * Math.PI) / 180), 1e-6)
    : METERS_PER_DEG_LAT;
  const centerLat = (baseCenter?.lat ?? placement.centerLat) + draft.northM / METERS_PER_DEG_LAT;
  const centerLon = (baseCenter?.lon ?? placement.centerLon) + draft.eastM / mPerDegLon;

  const nudgeText = (value: number, positive: string, negative: string): string => {
    if (Math.abs(value) < 0.05) return '0 m';
    return `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(0)} m ${value > 0 ? positive : negative}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Align image overlay"
    >
      <Card
        title="Align Image Overlay"
        subtitle={layer.name}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto"
        actions={
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close aligner">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex h-32 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
            <img
              src={dataUrl}
              alt={`Preview of ${layer.name}`}
              draggable={false}
              className="max-h-28 max-w-full object-contain"
              style={{
                opacity: Math.min(1, Math.max(0, draft.opacityPct / 100)),
                transform: `rotate(${draft.rotationDeg}deg)`,
                transformOrigin: 'center center',
              }}
            />
          </div>

          <CalloutBanner tone="info">
            Nudge and scale the screenshot until field edges line up with the boundary. Changes
            save automatically to this field in browser storage.
          </CalloutBanner>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] tabular-nums text-slate-600">
              Center: <strong>{centerLat.toFixed(6)}</strong>,{' '}
              <strong>{centerLon.toFixed(6)}</strong>
            </p>
          </div>

          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Position nudge
              </h4>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => patch({ northM: 0, eastM: 0 })}
                disabled={locked || (draft.northM === 0 && draft.eastM === 0)}
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset nudge
              </Button>
            </div>
            <RangeControl
              label="N/S nudge (meters)"
              value={draft.northM}
              min={-MAX_NUDGE_M}
              max={MAX_NUDGE_M}
              step={1}
              display={nudgeText(draft.northM, 'N', 'S')}
              onChange={(value) => patch({ northM: value })}
              disabled={locked}
              ariaLabel="North / south nudge in meters"
            />
            <RangeControl
              label="E/W nudge (meters)"
              value={draft.eastM}
              min={-MAX_NUDGE_M}
              max={MAX_NUDGE_M}
              step={1}
              display={nudgeText(draft.eastM, 'E', 'W')}
              onChange={(value) => patch({ eastM: value })}
              disabled={locked}
              ariaLabel="East / west nudge in meters"
            />
          </section>

          <section className="flex flex-col gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Size &amp; rotation
            </h4>
            <RangeControl
              label="Width (m)"
              value={Math.min(MAX_SIZE_M, Math.max(MIN_SIZE_M, draft.widthM))}
              min={MIN_SIZE_M}
              max={MAX_SIZE_M}
              step={1}
              display={`${Math.round(draft.widthM)} m`}
              onChange={(value) => patch({ widthM: value })}
              disabled={locked}
              ariaLabel="Image overlay width in meters"
            />
            <RangeControl
              label="Height (m)"
              value={Math.min(MAX_SIZE_M, Math.max(MIN_SIZE_M, draft.heightM))}
              min={MIN_SIZE_M}
              max={MAX_SIZE_M}
              step={1}
              display={`${Math.round(draft.heightM)} m`}
              onChange={(value) => patch({ heightM: value })}
              disabled={locked}
              ariaLabel="Image overlay height in meters"
            />
            <RangeControl
              label="Rotation (deg)"
              value={draft.rotationDeg}
              min={-180}
              max={180}
              step={0.5}
              display={`${draft.rotationDeg.toFixed(1)}°`}
              onChange={(value) => patch({ rotationDeg: value })}
              disabled={locked}
              ariaLabel="Image overlay rotation in degrees"
            />
            <div className="grid grid-cols-3 gap-2">
              <NumberInput
                id="aligner-width"
                label="Width"
                value={Math.round(draft.widthM)}
                min={MIN_SIZE_M}
                max={MAX_SIZE_M}
                step={1}
                unit="m"
                disabled={locked}
                allowEmpty={false}
                onChange={(value) => {
                  if (value !== null) patch({ widthM: value });
                }}
              />
              <NumberInput
                id="aligner-height"
                label="Height"
                value={Math.round(draft.heightM)}
                min={MIN_SIZE_M}
                max={MAX_SIZE_M}
                step={1}
                unit="m"
                disabled={locked}
                allowEmpty={false}
                onChange={(value) => {
                  if (value !== null) patch({ heightM: value });
                }}
              />
              <NumberInput
                id="aligner-rotation"
                label="Rotation"
                value={Number(draft.rotationDeg.toFixed(1))}
                min={-180}
                max={180}
                step={0.5}
                unit="°"
                disabled={locked}
                allowEmpty={false}
                onChange={(value) => {
                  if (value !== null) patch({ rotationDeg: value });
                }}
              />
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Display
            </h4>
            <RangeControl
              label="Opacity (%)"
              value={draft.opacityPct}
              min={0}
              max={100}
              step={1}
              display={`${draft.opacityPct}%`}
              onChange={(value) => patch({ opacityPct: value })}
              ariaLabel="Image overlay opacity percent"
            />
          </section>

          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              {locked ? (
                <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              ) : (
                <Unlock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              )}
              Lock position, scale &amp; rotation
            </span>
            <input
              type="checkbox"
              checked={locked}
              onChange={(event) => setLocked(event.target.checked)}
              className="h-4 w-4 accent-emerald-600"
              aria-label="Lock image overlay position, scale and rotation"
            />
          </label>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => emit(initialDraft)}
              disabled={locked}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset all
            </Button>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default ImageOverlayAligner;
