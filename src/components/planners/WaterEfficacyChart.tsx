import { useMemo } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge, Button, Card, NumberInput } from '../ui';
import { computeEfficacyFactor, generateEfficacyCurveSeries } from '../../engine/efficacyModel';
import { computePastureHerbicideScenario } from '../../engine/plannerMath';
import { ACRES_TO_HA, formatCurrency, gpaToLHa } from '../../engine/units';
import type { CatalogData } from '../../types/catalog';
import type { EquipmentProfile } from '../../types/equipment';
import type { PastureHerbicideScenario } from '../../types/planners';
import type { ScenarioCalculationResult } from '../../types/results';
import type { FieldRecord, UnitSystem } from '../../types/workspace';

export interface WaterEfficacyChartProps {
  /** Resolved scenario whose zonesConfig covers every field zone. */
  scenario: PastureHerbicideScenario;
  field: FieldRecord;
  equipment: EquipmentProfile;
  catalog: CatalogData;
  /** Full current scenario result from computePastureHerbicideScenario(). */
  result: ScenarioCalculationResult;
  units: UnitSystem;
  avgFerryDistM?: number;
  /** Current weighted water volume in US GPA, or null when still blank. */
  currentGpa: number | null;
  overrideEnabled: boolean;
  overridePct: number | null;
  onOverrideEnabledChange: (enabled: boolean) => void;
  onOverridePctChange: (pct: number) => void;
  /** Optional: write a what-if GPA into every zone's water volume. */
  onApplyGpa?: (gpa: number) => void;
  className?: string;
}

const WHAT_IF_GPAS = [3, 5, 8] as const;

interface CurveDatum {
  gpa: number;
  modelEfficacyPct: number;
  effectiveEfficacyPct: number;
  applicationCostPerArea: number | null;
}

interface WhatIfRow {
  gpa: number;
  efficacyPct: number;
  efficacySource: 'model' | 'override';
  costPerAc: number | null;
  loadsRequired: number | null;
  annualBenefitCad: number | null;
  npvCad: number | null;
  roiPct: number | null;
  paybackYears: number | null;
  isComplete: boolean;
  missingReason: string | null;
}

function clampOverride(overrideEnabled: boolean, overridePct: number | null): number | null {
  if (!overrideEnabled || overridePct === null || !Number.isFinite(overridePct)) return null;
  return Math.min(100, Math.max(0, overridePct));
}

