import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Badge, CalloutBanner } from '../ui';
import { MapSnapshotSvg } from './MapSnapshotSvg';
import {
  ACRES_TO_HA,
  formatArea,
  formatCurrency,
  formatHours,
  formatRate,
  formatVolume,
  kgToLb,
} from '../../engine/units';
import { computeOwnershipCosts, resolveEffectiveAircraft } from '../../engine/ownershipEngine';
import type { CatalogData } from '../../types/catalog';
import type { AircraftSpec } from '../../types/equipment';
import type { PlannerType, ScenarioRecord } from '../../types/planners';
import type {
  CashFlowYear,
  ComparisonRow,
  MultiYearEconResult,
  ScenarioCalculationResult,
} from '../../types/results';
import type { FarmWorkspace, FieldRecord, UnitSystem } from '../../types/workspace';

export const PLANNER_META: Record<
  PlannerType,
  { number: number; short: string; label: string }
> = {
  pasture_seed: {
    number: 1,
    short: 'Overseeding',
    label: 'Pasture Overseeding (Spreader)',
  },
  micronutrient: {
    number: 2,
    short: 'Micronutrients',
    label: 'Soil Micronutrients (Spreader)',
  },
  fall_herbicide: {
    number: 3,
    short: 'Fall Herbicide',
    label: 'Fall Granular Herbicide (Spreader)',
  },
  pasture_herbicide: {
    number: 4,
    short: 'Pasture Herbicide',
    label: 'Pasture Herbicide (Sprayer)',
  },
};

export interface PrintableJobReportProps {
  workspace: FarmWorkspace;
  field: FieldRecord | null;
  scenario: ScenarioRecord | null;
  calc: ScenarioCalculationResult | null;
  catalog: CatalogData;
  generatedAt?: Date;
  className?: string;
}

interface KeyValueRow {
  label: string;
  value: ReactNode;
}

const TH =
  'border border-slate-200 bg-slate-100 px-1.5 py-1 text-left text-[9px] font-semibold uppercase tracking-wide text-slate-600';
const TD = 'border border-slate-200 px-1.5 py-1 align-top text-[10px] leading-snug text-slate-800';
const TD_NUM = `${TD} whitespace-nowrap text-right tabular-nums`;

