import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle } from 'lucide-react';
import type { ComparisonRow } from '../../../types/results';
import type { UnitSystem } from '../../../types/workspace';
import { Badge, CalloutBanner, Card } from '../../ui';
import { ACRES_TO_HA, formatArea, formatCurrency } from '../../../engine/units';

export interface ComparisonTableProps {
  rows: ReadonlyArray<ComparisonRow>;
  units: UnitSystem;
  title?: string;
  subtitle?: string;
  className?: string;
}

interface ComparisonChartDatum {
  name: string;
  totalCostCad: number;
  annualBenefitCad: number;
  npvCad: number;
}

function formatNullablePct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(1)}%`;
}

function formatPayback(row: ComparisonRow): string {
  if (row.simplePaybackYears === null || !Number.isFinite(row.simplePaybackYears)) {
    return '—';
  }
  return `${row.simplePaybackYears.toFixed(1)} yr`;
}

function chartLabel(label: string): string {
  return label.length > 22 ? `${label.slice(0, 20)}…` : label;
}

function formatAxisCurrency(value: number | string): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return '$0';
  const abs = Math.abs(numeric);
  const sign = numeric < 0 ? '-' : '';
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(0)}k`;
  return `${sign}$${abs.toFixed(0)}`;
}

function formatChartTooltip(
  value: number | string | Array<number | string>,
  name?: string | number
): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const numeric = typeof raw === 'number' ? raw : Number(raw);
  const label = name !== undefined ? `${String(name)}: ` : '';
  return `${label}${formatCurrency(Number.isFinite(numeric) ? numeric : 0, 0)}`;
}

function costPerAreaLabel(units: UnitSystem): string {
  return units === 'metric' ? '/ha' : '/ac';
}

function convertPerAcreCost(perAc: number, units: UnitSystem): number {
  if (!Number.isFinite(perAc)) return 0;
  return units === 'metric' ? perAc / ACRES_TO_HA : perAc;
}

/**
 * Shared side-by-side comparison table + Recharts bar chart for
 * Owned RPAS vs. Custom RPAS vs. Alternative (e.g. Helicopter) vs. Do Nothing.
 * All numbers come straight from the engine's `ComparisonRow[]`.
 */
