import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle } from 'lucide-react';
import type { BreakEvenPoint, OwnershipCostResult } from '../../types/results';
import { Badge, CalloutBanner, Card } from '../ui';
import { formatCurrency } from '../../engine/units';

export interface OwnershipChartsProps {
  result: OwnershipCostResult;
  customRatePerAc: number;
  customRateLabel?: string;
  /** Pre-computed by generateBreakEvenSeries() in ownershipEngine.ts. */
  series: BreakEvenPoint[];
}

interface CostBarDatum {
  name: string;
  value: number;
  fill: string;
  group: 'Fixed' | 'Variable';
}

const formatAcresTick = (value: number): string =>
  `${Math.round(value).toLocaleString('en-CA')}`;

function formatAxisCurrency(value: number | string): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return '$0';
  return `$${numeric.toFixed(0)}`;
}

function formatTooltipCurrency(value: number | string | Array<number | string>): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const numeric = typeof raw === 'number' ? raw : Number(raw);
  return formatCurrency(Number.isFinite(numeric) ? numeric : 0, 2);
}

export function OwnershipCharts({
  result,
  customRatePerAc,
  customRateLabel = 'Custom applicator rate',
  series,
}: OwnershipChartsProps) {
  const maxSeriesAcres = series.length > 0 ? series[series.length - 1]!.acres : 2500;
  const domainMin = Math.max(1, Math.min(100, result.annualAcres));
  const domainMax = Math.max(
    maxSeriesAcres,
    result.annualAcres,
    result.breakEvenAcres !== null ? result.breakEvenAcres : 0,
  );

  const currentInDomain =
    result.annualAcres >= domainMin && result.annualAcres <= domainMax;
  const breakEvenInDomain =
    result.breakEvenAcres !== null &&
    result.breakEvenAcres >= domainMin &&
    result.breakEvenAcres <= domainMax;

  const annualHours =
    result.effectiveWorkRateAcPerHr > 0
      ? result.annualAcres / result.effectiveWorkRateAcPerHr
      : 0;

  const costBars = useMemo<CostBarDatum[]>(
    () => [
      {
        name: 'Depreciation',
        value: result.annualFixed.depreciation,
        fill: '#047857',
        group: 'Fixed',
      },
      {
        name: 'Interest',
        value: result.annualFixed.interest,
        fill: '#059669',
        group: 'Fixed',
      },
      {
        name: 'Insurance',
        value: result.annualFixed.insurance,
        fill: '#10b981',
        group: 'Fixed',
      },
      {
        name: 'Fixed Repairs',
        value: result.annualFixed.repairsFixed,
        fill: '#34d399',
        group: 'Fixed',
      },
      {
        name: 'Licensing / SFOC',
        value: result.annualFixed.licensingSfoc,
        fill: '#6ee7b7',
        group: 'Fixed',
      },
      {
        name: 'Storage',
        value: result.annualFixed.storage,
        fill: '#a7f3d0',
        group: 'Fixed',
      },
      {
        name: 'Operator Labor',
        value: result.variableHourly.operatorWage * annualHours,
        fill: '#b45309',
        group: 'Variable',
      },
      {
        name: 'Generator Fuel',
        value: result.variableHourly.generatorFuel * annualHours,
        fill: '#d97706',
        group: 'Variable',
      },
      {
        name: 'Battery Cycle Reserve',
        value: result.variableHourly.batteryCycleReserve * annualHours,
        fill: '#f59e0b',
        group: 'Variable',
      },
      {
        name: 'Variable Maintenance',
        value: result.variableHourly.variableMaint * annualHours,
        fill: '#fbbf24',
        group: 'Variable',
      },
    ],
    [result, annualHours],
  );

  const totalAnnualOwnedCost =
    result.annualFixed.totalAnnualFixed + result.variableCostPerAc * result.annualAcres;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card
        title="Break-Even Annual Acres"
        subtitle={`Owned total $/ac vs. ${customRateLabel.toLowerCase()} of ${formatCurrency(customRatePerAc, 2)}/ac`}
        actions={
          result.breakEvenAcres === null ? (
            <Badge tone="amber">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Never breaks even
            </Badge>
          ) : (
            <Badge tone="emerald">
              Break-even at {Math.round(result.breakEvenAcres).toLocaleString('en-CA')} ac
            </Badge>
          )
        }
      >
        {result.breakEvenAcres === null ? (
          <CalloutBanner tone="warning" title="Never breaks even at this custom rate">
            {result.breakEvenReason ??
              'Never breaks even — variable operating cost per acre equals or exceeds the custom applicator rate.'}
          </CalloutBanner>
        ) : (
          <p className="mb-3 text-xs text-slate-600">
            Ownership becomes cheaper than hiring a custom applicator above{' '}
            <span className="font-semibold text-slate-800">
              {Math.round(result.breakEvenAcres).toLocaleString('en-CA')} ac/yr
            </span>
            . Your current farm is{' '}
            <span className="font-semibold text-slate-800">
              {Math.round(result.annualAcres).toLocaleString('en-CA')} ac/yr
            </span>
            .
          </p>
        )}

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 12, right: 20, bottom: 8, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                type="number"
                dataKey="acres"
                domain={[domainMin, domainMax]}
                tickFormatter={formatAcresTick}
                tick={{ fontSize: 11 }}
                stroke="#94a3b8"
                label={{
                  value: 'Annual Treated Acres',
                  position: 'insideBottom',
                  offset: -2,
                  fontSize: 11,
                  fill: '#64748b',
                }}
              />
              <YAxis
                tickFormatter={formatAxisCurrency}
                tick={{ fontSize: 11 }}
                stroke="#94a3b8"
                width={56}
                label={{
                  value: '$/ac',
                  angle: -90,
                  position: 'insideLeft',
                  fontSize: 11,
                  fill: '#64748b',
                }}
              />
              <Tooltip
                formatter={formatTooltipCurrency}
                labelFormatter={(label) =>
                  `${Number(label).toLocaleString('en-CA')} ac/yr`
                }
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line
                type="monotone"
                dataKey="ownedTotalPerAc"
                name="Owned Total $/ac"
                stroke="#059669"
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="customPerAc"
                name={`${customRateLabel} $/ac`}
                stroke="#64748b"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="ownedVariablePerAc"
                name="Owned Variable Floor $/ac"
                stroke="#d97706"
                strokeWidth={1.5}
                strokeDasharray="2 4"
                dot={false}
                isAnimationActive={false}
              />
              {breakEvenInDomain && result.breakEvenAcres !== null && (
                <>
                  <ReferenceLine
                    x={result.breakEvenAcres}
                    stroke="#059669"
                    strokeDasharray="4 4"
                  />
                  <ReferenceDot
                    x={result.breakEvenAcres}
                    y={customRatePerAc}
                    r={5}
                    fill="#059669"
                    stroke="#ffffff"
                    label={{
                      value: 'Break-even',
                      position: 'top',
                      fill: '#065f46',
                      fontSize: 11,
                    }}
                  />
                </>
              )}
              {currentInDomain && (
                <ReferenceDot
                  x={result.annualAcres}
                  y={result.totalCostPerAc}
                  r={6}
                  fill="#0f172a"
                  stroke="#ffffff"
                  label={{
                    value: 'Your farm',
                    position: 'bottom',
                    fill: '#0f172a',
                    fontSize: 11,
                  }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card
        title="Annual Fixed + Variable Cost Breakdown"
        subtitle={`Estimated total annual ownership cost: ${formatCurrency(totalAnnualOwnedCost, 0)}/yr at ${Math.round(result.annualAcres).toLocaleString('en-CA')} ac (${formatCurrency(result.totalCostPerAc, 2)}/ac)`}
      >
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={costBars}
              layout="vertical"
              margin={{ top: 4, right: 24, bottom: 4, left: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis
                type="number"
                tickFormatter={formatAxisCurrency}
                tick={{ fontSize: 11 }}
                stroke="#94a3b8"
              />
              <YAxis
                type="category"
                dataKey="name"
                width={132}
                tick={{ fontSize: 11 }}
                stroke="#94a3b8"
              />
              <Tooltip
                formatter={formatTooltipCurrency}
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar
                dataKey="value"
                name="Annual cost ($/yr)"
                barSize={16}
                isAnimationActive={false}
              >
                {costBars.map((entry) => (
                  <Cell key={entry.name} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          Green bars are annual fixed costs. Amber bars are variable costs (operator labour,
          generator fuel, battery cycle reserve, and variable maintenance) scaled to annual
          operating hours at the current effective work rate of{' '}
          {result.effectiveWorkRateAcPerHr.toFixed(1)} ac/hr.
        </p>
      </Card>
    </div>
  );
}
