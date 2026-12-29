import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, TrendingUp } from 'lucide-react';
import { Badge, Button, NumberInput } from '../../ui';
import { computeZoneYieldGap } from '../../../gis/yieldGap';
import type { ImportedLayer, YieldGapResult } from '../../../types/layers';
import type { GeoPolygon, ManagementZone } from '../../../types/workspace';

export interface YieldGapPatch {
  expectedYieldGainBuPerAc?: number | null;
  yieldGainAutoCalculated?: boolean;
}

export interface YieldGapBadgeProps {
  zone: ManagementZone;
  boundary: GeoPolygon | null;
  allZones: readonly ManagementZone[];
  yieldLayer: ImportedLayer | null;
  expectedYieldGainBuPerAc: number | null;
  yieldGainAutoCalculated: boolean;
  onChange: (patch: YieldGapPatch) => void;
  className?: string;
}

function formatBu(value: number | null, decimals = 1): string {
  return value !== null && Number.isFinite(value) ? value.toFixed(decimals) : '—';
}

/**
 * Shows the auto-calculated in-zone vs. surrounding reference-ring yield gap from the
 * active field's yield layer. Students can click Apply Auto-Gap to copy the computed
 * gap into the prescription, or switch to Manual Override and type their own gain.
 */
export function YieldGapBadge({
  zone,
  boundary,
  allZones,
  yieldLayer,
  expectedYieldGainBuPerAc,
  yieldGainAutoCalculated,
  onChange,
  className = '',
}: YieldGapBadgeProps) {
  const gapResult = useMemo<YieldGapResult | null>(() => {
    if (!yieldLayer || yieldLayer.role !== 'yield') return null;
    // A 10–200 m reference ring clipped to the field works well for Prairie quarter sections.
    return computeZoneYieldGap(zone, boundary, allZones, yieldLayer, 10, 200);
  }, [zone, boundary, allZones, yieldLayer]);

  const gap = gapResult?.yieldGap ?? null;
  const canApply = gap !== null && Number.isFinite(gap);
  const confidence = gapResult?.confidence ?? 'none';
  const confidenceTone =
    confidence === 'high' ? 'emerald' : confidence === 'low' ? 'amber' : 'neutral';
  const confidenceLabel =
    confidence === 'high'
      ? 'High confidence'
      : confidence === 'low'
        ? 'Low confidence'
        : 'No yield gap';

  const manualValue =
    expectedYieldGainBuPerAc !== null && Number.isFinite(expectedYieldGainBuPerAc)
      ? expectedYieldGainBuPerAc
      : null;

  const gapTone =
    gap !== null && gap > 0
      ? 'text-emerald-700'
      : gap !== null && gap < 0
        ? 'text-rose-700'
        : 'text-slate-800';

  return (
    <div
      className={`rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          <TrendingUp className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          Yield Gap (yield layer)
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={confidenceTone}>
            {confidence === 'high' && (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            )}
            {confidence === 'low' && (
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            )}
            {confidenceLabel}
          </Badge>
          <Badge tone={yieldGainAutoCalculated ? 'emerald' : 'neutral'}>
            {yieldGainAutoCalculated ? 'Auto-Gap applied' : 'Manual override'}
          </Badge>
        </div>
      </div>

      {gapResult ? (
        <>
          <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
            <div>
              <div className="text-[11px] text-slate-500">In-zone mean</div>
              <div className="font-semibold text-slate-800">
                {formatBu(gapResult.inZoneMean)}
                <span className="ml-1 font-normal text-slate-400">bu/ac</span>
              </div>
              <div className="text-[10px] text-slate-400">
                {gapResult.inZoneCount} point{gapResult.inZoneCount === 1 ? '' : 's'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Reference mean</div>
              <div className="font-semibold text-slate-800">
                {formatBu(gapResult.referenceMean)}
                <span className="ml-1 font-normal text-slate-400">bu/ac</span>
              </div>
              <div className="text-[10px] text-slate-400">
                {gapResult.referenceCount} point{gapResult.referenceCount === 1 ? '' : 's'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Yield gap</div>
              <div className={`font-semibold ${gapTone}`}>
                {gap !== null ? `+${formatBu(gap)}` : '—'}
                <span className="ml-1 font-normal text-slate-400">bu/ac</span>
              </div>
              <div className="text-[10px] text-slate-400">Reference − in-zone</div>
            </div>
          </div>
          {gapResult.message && (
            <p
              className={`mt-2 text-[11px] leading-snug ${
                confidence === 'low' ? 'text-amber-700' : 'text-slate-500'
              }`}
            >
              {gapResult.message}
            </p>
          )}
        </>
      ) : (
        <p className="mt-2 text-[11px] leading-snug text-slate-500">
          Import a yield map (role: yield) in Field Map &amp; Data to calculate the in-zone vs.
          reference-ring yield gap automatically.
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-end gap-2">
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            if (gap !== null && Number.isFinite(gap)) {
              onChange({ expectedYieldGainBuPerAc: gap, yieldGainAutoCalculated: true });
            }
          }}
          disabled={!canApply}
          title={
            canApply
              ? 'Apply the auto-calculated yield gap to this zone'
              : 'A positive yield gap requires yield points inside the zone and in the reference ring'
          }
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Apply Auto-Gap
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onChange({ yieldGainAutoCalculated: false })}
          disabled={!yieldGainAutoCalculated}
          aria-pressed={!yieldGainAutoCalculated}
          title="Switch to a manual expected yield gain override"
        >
          Manual Override
        </Button>
        <div className="ml-auto w-40">
          <NumberInput
            id={`yield-gain-${zone.id}`}
            label="Expected Yield Gain"
            value={manualValue}
            onChange={(value) =>
              onChange({
                expectedYieldGainBuPerAc:
                  value === null || !Number.isFinite(value) ? null : Math.max(0, value),
                yieldGainAutoCalculated: false,
              })
            }
            unit="bu/ac"
            min={0}
            step="any"
            allowEmpty
          />
        </div>
      </div>

      {gapResult && confidence === 'low' && (
        <p className="mt-1.5 text-[11px] font-medium text-amber-700">
          Low point count — verify the reference ring before relying on this auto-gap.
        </p>
      )}
    </div>
  );
}

export default YieldGapBadge;