function formatPct(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

function formatPayback(years: number | null): string {
  if (years === null || !Number.isFinite(years)) return '—';
  return `${years.toFixed(1)} yr`;
}

function formatGpaLabel(gpa: number | null, units: UnitSystem): string {
  if (gpa === null || !Number.isFinite(gpa) || gpa <= 0) return '—';
  if (units === 'metric') {
    return `${gpaToLHa(gpa).toFixed(1)} L/ha (${gpa.toFixed(2)} GPA)`;
  }
  return `${gpa.toFixed(2)} GPA`;
}

/**
 * Interactive Water Volume vs. Efficacy / Application Cost sensitivity panel for Planner 4.
 * All efficacy values come from `computeEfficacyFactor()` / `generateEfficacyCurveSeries()`
 * and all cost/ROI values come from `computePastureHerbicideScenario()` — no formulas are
 * duplicated in React.
 */
export function WaterEfficacyChart({
  scenario,
  field,
  equipment,
  catalog,
  result,
  units,
  avgFerryDistM = 200,
  currentGpa,
  overrideEnabled,
  overridePct,
  onOverrideEnabledChange,
  onOverridePctChange,
  onApplyGpa,
  className = '',
}: WaterEfficacyChartProps) {
  const clampedOverride = clampOverride(overrideEnabled, overridePct);
  const costAreaUnit = units === 'metric' ? '/ha' : '/ac';

  const convertPerAcre = (perAc: number): number =>
    units === 'metric' ? perAc / ACRES_TO_HA : perAc;

  const curveData = useMemo<CurveDatum[]>(() => {
    const modelSeries = generateEfficacyCurveSeries(10, 0.5);
    return modelSeries
      .filter((point) => point.gpa >= 2 - 1e-9 && point.gpa <= 10 + 1e-9)
      .map((point) => {
        const variant: PastureHerbicideScenario = {
          ...scenario,
          zonesConfig: scenario.zonesConfig.map((zoneConfig) => ({
            ...zoneConfig,
            waterVolumeGpa: point.gpa,
          })),
        };
        const variantResult = computePastureHerbicideScenario(
          variant,
          field,
          equipment,
          catalog,
          avgFerryDistM
        );
        const costPerAc =
          variantResult.flight.isValid && variantResult.totalTreatedAcres > 0
            ? variantResult.totalOwnedJobCostCad / variantResult.totalTreatedAcres
            : null;
        return {
          gpa: point.gpa,
          modelEfficacyPct: point.efficacyPct,
          effectiveEfficacyPct:
            clampedOverride !== null ? clampedOverride : point.efficacyPct,
          applicationCostPerArea:
            costPerAc !== null ? convertPerAcre(costPerAc) : null,
        };
      });
  }, [scenario, field, equipment, catalog, avgFerryDistM, clampedOverride, units]);

  const whatIfRows = useMemo<WhatIfRow[]>(() => {
    return WHAT_IF_GPAS.map((gpa) => {
      const variant: PastureHerbicideScenario = {
        ...scenario,
        zonesConfig: scenario.zonesConfig.map((zoneConfig) => ({
          ...zoneConfig,
          waterVolumeGpa: gpa,
          manualEfficacyOverridePct: clampedOverride,
        })),
      };
      const variantResult = computePastureHerbicideScenario(
        variant,
        field,
        equipment,
        catalog,
        avgFerryDistM
      );
      const efficacy = computeEfficacyFactor(gpa, clampedOverride);
      const costPerAc =
        variantResult.flight.isValid && variantResult.totalTreatedAcres > 0
          ? variantResult.totalOwnedJobCostCad / variantResult.totalTreatedAcres
          : null;
      const complete = variantResult.isComplete;
      return {
        gpa,
        efficacyPct: efficacy.factor * 100,
        efficacySource: efficacy.source,
        costPerAc,
        loadsRequired: variantResult.flight.isValid ? variantResult.flight.loadsRequired : null,
        annualBenefitCad: complete ? variantResult.totalAnnualBenefitCad : null,
        npvCad: complete ? variantResult.economicsOwned.npvCad : null,
        roiPct: complete ? variantResult.economicsOwned.roiPct : null,
        paybackYears: complete ? variantResult.economicsOwned.simplePaybackYears : null,
        isComplete: complete,
        missingReason: complete ? null : (variantResult.missingReasons[0] ?? null),
      };
    });
  }, [scenario, field, equipment, catalog, avgFerryDistM, clampedOverride]);

  const modelCurrent =
    currentGpa !== null && Number.isFinite(currentGpa) && currentGpa > 0
      ? computeEfficacyFactor(currentGpa, null)
      : null;
  const activeCurrent =
    currentGpa !== null && Number.isFinite(currentGpa) && currentGpa > 0
      ? computeEfficacyFactor(currentGpa, clampedOverride)
      : null;

  const currentCostPerAc =
    result.flight.isValid && result.totalTreatedAcres > 0
      ? result.totalOwnedJobCostCad / result.totalTreatedAcres
      : null;
  const currentCostPerArea =
    currentCostPerAc !== null ? convertPerAcre(currentCostPerAc) : null;

  const currentInChartRange =
    currentGpa !== null &&
    Number.isFinite(currentGpa) &&
    currentGpa >= 2 - 1e-9 &&
    currentGpa <= 10 + 1e-9;

  const costValues = curveData
    .map((point) => point.applicationCostPerArea)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  if (currentCostPerArea !== null && Number.isFinite(currentCostPerArea)) {
    costValues.push(currentCostPerArea);
  }
  const maxObservedCost = costValues.length > 0 ? Math.max(...costValues) : 0;
  const rightDomainMax = Math.max(10, Math.ceil(maxObservedCost * 1.12));

  const formatXAxisTick = (value: number): string =>
    units === 'metric' ? `${Math.round(gpaToLHa(value))}` : `${value}`;

  const formatTooltipValue = (
    value: number | string | Array<number | string>,
    name?: string | number
  ): string => {
    const raw = Array.isArray(value) ? value[0] : value;
    const numeric = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(numeric)) return '—';
    if (name !== undefined && String(name).toLowerCase().includes('efficacy')) {
      return `${numeric.toFixed(1)}%`;
    }
    return `${formatCurrency(numeric, 2)}${costAreaUnit}`;
  };

  const currentBadge =
    currentGpa !== null && Number.isFinite(currentGpa) && currentGpa > 0 ? (
      <Badge tone="emerald">Current: {formatGpaLabel(currentGpa, units)}</Badge>
    ) : (
      <Badge tone="amber">Enter water volume</Badge>
    );

  return (
    <Card
      title="Water Volume vs. Efficacy & Application Cost"
      subtitle="Dual-axis sensitivity curve across 2–10 US GPA. Efficacy % rises with coverage while total application cost rises as tank loads increase."
      actions={currentBadge}
      className={className}
    >
      <div className="mb-3 flex flex-wrap items-end gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={overrideEnabled}
            onChange={(event) => onOverrideEnabledChange(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          Override Efficacy % Manually
        </label>

        <NumberInput
          id="water-efficacy-manual-override"
          label="Manual Efficacy"
          className="w-40"
          value={overrideEnabled ? (clampedOverride ?? 0) : null}
          onChange={(value) =>
            onOverridePctChange(Math.min(100, Math.max(0, value ?? 0)))
          }
          unit="%"
          min={0}
          max={100}
          step={1}
          allowEmpty={false}
          disabled={!overrideEnabled}
          placeholder={overrideEnabled ? '0–100' : 'Enable override'}
        />

        <div className="min-w-0 flex-1 text-[11px] leading-relaxed text-slate-500">
          <div>
            Model efficacy at current GPA:{' '}
            <span className="font-semibold text-slate-700">
              {modelCurrent ? formatPct(modelCurrent.factor * 100) : '—'}
            </span>
          </div>
          <div>
            {overrideEnabled && clampedOverride !== null ? (
              <span className="font-medium text-amber-700">
                Manual override active — efficacy fixed at {clampedOverride.toFixed(1)}%.
              </span>
            ) : (
              'Check the box to test a custom efficacy assumption (0–100%).'
            )}
          </div>
        </div>
      </div>

      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={curveData}
            margin={{ top: 16, right: 16, bottom: 20, left: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              type="number"
              dataKey="gpa"
              domain={[2, 10]}
              ticks={[2, 3, 4, 5, 6, 7, 8, 9, 10]}
              tickFormatter={formatXAxisTick}
              tick={{ fontSize: 11 }}
              stroke="#94a3b8"
              label={{
                value: `Water Volume (${units === 'metric' ? 'L/ha' : 'US GPA'})`,
                position: 'insideBottom',
                offset: -8,
                fontSize: 11,
                fill: '#64748b',
              }}
            />
            <YAxis
              yAxisId="left"
              domain={[0, 100]}
              tickFormatter={(value: number) => `${value}%`}
              tick={{ fontSize: 11 }}
              stroke="#059669"
              width={48}
              label={{
                value: 'Efficacy %',
                angle: -90,
                position: 'insideLeft',
                fontSize: 11,
                fill: '#047857',
              }}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              domain={[0, rightDomainMax]}
              tickFormatter={(value: number) => `$${value.toFixed(0)}`}
              tick={{ fontSize: 11 }}
              stroke="#d97706"
              width={58}
              label={{
                value: `Application Cost (${costAreaUnit})`,
                angle: 90,
                position: 'insideRight',
                fontSize: 11,
                fill: '#b45309',
              }}
            />
            <Tooltip
              formatter={formatTooltipValue}
              labelFormatter={(label) => `Water volume: ${formatGpaLabel(Number(label), units)}`}
              contentStyle={{ fontSize: 12, borderRadius: 8 }}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />

            <Line
              type="monotone"
              dataKey="effectiveEfficacyPct"
              name={
                clampedOverride !== null
                  ? 'Effective Efficacy % (Override)'
                  : 'Efficacy % (Model)'
              }
              yAxisId="left"
              stroke="#059669"
              strokeWidth={2.5}
              dot={false}
              isAnimationActive={false}
            />
            {clampedOverride !== null && (
              <Line
                type="monotone"
                dataKey="modelEfficacyPct"
                name="Model Efficacy %"
                yAxisId="left"
                stroke="#64748b"
                strokeWidth={1.5}
                strokeDasharray="5 4"
                dot={false}
                isAnimationActive={false}
              />
            )}
            <Line
              type="monotone"
              dataKey="applicationCostPerArea"
              name={`Total Application Cost (${costAreaUnit})`}
              yAxisId="right"
              stroke="#d97706"
              strokeWidth={2}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />

            {currentInChartRange && currentGpa !== null && (
              <ReferenceLine
                x={currentGpa}
                stroke="#0f172a"
                strokeDasharray="4 4"
                label={{
                  value: `Current ${currentGpa.toFixed(2)} GPA`,
                  position: 'insideTopRight',
                  fill: '#0f172a',
                  fontSize: 11,
                }}
              />
            )}
            {currentInChartRange &&
              currentGpa !== null &&
              activeCurrent !== null && (
                <ReferenceDot
                  x={currentGpa}
                  y={activeCurrent.factor * 100}
                  yAxisId="left"
                  r={5}
                  fill="#059669"
                  stroke="#ffffff"
                  label={{
                    value: `${(activeCurrent.factor * 100).toFixed(1)}%`,
                    position: 'top',
                    fill: '#065f46',
                    fontSize: 11,
                  }}
                />
              )}
            {currentInChartRange &&
              currentGpa !== null &&
              currentCostPerArea !== null && (
                <ReferenceDot
                  x={currentGpa}
                  y={currentCostPerArea}
                  yAxisId="right"
                  r={4}
                  fill="#d97706"
                  stroke="#ffffff"
                />
              )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <p className="mt-2 text-[11px] text-slate-500">
        The efficacy curve is generated by <code>generateEfficacyCurveSeries()</code> and the cost
        line re-runs <code>computePastureHerbicideScenario()</code> at each GPA so tank loads,
        ferry/turnaround time, and ownership cost per acre are reflected. Current marker:{' '}
        <span className="font-semibold text-slate-700">
          {formatGpaLabel(currentGpa, units)}
        </span>
        {modelCurrent && (
          <>
            {' '}
            · Model efficacy <span className="font-semibold text-slate-700">
              {formatPct(modelCurrent.factor * 100)}
            </span>
          </>
        )}
        {activeCurrent && clampedOverride !== null && (
          <>
            {' '}
            · Override <span className="font-semibold text-amber-700">
              {formatPct(activeCurrent.factor * 100)}
            </span>
          </>
        )}
      </p>

      <div className="mt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-800">
            What-If Quick Comparison at 3, 5 &amp; 8 GPA
          </h4>
          <span className="text-[11px] text-slate-500">
            Uses your entered product price, forage gain and valuation settings.
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {whatIfRows.map((row) => {
            const isCurrent =
              currentGpa !== null &&
              Number.isFinite(currentGpa) &&
              Math.abs(currentGpa - row.gpa) < 0.05;
            return (
              <div
                key={row.gpa}
                className={`rounded-lg border p-3 ${
                  isCurrent
                    ? 'border-emerald-400 bg-emerald-50/50 ring-1 ring-emerald-300'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{row.gpa} GPA</p>
                    <p className="text-[11px] text-slate-500">
                      {gpaToLHa(row.gpa).toFixed(1)} L/ha · {row.efficacyPct.toFixed(1)}% efficacy
                      {row.efficacySource === 'override' ? ' (override)' : ''}
                    </p>
                  </div>
                  {isCurrent ? (
                    <Badge tone="emerald">Current</Badge>
                  ) : onApplyGpa ? (
                    <Button size="sm" variant="secondary" onClick={() => onApplyGpa(row.gpa)}>
                      Use {row.gpa} GPA
                    </Button>
                  ) : null}
                </div>

                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                  <div>
                    <dt className="text-slate-500">Total cost</dt>
                    <dd className="font-semibold text-slate-800">
                      {row.costPerAc !== null
                        ? `${formatCurrency(convertPerAcre(row.costPerAc), 2)}${costAreaUnit}`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Loads</dt>
                    <dd className="font-semibold text-slate-800">
                      {row.loadsRequired !== null ? row.loadsRequired : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Annual benefit</dt>
                    <dd className="font-semibold text-slate-800">
                      {row.annualBenefitCad !== null
                        ? formatCurrency(row.annualBenefitCad, 0)
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">NPV</dt>
                    <dd
                      className={`font-semibold ${
                        row.npvCad === null
                          ? 'text-slate-800'
                          : row.npvCad >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {row.npvCad !== null ? formatCurrency(row.npvCad, 0) : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">ROI %</dt>
                    <dd
                      className={`font-semibold ${
                        row.roiPct === null
                          ? 'text-slate-800'
                          : row.roiPct >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {formatPct(row.roiPct)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Payback</dt>
                    <dd className="font-semibold text-slate-800">
                      {formatPayback(row.paybackYears)}
                    </dd>
                  </div>
                </dl>

                {!row.isComplete && (
                  <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-[11px] leading-snug text-amber-800">
                    {row.missingReason ??
                      'Complete the Blue Book product rate and forage gain inputs to calculate ROI.'}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

export default WaterEfficacyChart;