function safeNum(value: number | null | undefined, decimals = 1, suffix = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}${suffix}`;
}

function safePercent(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

function safeCurrency(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return formatCurrency(value, decimals);
}

function safeRatio(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(2);
}

function safePayback(
  years: number | null | undefined,
  annualBenefit: number | null | undefined,
): string {
  if (years !== null && years !== undefined && Number.isFinite(years)) {
    return `${years.toFixed(1)} yr`;
  }
  if (annualBenefit !== undefined && annualBenefit !== null && Number.isFinite(annualBenefit)) {
    return annualBenefit <= 0 ? 'Never' : '—';
  }
  return '—';
}

function npvToneClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'text-slate-800';
  if (value > 0) return 'text-emerald-700';
  if (value < 0) return 'text-rose-700';
  return 'text-slate-800';
}

function roiToneClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'text-slate-800';
  return value >= 0 ? 'text-emerald-700' : 'text-rose-700';
}

function perAreaCost(costPerAc: number, units: UnitSystem): number {
  return units === 'metric' ? costPerAc / ACRES_TO_HA : costPerAc;
}

function perAreaSuffix(units: UnitSystem): string {
  return units === 'metric' ? '/ha' : '/ac';
}

function formatAcresNumber(acres: number): string {
  if (!Number.isFinite(acres)) return '—';
  return acres.toLocaleString('en-CA', { maximumFractionDigits: 1 });
}

function compactCurrency(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `${sign}$${abs.toFixed(0)}`;
}

function SectionTitle({
  number,
  title,
  hint,
}: {
  number: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="report-heading mb-2 mt-4 flex items-baseline justify-between gap-3 border-b-2 border-emerald-600 pb-1">
      <h2 className="text-[12px] font-bold uppercase tracking-wide text-slate-900">
        <span className="mr-1.5 text-emerald-700">{number}</span>
        {title}
      </h2>
      {hint && <span className="text-[9.5px] text-slate-500">{hint}</span>}
    </div>
  );
}

function KeyValueTable({
  title,
  rows,
}: {
  title: string;
  rows: ReadonlyArray<KeyValueRow>;
}) {
  return (
    <div className="avoid-break">
      <div className="mb-1 text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </div>
      <table className="w-full border-collapse text-[10px]">
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="break-inside-avoid border-b border-slate-100">
              <th
                scope="row"
                className="w-1/2 py-0.5 pr-2 text-left align-top font-normal leading-snug text-slate-600"
              >
                {row.label}
              </th>
              <td className="py-0.5 text-right align-top font-medium leading-snug text-slate-900">
                {row.value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CashFlowChart({ result }: { result: MultiYearEconResult | null }) {
  const data: CashFlowYear[] = (result?.cashFlowByYear ?? []).filter(
    (row) =>
      Number.isFinite(row.year) &&
      Number.isFinite(row.cumulativeNominal) &&
      Number.isFinite(row.cumulativeDiscounted),
  );

  if (data.length === 0) {
    return (
      <p className="text-[10px] text-slate-500">
        No multi-year cash-flow data available yet — complete the scenario economics.
      </p>
    );
  }

  const W = 700;
  const H = 188;
  const left = 56;
  const right = 14;
  const top = 26;
  const bottom = 28;
  const plotW = W - left - right;
  const plotH = H - top - bottom;

  const allValues = data.flatMap((row) => [row.cumulativeNominal, row.cumulativeDiscounted]);
  let minValue = Math.min(0, ...allValues);
  let maxValue = Math.max(0, ...allValues);
  if (!Number.isFinite(minValue)) minValue = 0;
  if (!Number.isFinite(maxValue)) maxValue = 0;
  if (Math.abs(maxValue - minValue) < 1e-6) maxValue = minValue + 1;

  const first = data[0]!;
  const last = data[data.length - 1]!;
  const minYear = first.year;
  const maxYear = last.year;

  const xFor = (year: number): number =>
    maxYear === minYear
      ? left + plotW / 2
      : left + ((year - minYear) / (maxYear - minYear)) * plotW;
  const yFor = (value: number): number =>
    top + (1 - (value - minValue) / (maxValue - minValue)) * plotH;

  const pathFor = (accessor: (row: CashFlowYear) => number): string =>
    data
      .map(
        (row, index) =>
          `${index === 0 ? 'M' : 'L'}${xFor(row.year).toFixed(1)} ${yFor(accessor(row)).toFixed(1)}`,
      )
      .join(' ');

  const zeroY = yFor(0);
  const midValue = (minValue + maxValue) / 2;
  const gridValues = [minValue, midValue, maxValue];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Cumulative cash flow chart for the owned RPAS option"
      className="avoid-break h-auto w-full"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
      {gridValues.map((value, index) => (
        <g key={`grid-${index}`}>
          <line
            x1={left}
            y1={yFor(value)}
            x2={W - right}
            y2={yFor(value)}
            stroke="#e2e8f0"
            strokeWidth="1"
          />
          <text
            x={left - 6}
            y={yFor(value) + 3.5}
            textAnchor="end"
            fontSize="9.5"
            fill="#64748b"
          >
            {compactCurrency(value)}
          </text>
        </g>
      ))}
      <line
        x1={left}
        y1={zeroY}
        x2={W - right}
        y2={zeroY}
        stroke="#94a3b8"
        strokeWidth="1"
        strokeDasharray="4 3"
      />
      <line x1={left} y1={top} x2={left} y2={H - bottom} stroke="#cbd5e1" />
      <line x1={left} y1={H - bottom} x2={W - right} y2={H - bottom} stroke="#cbd5e1" />
      {data.map((row) => (
        <text
          key={`x-${row.year}`}
          x={xFor(row.year)}
          y={H - 10}
          textAnchor="middle"
          fontSize="9.5"
          fill="#64748b"
        >
          {`Yr ${row.year}`}
        </text>
      ))}
      <path
        d={pathFor((row) => row.cumulativeNominal)}
        fill="none"
        stroke="#d97706"
        strokeWidth="2"
        strokeDasharray="6 4"
        strokeLinejoin="round"
      />
      <path
        d={pathFor((row) => row.cumulativeDiscounted)}
        fill="none"
        stroke="#059669"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {data.map((row) => (
        <circle
          key={`dot-${row.year}`}
          cx={xFor(row.year)}
          cy={yFor(row.cumulativeDiscounted)}
          r="2.6"
          fill="#059669"
        />
      ))}
      <g transform={`translate(${W - right - 334}, 12)`}>
        <line x1="0" y1="0" x2="20" y2="0" stroke="#d97706" strokeWidth="2" strokeDasharray="6 4" />
        <text x="26" y="3.5" fontSize="10" fill="#334155">
          Cumulative Nominal
        </text>
        <line x1="128" y1="0" x2="148" y2="0" stroke="#059669" strokeWidth="2.5" />
        <text x="154" y="3.5" fontSize="10" fill="#334155">
          Cumulative Discounted (NPV path)
        </text>
      </g>
    </svg>
  );
}

/**
 * PA 300 printable classroom report. Screen preview and Print → Save as PDF share the
 * exact same markup; `@media print` rules in index.css strip app chrome and page margins.
 */
export function PrintableJobReport({
  workspace,
  field,
  scenario,
  calc,
  catalog,
  generatedAt,
  className = '',
}: PrintableJobReportProps) {
  const units = workspace.units;
  const equipment = workspace.equipment;
  const ownership = equipment.ownership;
  const customRpas = equipment.customRpas;

  const plannerType: PlannerType | null = scenario?.plannerType ?? null;
  const plannerMeta = plannerType ? PLANNER_META[plannerType] : null;
  const isSprayer = plannerType === 'pasture_herbicide';
  const isMicro = plannerType === 'micronutrient';
  const areaSuffix = perAreaSuffix(units);

  const reportDate = (generatedAt ?? new Date()).toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const baseAircraft: AircraftSpec | null =
    catalog.aircraft.find((item) => item.id === ownership.aircraftId) ??
    catalog.aircraft.find((item) => item.id === 'dji_t50') ??
    catalog.aircraft[0] ??
    null;
  const aircraft: AircraftSpec | null = baseAircraft
    ? resolveEffectiveAircraft(baseAircraft, ownership.customAircraftOverride)
    : null;

  const customRatePerAc =
    plannerType === 'pasture_herbicide'
      ? customRpas.sprayRatePerAc
      : plannerType === 'pasture_seed'
        ? customRpas.seedingRatePerAc
        : customRpas.spreadRatePerAc;

  const ownershipResult =
    calc?.ownership ??
    (baseAircraft ? computeOwnershipCosts(ownership, baseAircraft, 0, customRatePerAc) : null);

  const batteryUnitPrice =
    ownership.batteryPriceOverrideCad !== null &&
    ownership.batteryPriceOverrideCad !== undefined &&
    Number.isFinite(ownership.batteryPriceOverrideCad)
      ? ownership.batteryPriceOverrideCad
      : (aircraft?.batteryPriceCad ?? 0);

  const aircraftRows: KeyValueRow[] = aircraft
    ? [
        {
          label: 'Aircraft',
          value: `${aircraft.manufacturer} ${aircraft.model} (${aircraft.country})`,
        },
        {
          label: 'MTOW / Max payload',
          value: `${safeNum(aircraft.mtoWeightKg, 1)} kg / ${safeNum(aircraft.maxPayloadKg, 1)} kg`,
        },
        {
          label: 'Spray tank / Spreader hopper',
          value: `${safeNum(aircraft.sprayTankL, 1)} L / ${safeNum(aircraft.spreaderHopperL, 1)} L`,
        },
        {
          label: 'Spray / Spread / Ferry speed',
          value: `${safeNum(aircraft.spraySpeedMS, 1)} / ${safeNum(aircraft.spreadSpeedMS, 1)} / ${safeNum(
            aircraft.ferrySpeedMS,
            1,
          )} m/s`,
        },
        {
          label: 'Spray / Spread swath',
          value: `${safeNum(aircraft.spraySwathM, 1)} m / ${safeNum(aircraft.spreadSwathM, 1)} m`,
        },
        {
          label: 'Battery model / rated cycles',
          value: `${aircraft.batteryModel || '—'} / ${safeNum(aircraft.batteryRatedCycles, 0)}`,
        },
        {
          label: 'Payload kits included',
          value: `${ownership.includeSprayKit ? 'Spray kit' : 'No spray kit'} · ${
            ownership.includeSpreaderKit ? 'Spreader kit' : 'No spreader kit'
          }`,
        },
        {
          label: 'Batteries / unit price',
          value: `${ownership.batteryCount} × ${safeCurrency(batteryUnitPrice, 0)}`,
        },
        {
          label: 'Charger / Generator / Mixing',
          value: `${safeCurrency(ownership.chargerPriceCad, 0)} / ${safeCurrency(
            ownership.generatorPriceCad,
            0,
          )} / ${safeCurrency(ownership.mixingSystemCad, 0)}`,
        },
        {
          label: 'Truck & trailer allocation',
          value: safeCurrency(ownership.truckTrailerOverrideCad, 0),
        },
        {
          label: 'Total system CapEx',
          value: safeCurrency(ownershipResult?.capEx.totalCapEx, 0),
        },
      ]
    : [{ label: 'Aircraft', value: 'No aircraft catalog entry available' }];

  const ownershipRows: KeyValueRow[] = [
    {
      label: 'Annual farm acres / Useful life',
      value: `${
        Number.isFinite(ownership.totalAnnualFarmAcres)
          ? ownership.totalAnnualFarmAcres.toLocaleString('en-CA')
          : '—'
      } ac / ${safeNum(ownership.usefulLifeYears, 0)} yr`,
    },
    {
      label: 'Salvage value / Interest rate',
      value: `${safePercent(ownership.salvageValuePct * 100, 0)} / ${safePercent(
        ownership.interestRate * 100,
        2,
      )}`,
    },
    {
      label: 'Insurance / Fixed repairs',
      value: `${safeCurrency(ownership.annualInsuranceCad, 0)} / ${safeCurrency(
        ownership.annualRepairsFixedCad,
        0,
      )}`,
    },
    {
      label: 'Licensing (SFOC) / Storage',
      value: `${safeCurrency(ownership.annualLicensingSfocCad, 0)} / ${safeCurrency(
        ownership.annualStorageCad,
        0,
      )}`,
    },
    {
      label: 'Operator wage / Variable maint.',
      value: `${safeCurrency(ownership.operatorWagePerHr, 2)}/hr / ${safeCurrency(
        ownership.variableMaintPerHr,
        2,
      )}/hr`,
    },
    {
      label: 'Generator fuel / Fuel price',
      value: `${safeNum(ownership.genFuelLPerHr, 2)} L/hr / ${safeCurrency(
        ownership.fuelPricePerL,
        2,
      )}/L`,
    },
    {
      label: 'Flight cycles/hr / Turnaround',
      value: `${safeNum(ownership.flightCyclesPerHr, 2)} / ${safeNum(
        ownership.turnaroundMin,
        1,
      )} min`,
    },
    {
      label: 'Total annual fixed cost',
      value: safeCurrency(ownershipResult?.annualFixed.totalAnnualFixed, 0),
    },
    {
      label: 'Total variable cost per hour',
      value: ownershipResult
        ? `${formatCurrency(ownershipResult.variableHourly.totalVariablePerHr, 2)}/hr`
        : '—',
    },
    {
      label: 'Fixed cost per acre',
      value: ownershipResult
        ? `${formatCurrency(perAreaCost(ownershipResult.fixedCostPerAc, units), 2)}${areaSuffix}`
        : '—',
    },
    {
      label: 'Variable cost per acre',
      value: ownershipResult
        ? `${formatCurrency(perAreaCost(ownershipResult.variableCostPerAc, units), 2)}${areaSuffix}`
        : '—',
    },
    {
      label: 'Total ownership cost per acre',
      value: ownershipResult
        ? `${formatCurrency(perAreaCost(ownershipResult.totalCostPerAc, units), 2)}${areaSuffix}`
        : '—',
    },
    {
      label: 'Break-even annual acres',
      value:
        ownershipResult?.breakEvenStatus === 'never'
          ? 'Never breaks even'
          : ownershipResult?.breakEvenAcres !== null &&
              ownershipResult?.breakEvenAcres !== undefined &&
              Number.isFinite(ownershipResult.breakEvenAcres)
            ? `${formatAcresNumber(ownershipResult.breakEvenAcres)} ac`
            : '—',
    },
  ];

  const customRows: KeyValueRow[] = [
    { label: 'Equipment mode', value: 'Custom RPAS applicator' },
    { label: 'Spray rate', value: `${safeCurrency(customRpas.sprayRatePerAc, 2)}/ac` },
    { label: 'Spread rate', value: `${safeCurrency(customRpas.spreadRatePerAc, 2)}/ac` },
    {
      label: 'Pasture seeding rate',
      value: `${safeCurrency(customRpas.seedingRatePerAc, 2)}/ac`,
    },
    { label: 'Mobilization fee', value: safeCurrency(customRpas.mobilizationFeeCad, 2) },
    { label: 'Minimum job charge', value: safeCurrency(customRpas.minimumJobCad, 2) },
    {
      label: 'Custom application cost (this job)',
      value: safeCurrency(calc?.customRpasApplicationCostCad, 2),
    },
  ];

  const zones = field?.zones ?? [];
  const microConfigByZone = new Map<string, string>();
  if (scenario?.plannerType === 'micronutrient') {
    for (const zoneConfig of scenario.zonesConfig) {
      microConfigByZone.set(zoneConfig.zoneId, zoneConfig.productId);
    }
  }

  const flight = calc?.flight ?? null;
  const flightValid = Boolean(flight?.isValid);
  const flightIsLiquid = flight ? flight.totalProductOrWaterUnit === 'gal' : isSprayer;

  const flightRows: KeyValueRow[] = flight
    ? [
        {
          label: 'Loads required',
          value: flightValid
            ? flight.loadsRequired.toLocaleString('en-CA', { maximumFractionDigits: 2 })
            : '—',
        },
        {
          label: 'Acres per load',
          value: flightValid ? formatArea(flight.acresPerLoad, units, 1) : '—',
        },
        {
          label: 'Limiting factor',
          value: flightValid
            ? flight.limitingFactor === 'mass'
              ? 'Mass (payload)'
              : 'Volume (tank/hopper)'
            : '—',
        },
        {
          label: 'Effective payload',
          value: flightValid
            ? `${flight.effectivePayloadKg.toFixed(1)} kg (${kgToLb(
                flight.effectivePayloadKg,
              ).toFixed(1)} lb)`
            : '—',
        },
        {
          label: flightIsLiquid ? 'Total spray water' : 'Total granular product',
          value: flightValid
            ? formatVolume(
                flight.totalProductOrWater,
                units,
                flightIsLiquid ? 'liquid' : 'mass',
                1,
              )
            : '—',
        },
        {
          label: 'Total flight hours',
          value: flightValid ? formatHours(flight.totalFlightHours, 2) : '—',
        },
        {
          label: 'Ferry hours',
          value: flightValid ? formatHours(flight.totalFerryHours, 2) : '—',
        },
        {
          label: 'Turnaround hours',
          value: flightValid ? formatHours(flight.totalTurnaroundHours, 2) : '—',
        },
        {
          label: 'Total job hours',
          value: flightValid ? formatHours(flight.totalJobHours, 2) : '—',
        },
        {
          label: 'Effective work rate',
          value: flightValid ? `${formatArea(flight.effectiveAcPerHr, units, 2)}/hr` : '—',
        },
      ]
    : [{ label: 'Flight logistics', value: 'Complete a scenario to calculate flight logistics.' }];

  const ownedEcon = calc?.economicsOwned ?? null;
  const customEcon = calc?.economicsCustom ?? null;
  const econ = scenario?.econ ?? null;
  const horizonYears = econ?.horizonYears ?? ownedEcon?.horizonYears ?? null;
  const discountRate = econ?.discountRate ?? ownedEcon?.discountRate ?? null;

  const econRows: Array<{
    label: string;
    owned: string;
    custom: string;
    ownedClass?: string;
    customClass?: string;
  }> = [
    {
      label: 'Initial job cost',
      owned: safeCurrency(ownedEcon?.initialTotalCostCad, 2),
      custom: safeCurrency(customEcon?.initialTotalCostCad, 2),
    },
    {
      label: 'Annual benefit',
      owned: safeCurrency(ownedEcon?.annualBenefitCad, 2),
      custom: safeCurrency(customEcon?.annualBenefitCad, 2),
    },
    {
      label: 'Present value of benefits',
      owned: safeCurrency(ownedEcon?.pvBenefitsCad, 2),
      custom: safeCurrency(customEcon?.pvBenefitsCad, 2),
    },
    {
      label: `NPV (${horizonYears !== null && Number.isFinite(horizonYears) ? horizonYears : '—'} yr @ ${
        discountRate !== null && Number.isFinite(discountRate)
          ? safePercent(discountRate * 100, 2)
          : '—'
      })`,
      owned: safeCurrency(ownedEcon?.npvCad, 2),
      custom: safeCurrency(customEcon?.npvCad, 2),
      ownedClass: npvToneClass(ownedEcon?.npvCad),
      customClass: npvToneClass(customEcon?.npvCad),
    },
    {
      label: 'ROI %',
      owned: safePercent(ownedEcon?.roiPct, 1),
      custom: safePercent(customEcon?.roiPct, 1),
      ownedClass: roiToneClass(ownedEcon?.roiPct),
      customClass: roiToneClass(customEcon?.roiPct),
    },
    {
      label: 'Benefit-cost ratio',
      owned: safeRatio(ownedEcon?.bcr),
      custom: safeRatio(customEcon?.bcr),
    },
    {
      label: 'Simple payback',
      owned: safePayback(ownedEcon?.simplePaybackYears, ownedEcon?.annualBenefitCad),
      custom: safePayback(customEcon?.simplePaybackYears, customEcon?.annualBenefitCad),
    },
  ];

  const comparisonRows: ReadonlyArray<ComparisonRow> = calc?.comparisonRows ?? [];
  const spotSavings = calc?.spotVsWholeFieldProductSavingsCad;

  const studentName = workspace.studentName?.trim() || 'Not entered';
  const studentId = workspace.studentId?.trim() || 'Not entered';
  const farmName = workspace.farmName?.trim() || 'Untitled Farm';
  const termLabel = workspace.termLabel?.trim() || 'Winter 2027';

  return (
    <article
      className={`print-report mx-auto w-full max-w-[8.5in] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm sm:p-8 ${className}`.trim()}
      aria-label="PA 300 printable job report"
      data-testid="printable-job-report"
    >
      {/* ------------------------------------------------------------------ */}
      {/* Header                                                              */}
      {/* ------------------------------------------------------------------ */}
      <header className="border-b-4 border-emerald-600 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[9.5px] font-bold uppercase tracking-[0.22em] text-emerald-700">
              Lakeland College · School of Agriculture
            </div>
            <h1 className="mt-1 text-[26px] font-black leading-none tracking-tight text-slate-900">
              PA 300 Precision Farming
            </h1>
            <p className="mt-1 text-[13px] font-semibold text-slate-700">
              RPAS Job Planner — Prescription &amp; Multi-Year Economics Report
            </p>
          </div>
          <div className="text-right text-[10px] leading-relaxed text-slate-600">
            <div>
              <span className="font-semibold text-slate-800">Report date:</span> {reportDate}
            </div>
            <div>{termLabel}</div>
            <div className="mt-1 inline-block rounded bg-emerald-600 px-2 py-0.5 text-[9px] font-bold tracking-wide text-white">
              PA 300 · SP09 REPORT
            </div>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-4">
          <div>
            <dt className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
              Student Name
            </dt>
            <dd className="text-[11px] font-semibold text-slate-900">{studentName}</dd>
          </div>
          <div>
            <dt className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
              Student ID
            </dt>
            <dd className="text-[11px] font-semibold text-slate-900">{studentId}</dd>
          </div>
          <div>
            <dt className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
              Farm
            </dt>
            <dd className="text-[11px] font-semibold text-slate-900">{farmName}</dd>
          </div>
          <div>
            <dt className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
              Field / DLS / Province
            </dt>
            <dd className="text-[11px] font-semibold text-slate-900">
              {field
                ? `${field.name} · ${field.legalLandDesc?.trim() || 'No DLS entered'} · ${field.province}`
                : 'No field selected'}
            </dd>
          </div>
          <div>
            <dt className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
              Crop / Pasture
            </dt>
            <dd className="text-[11px] font-semibold text-slate-900">
              {field?.cropOrPastureType?.trim() || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
              Scenario
            </dt>
            <dd className="text-[11px] font-semibold text-slate-900">
              {scenario?.name ?? 'No scenario selected'}
            </dd>
          </div>
          <div>
            <dt className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
              Planner
            </dt>
            <dd className="text-[11px] font-semibold text-slate-900">
              {plannerMeta
                ? `Planner ${plannerMeta.number} — ${plannerMeta.label}`
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
              Gross / Net Area · Units
            </dt>
            <dd className="text-[11px] font-semibold text-slate-900">
              {field
                ? `${formatArea(field.grossAreaAcres, units, 1)} / ${formatArea(
                    field.netTreatableAcres,
                    units,
                    1,
                  )}`
                : '—'}{' '}
              · {units === 'metric' ? 'Metric' : 'Imperial'}
            </dd>
          </div>
        </dl>

        {isMicro && (
          <div className="mt-3 flex items-center gap-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[10px] font-semibold text-amber-900">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Micronutrient report: shapefile exports contain granular PRODUCT rate, not elemental
              Cu/B rate. Elemental rates are converted to actual product weight below.
            </span>
          </div>
        )}
      </header>

      {/* ------------------------------------------------------------------ */}
      {/* 1. Equipment & Ownership Assumptions                               */}
      {/* ------------------------------------------------------------------ */}
      <section className="report-section">
        <SectionTitle
          number="1"
          title="Equipment & Ownership Assumptions"
          hint={
            equipment.mode === 'custom_rpas'
              ? 'Custom RPAS contract rate summary'
              : 'Owned RPAS configuration and ownership cost assumptions'
          }
        />

        {equipment.mode === 'custom_rpas' ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <KeyValueTable title="Custom RPAS Contract Rates" rows={customRows} />
            <KeyValueTable
              title="Reference Aircraft (Flight Logistics)"
              rows={aircraftRows}
            />
            <p className="text-[9.5px] leading-snug text-slate-500 sm:col-span-2">
              Application is billed at the custom RPAS contract rate above; flight loads, ferry
              times and job hours are still calculated from the reference aircraft below.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              <KeyValueTable title="RPAS Aircraft & Configuration" rows={aircraftRows} />
              <KeyValueTable
                title="Ownership Assumptions & Cost Summary"
                rows={ownershipRows}
              />
            </div>
            {ownershipResult?.breakEvenStatus === 'never' && ownershipResult.breakEvenReason && (
              <p className="mt-1.5 text-[9.5px] text-amber-800">
                Break-even note: {ownershipResult.breakEvenReason}
              </p>
            )}
          </>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 2. Field map snapshot                                              */}
      {/* ------------------------------------------------------------------ */}
      <section className="report-section avoid-break">
        <SectionTitle
          number="2"
          title="Field Map Snapshot"
          hint="Vector projection of WGS84 field geometry — no basemap tiles"
        />
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <MapSnapshotSvg field={field} calc={calc} units={units} />
        </div>
        <p className="mt-1.5 text-[9.5px] leading-snug text-slate-500">
          Figure 1 — Outer field boundary (green), colored management zones with net area and
          applied rate labels, red-hatched obstacles / no-spray setbacks, staging pin, north arrow
          and scale bar. Projected with a local equirectangular cosine-corrected projection for
          crisp vector printing.
          {calc?.flight.isValid
            ? ` Effective work rate ${formatArea(calc.flight.effectiveAcPerHr, units, 1)}/hr.`
            : ''}
        </p>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 3. Zone Prescription table                                         */}
      {/* ------------------------------------------------------------------ */}
      <section className="report-section mt-4">
        <SectionTitle
          number="3"
          title="Zone Prescription"
          hint={
            calc
              ? `${formatArea(calc.totalTreatedAcres, units, 2)} treated · ${zones.length} management zone${
                  zones.length === 1 ? '' : 's'
                }`
              : 'Complete a scenario to populate rates and costs'
          }
        />
        {zones.length === 0 ? (
          <CalloutBanner tone="info">
            No management zones are drawn for this field. Draw zones on the Field Map and configure
            rates in Planners 1–4.
          </CalloutBanner>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr>
                <th className={TH}>Zone</th>
                <th className={`${TH} text-right`}>Net Area</th>
                <th className={TH}>Product / Species Mix</th>
                <th className={TH}>Rate (Elemental &amp; Product)</th>
                {isSprayer && <th className={TH}>Water &amp; Efficacy</th>}
                <th className={`${TH} text-right`}>Cost{areaSuffix}</th>
                <th className={`${TH} text-right`}>Total Cost</th>
              </tr>
            </thead>
            <tbody>
              {zones.map((zone) => {
                const zr = calc?.zones.find((item) => item.zoneId === zone.id) ?? null;
                const zoneColor = zone.color && zone.color.trim() ? zone.color : '#3b82f6';

                let productCell: ReactNode = zr?.productName ?? 'Not configured in scenario';
                let rateCell: ReactNode = '—';
                let waterCell: ReactNode = '—';

                if (zr) {
                  if (isMicro) {
                    const productId = microConfigByZone.get(zone.id);
                    const spec = productId
                      ? catalog.micronutrients.find((item) => item.id === productId)
                      : undefined;
                    const symbol =
                      spec && spec.nutrient !== 'Other' ? spec.nutrient : 'nutrient';
                    const elemental = zr.elementalRateLbPerAc;
                    const productRate = zr.appliedProductRatePerAc;
                    const analysis = zr.analysisFraction;
                    productCell = (
                      <>
                        <div className="font-medium">{zr.productName}</div>
                        {analysis !== null &&
                          analysis !== undefined &&
                          Number.isFinite(analysis) &&
                          analysis > 0 && (
                            <div className="text-slate-500">
                              {safePercent(analysis * 100, 1)} {symbol} analysis
                            </div>
                          )}
                      </>
                    );
                    rateCell = (
                      <>
                        <div>
                          Elemental {symbol}:{' '}
                          {elemental !== null &&
                          elemental !== undefined &&
                          Number.isFinite(elemental)
                            ? formatRate(elemental, units, 'dry', 2)
                            : '—'}
                        </div>
                        <div className="font-semibold">
                          Product:{' '}
                          {productRate !== null && Number.isFinite(productRate)
                            ? formatRate(productRate, units, 'dry', 1)
                            : '—'}
                        </div>
                      </>
                    );
                  } else if (
                    zr.appliedProductRatePerAc !== null &&
                    Number.isFinite(zr.appliedProductRatePerAc)
                  ) {
                    rateCell = formatRate(zr.appliedProductRatePerAc, units, 'dry', 2);
                  }

                  if (isSprayer) {
                    const water = zr.waterVolumeGpa;
                    const efficacy = zr.efficacyFactor;
                    waterCell = (
                      <>
                        <div>
                          {water !== null && water !== undefined && Number.isFinite(water)
                            ? formatRate(water, units, 'liquid', 1)
                            : '—'}
                        </div>
                        <div className="text-slate-500">
                          {efficacy !== null && efficacy !== undefined && Number.isFinite(efficacy)
                            ? `${(efficacy * 100).toFixed(0)}% efficacy (${
                                zr.efficacySource === 'override'
                                  ? 'manual override'
                                  : 'water model'
                              })`
                            : 'Efficacy —'}
                        </div>
                      </>
                    );
                  }
                }

                const costPerAc = zr?.productCostPerAc;
                const costDisplay =
                  costPerAc !== null &&
                  costPerAc !== undefined &&
                  Number.isFinite(costPerAc) &&
                  !zr?.isIncomplete
                    ? formatCurrency(perAreaCost(costPerAc, units), 2)
                    : '—';
                const totalDisplay =
                  zr && Number.isFinite(zr.totalProductCostCad) && !zr.isIncomplete
                    ? formatCurrency(zr.totalProductCostCad, 2)
                    : '—';

                return (
                  <tr key={zone.id} className="break-inside-avoid">
                    <td className={TD}>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-slate-300"
                          style={{ backgroundColor: zoneColor }}
                          aria-hidden="true"
                        />
                        <span className="font-semibold">{zone.name}</span>
                      </div>
                      {zr?.isIncomplete && (
                        <div className="mt-0.5 text-[8.5px] font-semibold uppercase tracking-wide text-rose-700">
                          Incomplete
                        </div>
                      )}
                      {!zr && (
                        <div className="mt-0.5 text-[8.5px] text-slate-500">
                          Add inputs in planner
                        </div>
                      )}
                    </td>
                    <td className={TD_NUM}>
                      {formatArea(zone.netAreaAcres, units, 2)}
                      {units === 'metric' && Number.isFinite(zone.netAreaAcres) && (
                        <div className="text-[8.5px] text-slate-500">
                          {zone.netAreaAcres.toFixed(1)} ac
                        </div>
                      )}
                    </td>
                    <td className={TD}>{productCell}</td>
                    <td className={TD}>{rateCell}</td>
                    {isSprayer && <td className={TD}>{waterCell}</td>}
                    <td className={TD_NUM}>{costDisplay}</td>
                    <td className={`${TD_NUM} font-semibold`}>{totalDisplay}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="break-inside-avoid bg-slate-50 font-semibold">
                <td className={TD}>Total</td>
                <td className={TD_NUM}>
                  {calc ? formatArea(calc.totalTreatedAcres, units, 2) : '—'}
                </td>
                <td className={TD}>
                  {calc
                    ? isSprayer
                      ? `Weighted water: ${
                          calc.weightedWaterVolumeGpa !== null &&
                          Number.isFinite(calc.weightedWaterVolumeGpa)
                            ? formatRate(calc.weightedWaterVolumeGpa, units, 'liquid', 1)
                            : '—'
                        }`
                      : `Weighted product rate: ${
                          calc.weightedProductRateLbPerAc !== null &&
                          Number.isFinite(calc.weightedProductRateLbPerAc)
                            ? formatRate(calc.weightedProductRateLbPerAc, units, 'dry', 2)
                            : '—'
                        }`
                    : '—'}
                </td>
                <td className={TD} />
                {isSprayer && <td className={TD} />}
                <td className={TD_NUM} />
                <td className={TD_NUM}>{safeCurrency(calc?.totalProductCostCad, 2)}</td>
              </tr>
            </tfoot>
          </table>
        )}

        {calc && calc.missingReasons.length > 0 && (
          <div className="mt-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[9.5px] leading-snug text-amber-900">
            <span className="font-semibold">Scenario incomplete:</span>{' '}
            {calc.missingReasons.join(' ')}
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 4. Flight Logistics                                                */}
      {/* ------------------------------------------------------------------ */}
      <section className="report-section avoid-break mt-4">
        <SectionTitle
          number="4"
          title="Flight Logistics"
          hint={
            flightValid && flight
              ? flight.limitingFactor === 'mass'
                ? 'Mass-limited (payload)'
                : 'Volume-limited (tank / hopper)'
              : 'Waiting on complete scenario inputs'
          }
        />
        {flight && !flight.isValid && (
          <div className="mb-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[9.5px] leading-snug text-amber-900">
            {flight.missingReason ??
              'Flight logistics are waiting on valid rate / water volume inputs.'}
          </div>
        )}
        <table className="w-full border-collapse text-left">
          <thead>
            <tr>
              <th className={TH}>Flight &amp; Job Metric</th>
              <th className={`${TH} text-right`}>Value</th>
              <th className={TH}>Flight &amp; Job Metric</th>
              <th className={`${TH} text-right`}>Value</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.ceil(flightRows.length / 2) }, (_, rowIndex) => {
              const leftRow = flightRows[rowIndex * 2];
              const rightRow = flightRows[rowIndex * 2 + 1];
              if (!leftRow) return null;
              return (
                <tr key={leftRow.label} className="break-inside-avoid">
                  <td className={`${TD} font-medium text-slate-600`}>{leftRow.label}</td>
                  <td className={`${TD_NUM} font-semibold`}>{leftRow.value}</td>
                  {rightRow ? (
                    <>
                      <td className={`${TD} font-medium text-slate-600`}>{rightRow.label}</td>
                      <td className={`${TD_NUM} font-semibold`}>{rightRow.value}</td>
                    </>
                  ) : (
                    <>
                      <td className={TD} />
                      <td className={TD} />
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 5. Multi-year economics & alternatives                             */}
      {/* ------------------------------------------------------------------ */}
      <section className="report-section mt-4">
        <SectionTitle
          number="5"
          title="Multi-Year Economics, ROI / NPV / Payback & Alternatives"
          hint={
            econ
              ? `${
                  Number.isFinite(econ.horizonYears) ? econ.horizonYears : '—'
                } yr horizon · ${safePercent(econ.discountRate * 100, 2)} discount rate`
              : 'Complete a scenario to calculate economics'
          }
        />

        <div className="mb-2 text-[9.5px] leading-snug text-slate-600">
          {econ ? (
            <>
              Commodity / benefit:{' '}
              <strong className="text-slate-800">{econ.commodityName || '—'}</strong> @{' '}
              <strong className="text-slate-800">
                {safeCurrency(econ.commodityPricePerUnit, 2)}/{econ.commodityUnit}
              </strong>{' '}
              · Annual benefit:{' '}
              <strong className="text-slate-800">
                {safeCurrency(calc?.totalAnnualBenefitCad, 2)}/yr
              </strong>{' '}
              · Owned RPAS total job cost:{' '}
              <strong className="text-slate-800">
                {safeCurrency(calc?.totalOwnedJobCostCad, 2)}
              </strong>{' '}
              · Owned application cost:{' '}
              <strong className="text-slate-800">
                {safeCurrency(calc?.ownedApplicationCostCad, 2)}
              </strong>
              {spotSavings !== undefined && Number.isFinite(spotSavings) && spotSavings > 0 && (
                <>
                  {' '}
                  · Spot-zone product savings vs. whole-field:{' '}
                  <strong className="text-emerald-700">{safeCurrency(spotSavings, 2)}</strong>
                </>
              )}
            </>
          ) : (
            'No scenario economics available. Select a scenario with completed inputs.'
          )}
        </div>

        <div className="avoid-break">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr>
                <th className={TH}>Multi-Year Metric</th>
                <th className={`${TH} text-right`}>Owned RPAS</th>
                <th className={`${TH} text-right`}>Custom RPAS Applicator</th>
              </tr>
            </thead>
            <tbody>
              {econRows.map((row) => (
                <tr key={row.label} className="break-inside-avoid">
                  <td className={`${TD} font-medium text-slate-700`}>{row.label}</td>
                  <td className={`${TD_NUM} font-semibold ${row.ownedClass ?? ''}`}>
                    {row.owned}
                  </td>
                  <td className={`${TD_NUM} font-semibold ${row.customClass ?? ''}`}>
                    {row.custom}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="avoid-break mt-3 rounded-lg border border-slate-200 p-2">
          <div className="mb-1 text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
            Cumulative Cash Flow — Owned RPAS (
            {horizonYears !== null && Number.isFinite(horizonYears) ? horizonYears : '—'} year
            horizon)
          </div>
          <CashFlowChart result={ownedEcon} />
          <p className="mt-1 text-[8.5px] leading-snug text-slate-500">
            Year 0 carries the initial job cost; each following year adds the annual benefit. The
            discounted line is the NPV path.
          </p>
        </div>

        <div className="mt-3">
          <div className="report-heading mb-1 flex items-baseline justify-between gap-3">
            <h3 className="text-[10.5px] font-bold uppercase tracking-wide text-slate-700">
              Alternative Comparison
            </h3>
            <span className="text-[9px] text-slate-500">
              One-time job cost, annual benefit, NPV, ROI and simple payback by option
            </span>
          </div>
          {comparisonRows.length === 0 ? (
            <p className="text-[10px] text-slate-500">
              Complete a scenario with at least one configured zone to compare application options.
            </p>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={TH}>Option</th>
                  <th className={`${TH} text-right`}>Treated Area</th>
                  <th className={`${TH} text-right`}>Product</th>
                  <th className={`${TH} text-right`}>Application</th>
                  <th className={`${TH} text-right`}>Mobilization</th>
                  <th className={`${TH} text-right`}>Trampling</th>
                  <th className={`${TH} text-right`}>Total Cost</th>
                  <th className={`${TH} text-right`}>Annual Benefit</th>
                  <th className={`${TH} text-right`}>NPV</th>
                  <th className={`${TH} text-right`}>ROI</th>
                  <th className={`${TH} text-right`}>Payback</th>
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => {
                  const isOwned = row.id === 'owned_rpas';
                  const isDoNothing = row.id === 'do_nothing';
                  return (
                    <tr
                      key={row.id}
                      className={`break-inside-avoid ${
                        isOwned ? 'bg-emerald-50/50' : isDoNothing ? 'bg-slate-50/70' : ''
                      }`}
                    >
                      <td className={`${TD} min-w-[110px] font-medium`}>
                        <div className="flex flex-wrap items-center gap-1">
                          <span>{row.label}</span>
                          {row.isIncomplete && (
                            <span className="text-[8px] font-semibold uppercase tracking-wide text-amber-700">
                              incomplete
                            </span>
                          )}
                        </div>
                        {row.note && (
                          <div className="mt-0.5 text-[8.5px] leading-snug text-slate-500">
                            {row.note}
                          </div>
                        )}
                      </td>
                      <td className={TD_NUM}>
                        {row.treatedAcres > 0 ? formatArea(row.treatedAcres, units, 1) : '—'}
                      </td>
                      <td className={TD_NUM}>{safeCurrency(row.productCostCad, 2)}</td>
                      <td className={TD_NUM}>{safeCurrency(row.applicationCostCad, 2)}</td>
                      <td className={TD_NUM}>{safeCurrency(row.mobilizationCostCad, 2)}</td>
                      <td className={TD_NUM}>{safeCurrency(row.tramplingLossCad, 2)}</td>
                      <td className={`${TD_NUM} font-semibold`}>
                        {safeCurrency(row.totalCostCad, 2)}
                        {row.treatedAcres > 0 && (
                          <div className="text-[8.5px] font-normal text-slate-500">
                            {safeCurrency(perAreaCost(row.costPerTreatedAc, units), 2)}
                            {areaSuffix}
                          </div>
                        )}
                      </td>
                      <td className={TD_NUM}>{safeCurrency(row.annualBenefitCad, 2)}</td>
                      <td className={`${TD_NUM} font-semibold ${npvToneClass(row.npvCad)}`}>
                        {safeCurrency(row.npvCad, 2)}
                      </td>
                      <td className={`${TD_NUM} font-semibold ${roiToneClass(row.roiPct)}`}>
                        {safePercent(row.roiPct, 1)}
                      </td>
                      <td className={TD_NUM}>
                        {safePayback(row.simplePaybackYears, row.annualBenefitCad)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="mt-1 text-[8.5px] leading-snug text-slate-500">
            Do Nothing is the zero-cost, zero-benefit baseline. NPV, ROI and simple payback use the{' '}
            {horizonYears !== null && Number.isFinite(horizonYears) ? horizonYears : '—'} year
            horizon and{' '}
            {discountRate !== null && Number.isFinite(discountRate)
              ? safePercent(discountRate * 100, 2)
              : '—'}{' '}
            discount rate configured in the scenario.
          </p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Scenario notes                                                     */}
      {/* ------------------------------------------------------------------ */}
      {scenario?.notes?.trim() && (
        <section className="report-section avoid-break mt-4">
          <SectionTitle number="6" title="Scenario Notes & Assumptions" />
          <p className="whitespace-pre-line text-[10px] leading-relaxed text-slate-700">
            {scenario.notes.trim()}
          </p>
        </section>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Regulatory disclaimer                                              */}
      {/* ------------------------------------------------------------------ */}
      <section className="report-section avoid-break mt-4">
        <CalloutBanner tone="warning" title="Regulatory & Educational Disclaimer">
          <p className="text-[9.5px] leading-relaxed">
            This report was generated by the PA 300 RPAS Job Planner, an educational planning tool
            for Lakeland College. All application rates, aerial water volumes, efficacy assumptions
            and prices must be verified against the current Alberta Blue Book, the product label,
            and Health Canada PMRA regulations before any application. All RPAS operations must
            comply with Transport Canada CARs Part IX (RPAS), including SFOC requirements for
            aircraft over 25 kg MTOW, pilot certification, site survey, and obstacle / emergency
            planning. Micronutrient (Planner 2) shapefile exports contain the ACTUAL GRANULAR
            PRODUCT rate (RATE_KGHA / RATE_LBAC), not the elemental Cu/B rate. Always verify field
            boundaries, obstacle buffers and rates in the field prior to flight. The tool, its
            authors and Lakeland College accept no liability for economic loss, crop damage, or
            regulatory non-compliance.
          </p>
        </CalloutBanner>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Student sign-off                                                   */}
      {/* ------------------------------------------------------------------ */}
      <section className="report-section avoid-break mt-4 border-t border-slate-300 pt-3">
        <div className="grid grid-cols-1 gap-3 text-[10px] sm:grid-cols-2">
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
              Student Signature
            </div>
            <div className="mt-5 border-b border-slate-500" />
            <div className="mt-1 text-[10px] font-semibold text-slate-800">{studentName}</div>
          </div>
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
              Date / Instructor
            </div>
            <div className="mt-5 border-b border-slate-500" />
            <div className="mt-1 text-[10px] text-slate-600">
              Date: {reportDate} · Instructor: ____________________
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[9px] text-slate-500">
          <span className="font-semibold text-slate-700">
            Course: PA 300 Precision Farming — Winter 2027 — Lakeland College
          </span>
          <span>
            {[farmName, field?.name, scenario?.name].filter(Boolean).join(' · ')} · {termLabel}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-[8.5px] text-slate-400">
          <span>PA 300 RPAS Job Planner — SP09 Classroom Report (Letter, 8.5 × 11 in)</span>
          <Badge tone="neutral">Generated {reportDate}</Badge>
        </div>
      </section>
    </article>
  );
}

export default PrintableJobReport;