export function ComparisonTable({
  rows,
  units,
  title = 'Owned RPAS vs. Custom RPAS vs. Alternatives',
  subtitle = 'One-time job cost, annual forage/crop benefit, NPV, ROI and simple payback by option.',
  className = '',
}: ComparisonTableProps) {
  const chartData = useMemo<ComparisonChartDatum[]>(
    () =>
      rows.map((row) => ({
        name: chartLabel(row.label),
        totalCostCad: Number.isFinite(row.totalCostCad) ? row.totalCostCad : 0,
        annualBenefitCad: Number.isFinite(row.annualBenefitCad) ? row.annualBenefitCad : 0,
        npvCad: Number.isFinite(row.npvCad) ? row.npvCad : 0,
      })),
    [rows]
  );

  const incompleteRows = rows.filter((row) => row.isIncomplete);
  const areaSuffix = costPerAreaLabel(units);

  if (rows.length === 0) {
    return (
      <Card title={title} subtitle={subtitle} className={className}>
        <CalloutBanner tone="info">
          Add management zones and complete the required inputs to compare alternatives.
        </CalloutBanner>
      </Card>
    );
  }

  return (
    <Card
      title={title}
      subtitle={subtitle}
      className={className}
      actions={
        incompleteRows.length > 0 ? (
          <Badge tone="amber">
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {incompleteRows.length} incomplete
          </Badge>
        ) : (
          <Badge tone="emerald">All options calculated</Badge>
        )
      }
    >
      {incompleteRows.length > 0 && (
        <CalloutBanner tone="warning" className="mb-3">
          Some alternatives are marked incomplete because required Blue Book or application inputs are
          still missing. Their costs/benefits will update once the scenario is complete.
        </CalloutBanner>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3 font-semibold">Option</th>
              <th className="px-2 py-2 text-right font-semibold">Treated Area</th>
              <th className="px-2 py-2 text-right font-semibold">Product</th>
              <th className="px-2 py-2 text-right font-semibold">Application</th>
              <th className="px-2 py-2 text-right font-semibold">Mobilization</th>
              <th className="px-2 py-2 text-right font-semibold">Trampling</th>
              <th className="px-2 py-2 text-right font-semibold">Total Cost</th>
              <th className="px-2 py-2 text-right font-semibold">Cost{areaSuffix}</th>
              <th className="px-2 py-2 text-right font-semibold">Annual Benefit</th>
              <th className="px-2 py-2 text-right font-semibold">NPV</th>
              <th className="px-2 py-2 text-right font-semibold">ROI</th>
              <th className="py-2 pl-2 text-right font-semibold">Payback</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isDoNothing = row.id === 'do_nothing';
              const isOwned = row.id === 'owned_rpas';
              return (
                <tr
                  key={row.id}
                  className={`border-b border-slate-100 ${
                    isOwned ? 'bg-emerald-50/40' : isDoNothing ? 'bg-slate-50/60' : ''
                  }`}
                >
                  <td className="py-2 pr-3 font-medium text-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{row.label}</span>
                      {row.isIncomplete && <Badge tone="amber">Incomplete</Badge>}
                    </div>
                    {row.note && <div className="mt-0.5 text-[11px] text-slate-500">{row.note}</div>}
                  </td>
                  <td className="px-2 py-2 text-right text-slate-700">
                    {row.treatedAcres > 0 ? formatArea(row.treatedAcres, units, 1) : '—'}
                  </td>
                  <td className="px-2 py-2 text-right text-slate-700">
                    {formatCurrency(row.productCostCad, 2)}
                  </td>
                  <td className="px-2 py-2 text-right text-slate-700">
                    {formatCurrency(row.applicationCostCad, 2)}
                  </td>
                  <td className="px-2 py-2 text-right text-slate-700">
                    {formatCurrency(row.mobilizationCostCad, 2)}
                  </td>
                  <td className="px-2 py-2 text-right text-slate-700">
                    {formatCurrency(row.tramplingLossCad, 2)}
                  </td>
                  <td className="px-2 py-2 text-right font-semibold text-slate-900">
                    {formatCurrency(row.totalCostCad, 2)}
                  </td>
                  <td className="px-2 py-2 text-right text-slate-700">
                    {row.treatedAcres > 0
                      ? formatCurrency(convertPerAcreCost(row.costPerTreatedAc, units), 2)
                      : '—'}
                  </td>
                  <td className="px-2 py-2 text-right text-slate-700">
                    {formatCurrency(row.annualBenefitCad, 2)}
                  </td>
                  <td
                    className={`px-2 py-2 text-right font-medium ${
                      row.npvCad > 0
                        ? 'text-emerald-700'
                        : row.npvCad < 0
                          ? 'text-rose-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {formatCurrency(row.npvCad, 2)}
                  </td>
                  <td
                    className={`px-2 py-2 text-right font-medium ${
                      row.roiPct === null
                        ? 'text-slate-600'
                        : row.roiPct >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {formatNullablePct(row.roiPct)}
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-700">
                    {formatPayback(row)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 12, right: 16, bottom: 24, left: 4 }}
            barGap={4}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10 }}
              stroke="#94a3b8"
              interval={0}
              angle={-12}
              textAnchor="end"
              height={54}
            />
            <YAxis
              tickFormatter={formatAxisCurrency}
              tick={{ fontSize: 11 }}
              stroke="#94a3b8"
              width={58}
            />
            <Tooltip
              formatter={formatChartTooltip}
              contentStyle={{ fontSize: 12, borderRadius: 8 }}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar
              dataKey="totalCostCad"
              name="Total Job Cost"
              fill="#f59e0b"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
            <Bar
              dataKey="annualBenefitCad"
              name="Annual Benefit"
              fill="#10b981"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
            <Bar
              dataKey="npvCad"
              name="Multi-Year NPV"
              fill="#0284c7"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        Do Nothing is the zero-cost, zero-benefit baseline. NPV, ROI and simple payback use the
        horizon and discount rate configured in the Multi-Year Economics panel.
      </p>
    </Card>
  );
}

export default ComparisonTable;
