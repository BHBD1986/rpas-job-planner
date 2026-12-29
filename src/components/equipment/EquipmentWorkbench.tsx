import { useMemo, useState, type ReactNode } from 'react';
import { Calculator, ExternalLink, RotateCcw, Scale, Tractor } from 'lucide-react';
import { Badge, Button, CalloutBanner, Card, NumberInput } from '../ui';
import { OwnershipForm } from './OwnershipForm';
import { CustomApplicatorForm } from './CustomApplicatorForm';
import { OwnershipCharts } from './OwnershipCharts';
import { computeFlightMetrics } from '../../engine/flightPhysicsEngine';
import {
  computeOwnershipCosts,
  generateBreakEvenSeries,
  resolveEffectiveAircraft,
} from '../../engine/ownershipEngine';
import { formatCurrency } from '../../engine/units';
import {
  BASE_CATALOG,
  getAircraftById,
  getEffectiveCatalog,
} from '../../data/catalogHelpers';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { OwnershipCostResult } from '../../types/results';

type RateBasis = 'spray' | 'spread' | 'seed';

const RATE_BASIS_OPTIONS: ReadonlyArray<{ value: RateBasis; label: string }> = [
  { value: 'spray', label: 'Spray ($/ac)' },
  { value: 'spread', label: 'Spread ($/ac)' },
  { value: 'seed', label: 'Pasture Seeding ($/ac)' },
];

interface KpiCardProps {
  label: string;
  value: string;
  sub?: string;
  badge?: ReactNode;
  valueClassName?: string;
}

function KpiCard({ label, value, sub, badge, valueClassName = 'text-slate-900' }: KpiCardProps) {
  return (
    <Card className="h-full">
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </div>
        {badge}
      </div>
      <div className={`mt-1.5 text-xl font-bold leading-tight ${valueClassName}`.trim()}>
        {value}
      </div>
      {sub && <div className="mt-1 text-[11px] leading-snug text-slate-500">{sub}</div>}
    </Card>
  );
}

function CapExSummaryCard({ result }: { result: OwnershipCostResult }) {
  const rows: ReadonlyArray<{ label: string; value: number }> = [
    { label: 'Airframe', value: result.capEx.airframe },
    { label: 'Payload kits (spray / spreader)', value: result.capEx.payloadKits },
    { label: 'Batteries', value: result.capEx.batteries },
    { label: 'Charger', value: result.capEx.charger },
    { label: 'Generator', value: result.capEx.generator },
    { label: 'Mixing / tender system', value: result.capEx.mixingSystem },
    { label: 'Truck & trailer', value: result.capEx.truckTrailer },
  ];
  return (
    <Card
      title="Capital Cost (CapEx) Breakdown"
      subtitle="Total purchase cost of the RPAS system, power infrastructure, tender equipment, and vehicle allocation."
      actions={<Badge tone="emerald">{formatCurrency(result.capEx.totalCapEx, 0)} CAD</Badge>}
    >
      <div className="grid grid-cols-1 gap-x-8 gap-y-1.5 sm:grid-cols-2">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-3 border-b border-slate-100 py-1 text-xs"
          >
            <span className="text-slate-600">{row.label}</span>
            <span className="font-medium text-slate-800">{formatCurrency(row.value, 0)}</span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 py-1.5 text-xs font-semibold sm:col-span-2">
          <span className="text-slate-800">Total System CapEx</span>
          <span className="text-emerald-700">{formatCurrency(result.capEx.totalCapEx, 0)}</span>
        </div>
      </div>
    </Card>
  );
}

