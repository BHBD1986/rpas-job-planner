import { useMemo } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CommodityUnit, MultiYearEconParams } from '../../../types/planners';
import type { MultiYearEconResult } from '../../../types/results';
import { Badge, Card, NumberInput } from '../../ui';
import { formatCurrency } from '../../../engine/units';

export interface CommodityUnitOption {
  value: CommodityUnit;
  label: string;
}

export interface EconomicsSummaryPanelProps {
  econ: MultiYearEconParams;
  result: MultiYearEconResult;
  onChange: (patch: Partial<MultiYearEconParams>) => void;
  /** Called when the commodity/valuation unit select changes. */
  onCommodityUnitChange?: (unit: CommodityUnit) => void;
  /** Optional restricted unit list (pasture planners pass hay $/ton and grazing $/AUM). */
  commodityUnitOptions?: ReadonlyArray<CommodityUnitOption>;
  /** Label describing which alternative the KPI cards are based on. */
  basisLabel?: string;
  title?: string;
  subtitle?: string;
  className?: string;
}

const DEFAULT_COMMODITY_UNIT_OPTIONS: ReadonlyArray<CommodityUnitOption> = [
  { value: 'bu', label: '$/bu' },
  { value: 'ton', label: '$/ton' },
  { value: 'AUM', label: '$/AUM' },
];

function commodityUnitSuffix(unit: CommodityUnit): string {
  switch (unit) {
    case 'bu':
      return 'bu';
    case 'ton':
      return 'ton';
    case 'AUM':
    default:
      return 'AUM';
  }
}

function safePct(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

function safeRatio(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(2);
}

function formatPayback(result: MultiYearEconResult): string {
  if (result.simplePaybackYears === null || !Number.isFinite(result.simplePaybackYears)) {
    return result.annualBenefitCad > 0 ? '—' : 'Never';
  }
  return `${result.simplePaybackYears.toFixed(1)} yr`;
}

function formatAxisCurrency(value: number | string): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return '$0';
  const abs = Math.abs(numeric);
  const sign = numeric < 0 ? '-' : '';
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(0)}k`;
  return `${sign}$${abs.toFixed(0)}`;
}

function formatTooltipCurrency(
  value: number | string | Array<number | string>,
  name?: string | number
): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const numeric = typeof raw === 'number' ? raw : Number(raw);
  const label = name !== undefined ? `${String(name)}: ` : '';
  return `${label}${formatCurrency(Number.isFinite(numeric) ? numeric : 0, 2)}`;
}

function KpiTile({
  label,
  value,
  sub,
  valueClassName = 'text-slate-900',
}: {
  label: string;
  value: string;
  sub?: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className={`mt-1 text-lg font-bold leading-tight ${valueClassName}`.trim()}>
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{sub}</div>}
    </div>
  );
}

/**
 * Shared multi-year economics panel: 1–10 year horizon slider, discount rate,
 * commodity price/unit controls, KPI tiles (Total Cost, NPV, ROI %, BCR, Payback)
 * and a Recharts cumulative cash-flow chart. Pure display of engine results — no
 * discounted-cash-flow math is duplicated here.
 */
export function EconomicsSummaryPanel({
  econ,
  result,
  onChange,
  onCommodityUnitChange,
  commodityUnitOptions = DEFAULT_COMMODITY_UNIT_OPTIONS,
  basisLabel = 'Owned RPAS',
  title = 'Multi-Year Economics',
  subtitle = 'Discounted cash-flow summary for the current scenario assumptions.',
  className = '',
}: EconomicsSummaryPanelProps) {
  const horizon = Math.min(10, Math.max(1, Math.round(econ.horizonYears || 1)));
  const discountRatePct = Number.isFinite(econ.discountRate)
    ? Math.round(econ.discountRate * 10000) / 100
    : 0;
  const price = Number.isFinite(econ.commodityPricePerUnit)
    ? econ.commodityPricePerUnit
    : 0;

  const chartData = useMemo(() => result.cashFlowByYear, [result.cashFlowByYear]);

  const npvTone =
    result.npvCad > 0
      ? 'text-emerald-700'
      : result.npvCad < 0
        ? 'text-rose-700'
        : 'text-slate-900';
  const roiTone =
    result.roiPct === null
      ? 'text-slate-900'
      : result.roiPct >= 0
        ? 'text-emerald-700'
        : 'text-rose-700';

  return (
    <Card
      title={title}
      subtitle={`${basisLabel} · ${subtitle}`}
      className={className}
      actions={
        <Badge tone={result.npvCad >= 0 ? 'emerald' : 'amber'}>
          {result.horizonYears} yr horizon
        </Badge>
      }
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        <div className="flex flex-col gap-1.5 md:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700">Analysis Horizon</span>
            <Badge tone="neutral">{horizon} yr</Badge>
          </div>
          <input
            type="range"
            aria-label="Analysis horizon in years"
            min={1}
            max={10}
            step={1}
            value={horizon}
            onChange={(event) => onChange({ horizonYears: Number(event.target.value) })}
            className="w-full accent-emerald-600"
          />
          <span className="text-[11px] text-slate-500">
            1 to 10 years; year 0 carries the initial job cost.
          </span>
        </div>

        <NumberInput
          id="econ-discount-rate"
          label="Discount Rate"
          value={discountRatePct}
          onChange={(value) =>
            onChange({
              discountRate: Math.max(0, Math.min(1, (value ?? 0) / 100)),
            })
          }
          unit="%"
          min={0}
          max={30}
          step={0.5}
          allowEmpty={false}
          hint="Used to discount annual forage/crop benefits."
        />

        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Commodity / Benefit Name</span>
          <input
            type="text"
            aria-label="Commodity name"
            value={econ.commodityName}
            onChange={(event) => onChange({ commodityName: event.target.value })}
            placeholder="e.g. Hay"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
          />
          <span className="text-[11px] text-slate-500">
            Shown on labels and reports.
          </span>
        </label>

        <NumberInput
          id="econ-commodity-price"
          label="Commodity Price"
          value={price}
          onChange={(value) =>
            onChange({ commodityPricePerUnit: Math.max(0, value ?? 0) })
          }
          unit={`$/${commodityUnitSuffix(econ.commodityUnit)}`}
          min={0}
          step="any"
          allowEmpty={false}
          hint="Annual benefit = gain × price × treated area."
        />

        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Valuation Unit</span>
          <select
            aria-label="Commodity valuation unit"
            value={econ.commodityUnit}
            onChange={(event) => {
              const next = event.target.value as CommodityUnit;
              if (onCommodityUnitChange) {
                onCommodityUnitChange(next);
              } else {
                onChange({ commodityUnit: next });
              }
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
          >
            {commodityUnitOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-slate-500">
            Hay $/ton or grazing $/AUM for pasture.
          </span>
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-6">
        <KpiTile
          label="Total Initial Cost"
          value={formatCurrency(result.initialTotalCostCad, 0)}
          sub={`One-time job cost (${basisLabel}).`}
        />
        <KpiTile
          label={`NPV (${result.horizonYears} yr)`}
          value={formatCurrency(result.npvCad, 0)}
          sub={`PV benefits ${formatCurrency(result.pvBenefitsCad, 0)} at ${discountRatePct.toFixed(1)}%.`}
          valueClassName={npvTone}
        />
        <KpiTile
          label="ROI %"
          value={safePct(result.roiPct)}
          sub={`Nominal net gain ${formatCurrency(result.netGainNominalCad, 0)}.`}
          valueClassName={roiTone}
        />
        <KpiTile
          label="Benefit-Cost Ratio"
          value={safeRatio(result.bcr)}
          sub="PV benefits ÷ initial cost."
        />
        <KpiTile
          label="Simple Payback"
          value={formatPayback(result)}
          sub={`Annual benefit ${formatCurrency(result.annualBenefitCad, 0)}/yr.`}
        />
        <KpiTile
          label="Annual Benefit"
          value={formatCurrency(result.annualBenefitCad, 0)}
          sub={
            econ.commodityUnit === 'ton'
              ? 'Hay valuation at $/ton.'
              : econ.commodityUnit === 'AUM'
                ? 'Grazing valuation at $/AUM.'
                : 'Crop valuation at $/bu.'
          }
        />
      </div>

      <div className="mt-4 h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 12, right: 20, bottom: 8, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              dataKey="year"
              tick={{ fontSize: 11 }}
              stroke="#94a3b8"
              tickFormatter={(value: number) => (value === 0 ? 'Yr 0' : `Yr ${value}`)}
            />
            <YAxis
              tickFormatter={formatAxisCurrency}
              tick={{ fontSize: 11 }}
              stroke="#94a3b8"
              width={58}
            />
            <Tooltip
              formatter={formatTooltipCurrency}
              labelFormatter={(label) => `Year ${label}`}
              contentStyle={{ fontSize: 12, borderRadius: 8 }}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
            <Line
              type="monotone"
              dataKey="cumulativeNominal"
              name="Cumulative Nominal"
              stroke="#d97706"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={{ r: 2.5 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="cumulativeDiscounted"
              name="Cumulative Discounted (NPV)"
              stroke="#059669"
              strokeWidth={2.5}
              dot={{ r: 3 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        Cumulative cash flow starts at negative initial cost in Year 0 and adds the annual benefit.
        The discounted line is the NPV path used for the KPI above.
      </p>
    </Card>
  );
}

export default EconomicsSummaryPanel;