export function EquipmentWorkbench() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const setEquipmentMode = useWorkspaceStore((s) => s.setEquipmentMode);
  const updateOwnership = useWorkspaceStore((s) => s.updateOwnership);
  const updateCustomRpas = useWorkspaceStore((s) => s.updateCustomRpas);
  const setCatalogModalOpen = useWorkspaceStore((s) => s.setCatalogModalOpen);

  const [rateBasis, setRateBasis] = useState<RateBasis>('spray');
  const [workRateOverride, setWorkRateOverride] = useState<number | null>(null);

  const catalog = useMemo(
    () => getEffectiveCatalog(workspace.catalogOverrides ?? {}),
    [workspace.catalogOverrides],
  );

  const { mode, ownership, customRpas } = workspace.equipment;

  const baseAircraft = useMemo(() => {
    const found = getAircraftById(catalog, ownership.aircraftId);
    return found ?? catalog.aircraft[0] ?? BASE_CATALOG.aircraft[0]!;
  }, [catalog, ownership.aircraftId]);

  const effectiveAircraft = useMemo(
    () => resolveEffectiveAircraft(baseAircraft, ownership.customAircraftOverride),
    [baseAircraft, ownership.customAircraftOverride],
  );

  // Benchmark effective work rate from flightPhysicsEngine (sprayer at 10 GPA, 300 m ferry).
  const benchmarkWorkRate = useMemo(() => {
    const flight = computeFlightMetrics({
      mode: 'sprayer',
      aircraft: effectiveAircraft,
      treatedAcres: 100,
      waterVolumeGpa: 10,
      materialDensityKgPerL: 1.0,
      avgFerryDistM: 300,
      turnaroundMin: ownership.turnaroundMin,
    });
    return flight.isValid ? flight.effectiveAcPerHr : 0;
  }, [effectiveAircraft, ownership.turnaroundMin]);

  const workRateAcPerHr = workRateOverride ?? benchmarkWorkRate;

  const customRatePerAc =
    rateBasis === 'spray'
      ? customRpas.sprayRatePerAc
      : rateBasis === 'spread'
        ? customRpas.spreadRatePerAc
        : customRpas.seedingRatePerAc;

  const customRateLabel =
    rateBasis === 'spray'
      ? 'Custom spray rate'
      : rateBasis === 'spread'
        ? 'Custom spread rate'
        : 'Custom seeding rate';

  const result = useMemo(
    () => computeOwnershipCosts(ownership, baseAircraft, workRateAcPerHr, customRatePerAc),
    [ownership, baseAircraft, workRateAcPerHr, customRatePerAc],
  );

  const breakEvenSeries = useMemo(
    () => generateBreakEvenSeries(result, customRatePerAc),
    [result, customRatePerAc],
  );

  const ownedCheaper = result.totalCostPerAc <= customRatePerAc;
  const perAcreDifference = result.totalCostPerAc - customRatePerAc;
  const acresToBreakEven =
    result.breakEvenAcres !== null ? result.breakEvenAcres - result.annualAcres : null;

  return (
    <div className="space-y-4">
      <Card
        title="Equipment & Ownership Workbench"
        subtitle="Decide whether to buy and operate an RPAS or hire a custom applicator. All costs update live from the current price catalog."
        actions={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setCatalogModalOpen(true)}
            title="Edit catalog prices or add custom items"
          >
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            Edit Price Catalog
          </Button>
        }
      >
        <div
          role="group"
          aria-label="Equipment decision mode"
          className="inline-flex w-full rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-medium sm:w-auto"
        >
          <button
            type="button"
            aria-pressed={mode === 'own'}
            onClick={() => setEquipmentMode('own')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors sm:flex-none ${
              mode === 'own'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Tractor className="h-3.5 w-3.5" aria-hidden="true" />
            Evaluate Ownership (Own RPAS)
          </button>
          <button
            type="button"
            aria-pressed={mode === 'custom_rpas'}
            onClick={() => setEquipmentMode('custom_rpas')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors sm:flex-none ${
              mode === 'custom_rpas'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            Use Custom RPAS Applicator
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1">
            <NumberInput
              id="workbench-work-rate"
              label="Effective Work Rate"
              value={workRateAcPerHr}
              onChange={(v) => setWorkRateOverride(v)}
              unit="ac/hr"
              min={0}
              step={0.5}
              hint={`Benchmark from selected aircraft: ${benchmarkWorkRate.toFixed(1)} ac/hr (10 GPA spray, 300 m ferry, current turnaround).`}
            />
            {workRateOverride !== null && (
              <button
                type="button"
                onClick={() => setWorkRateOverride(null)}
                className="inline-flex items-center gap-1 self-start text-[11px] font-medium text-emerald-700 underline hover:text-emerald-900"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Use benchmark rate ({benchmarkWorkRate.toFixed(1)} ac/hr)
              </button>
            )}
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-700">Custom Rate Comparison Basis</span>
            <select
              aria-label="Custom rate comparison basis"
              value={rateBasis}
              onChange={(e) => {
                const value = e.target.value;
                setRateBasis(value === 'spread' ? 'spread' : value === 'seed' ? 'seed' : 'spray');
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            >
              {RATE_BASIS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-slate-500">
              Compared against {formatCurrency(customRatePerAc, 2)}/ac from the Custom Applicator
              tab.
            </span>
          </label>
          <div className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-xs font-medium text-slate-700">Selected Aircraft</span>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-800">
              <span className="font-semibold">
                {effectiveAircraft.manufacturer} {effectiveAircraft.model}
              </span>
              <Badge tone={effectiveAircraft.mtoWeightKg > 25 ? 'amber' : 'emerald'}>
                MTOW {effectiveAircraft.mtoWeightKg} kg
              </Badge>
              {effectiveAircraft.country && (
                <Badge tone="neutral">{effectiveAircraft.country}</Badge>
              )}
              <span className="text-[11px] text-slate-500">
                as of {baseAircraft.asOf || 'not stated'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
              <span className="font-medium text-slate-600">Source:</span>
              {baseAircraft.sourceUrl ? (
                <a
                  href={baseAircraft.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 break-all font-medium text-emerald-700 underline hover:text-emerald-900"
                >
                  {baseAircraft.sourceUrl}
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <span>Custom aircraft — no source link</span>
              )}
            </div>
            <span className="text-[11px] text-slate-500">
              {mode === 'own'
                ? 'Edit aircraft specs, power, fixed, and variable costs below.'
                : 'Enter custom applicator quotes below — ownership comparison stays live.'}
            </span>
          </div>
        </div>
      </Card>

      {effectiveAircraft.mtoWeightKg > 25 && (
        <CalloutBanner tone="warning" title="Transport Canada Note">
          Aircraft over 25 kg MTOW require advanced/SFOC (or applicable Level 1 Complex)
          authorization and compliant pilot credentials in Canada. Factor annual licensing,
          insurance, and compliance time into your ownership fixed costs.
        </CalloutBanner>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          label="Total System CapEx"
          value={`${formatCurrency(result.capEx.totalCapEx, 0)}`}
          sub="Airframe, kits, batteries, charger, generator, mixing & tender, truck/trailer."
        />
        <KpiCard
          label="Annual Fixed Cost"
          value={`${formatCurrency(result.annualFixed.totalAnnualFixed, 0)}/yr`}
          sub={`${formatCurrency(result.fixedCostPerAc, 2)}/ac spread over ${Math.round(result.annualAcres).toLocaleString('en-CA')} ac/yr.`}
        />
        <KpiCard
          label="Variable Operating Cost"
          value={`${formatCurrency(result.variableCostPerAc, 2)}/ac`}
          sub={`${formatCurrency(result.variableHourly.totalVariablePerHr, 2)}/hr at ${result.effectiveWorkRateAcPerHr.toFixed(1)} ac/hr.`}
        />
        <KpiCard
          label="Owned Total vs Custom Rate"
          value={`${formatCurrency(result.totalCostPerAc, 2)}/ac`}
          valueClassName={ownedCheaper ? 'text-emerald-700' : 'text-amber-700'}
          badge={
            <Badge tone={ownedCheaper ? 'emerald' : 'amber'}>
              {ownedCheaper ? 'Owning cheaper' : 'Custom cheaper'}
            </Badge>
          }
          sub={`vs ${formatCurrency(customRatePerAc, 2)}/ac ${customRateLabel.toLowerCase()} (${perAcreDifference >= 0 ? '+' : ''}${formatCurrency(perAcreDifference, 2)}/ac).`}
        />
        <KpiCard
          label="Break-Even Annual Acres"
          value={
            result.breakEvenAcres !== null
              ? `${Math.round(result.breakEvenAcres).toLocaleString('en-CA')} ac/yr`
              : 'Never breaks even'
          }
          valueClassName={result.breakEvenAcres !== null ? 'text-slate-900' : 'text-amber-700'}
          badge={
            result.breakEvenAcres !== null ? (
              <Badge tone="emerald">Break-even</Badge>
            ) : (
              <Badge tone="amber">Warning</Badge>
            )
          }
          sub={
            result.breakEvenAcres !== null
              ? acresToBreakEven !== null && acresToBreakEven > 0
                ? `${Math.round(acresToBreakEven).toLocaleString('en-CA')} more ac/yr needed to beat ${formatCurrency(customRatePerAc, 2)}/ac.`
                : `Above break-even at ${Math.round(result.annualAcres).toLocaleString('en-CA')} ac/yr.`
              : (result.breakEvenReason ??
                'Never breaks even — variable operating cost per acre equals or exceeds the custom applicator rate.')
          }
        />
      </div>

      {mode === 'own' ? (
        <>
          <OwnershipForm
            ownership={ownership}
            catalogAircraft={catalog.aircraft}
            baseAircraft={baseAircraft}
            effectiveAircraft={effectiveAircraft}
            onChange={updateOwnership}
          />
          <CapExSummaryCard result={result} />
        </>
      ) : (
        <>
          <CustomApplicatorForm
            customRpas={customRpas}
            benchmarkRates={catalog.benchmarkRates}
            referenceLinks={catalog.referenceLinks}
            onChange={updateCustomRpas}
          />
          <CalloutBanner
            tone={ownedCheaper ? 'success' : 'info'}
            title="Ownership comparison at your current annual acres"
          >
            At {Math.round(result.annualAcres).toLocaleString('en-CA')} ac/yr, owning the{' '}
            {effectiveAircraft.model} is estimated at{' '}
            <span className="font-semibold">{formatCurrency(result.totalCostPerAc, 2)}/ac</span>{' '}
            all-in, versus{' '}
            <span className="font-semibold">{formatCurrency(customRatePerAc, 2)}/ac</span> for the
            selected custom rate.{' '}
            {result.breakEvenAcres !== null
              ? `Break-even is ${Math.round(result.breakEvenAcres).toLocaleString('en-CA')} ac/yr.`
              : 'Ownership never breaks even at this custom rate — see the break-even chart.'}
          </CalloutBanner>
        </>
      )}

      <OwnershipCharts
        result={result}
        customRatePerAc={customRatePerAc}
        customRateLabel={customRateLabel}
        series={breakEvenSeries}
      />
    </div>
  );
}
