import {
  AlertTriangle,
  Clock,
  Gauge,
  Package,
  Plane,
  Scale,
  Timer,
} from 'lucide-react';
import type { FlightResult } from '../../../types/results';
import type { UnitSystem } from '../../../types/workspace';
import { Badge, CalloutBanner, Card } from '../../ui';
import {
  formatArea,
  formatHours,
  formatVolume,
  kgToLb,
} from '../../../engine/units';

export interface FlightLogisticsCardProps {
  flight: FlightResult;
  units: UnitSystem;
  title?: string;
  subtitle?: string;
  /** Label for the material total, e.g. "Total Seed" or "Total Spray Water". */
  materialLabel?: string;
  className?: string;
}

interface StatItem {
  label: string;
  value: string;
  sub?: string;
  icon: typeof Clock;
}

/**
 * Displays RPAS load sizing, payload limiting factor, material/water totals, and
 * flight/ferry/turnaround hours straight from `computeFlightMetrics()`. When the flight
 * result is invalid (e.g. missing Blue Book water volume) it shows a graceful banner
 * and dashes instead of NaN.
 */
export function FlightLogisticsCard({
  flight,
  units,
  title = 'Flight Logistics',
  subtitle = 'Loads, limiting factor, material totals and job hours from the flight physics engine.',
  materialLabel,
  className = '',
}: FlightLogisticsCardProps) {
  const isValid = flight.isValid;
  const isLiquid = flight.totalProductOrWaterUnit === 'gal';
  const effectivePayloadKg = isValid ? flight.effectivePayloadKg : null;
  const materialTotal =
    isValid && effectivePayloadKg !== null
      ? formatVolume(flight.totalProductOrWater, units, isLiquid ? 'liquid' : 'mass', 1)
      : '—';

  const stats: StatItem[] = [
    {
      label: 'Loads Required',
      value: isValid ? `${flight.loadsRequired.toLocaleString('en-CA')}` : '—',
      sub: isValid
        ? `${formatArea(flight.acresPerLoad, units, 1)} per load`
        : 'Waiting for valid rate/volume',
      icon: Package,
    },
    {
      label: 'Limiting Factor',
      value: isValid
        ? flight.limitingFactor === 'mass'
          ? 'Mass (payload)'
          : 'Volume (tank/hopper)'
        : '—',
      sub:
        effectivePayloadKg !== null
          ? `Effective payload ${effectivePayloadKg.toFixed(1)} kg (${kgToLb(effectivePayloadKg).toFixed(1)} lb)`
          : 'Density and aircraft limits',
      icon: Scale,
    },
    {
      label: materialLabel ?? (isLiquid ? 'Total Spray Water' : 'Total Product'),
      value: materialTotal,
      sub: isValid
        ? `${flight.totalProductOrWater.toLocaleString('en-CA', { maximumFractionDigits: 2 })} ${isLiquid ? 'US gal' : 'lb'} raw`
        : 'Enter required inputs first',
      icon: Plane,
    },
    {
      label: 'Effective Work Rate',
      value: isValid ? `${formatArea(flight.effectiveAcPerHr, units, 1)}/hr` : '—',
      sub: isValid
        ? `${formatHours(flight.totalJobHours, 2)} total job time`
        : 'Treated area ÷ total job hours',
      icon: Gauge,
    },
    {
      label: 'Active Flight Time',
      value: isValid ? formatHours(flight.totalFlightHours, 2) : '—',
      sub: 'Spray/spread passes over treated acres',
      icon: Plane,
    },
    {
      label: 'Ferry Time',
      value: isValid ? formatHours(flight.totalFerryHours, 2) : '—',
      sub: 'Round-trip ferry between loads',
      icon: Clock,
    },
    {
      label: 'Turnaround Time',
      value: isValid ? formatHours(flight.totalTurnaroundHours, 2) : '—',
      sub: 'Refill / battery swap between loads',
      icon: Timer,
    },
    {
      label: 'Total Job Hours',
      value: isValid ? formatHours(flight.totalJobHours, 2) : '—',
      sub: 'Flight + ferry + turnaround',
      icon: Clock,
    },
  ];

  return (
    <Card
      title={title}
      subtitle={subtitle}
      className={className}
      actions={
        isValid ? (
          <Badge tone={flight.limitingFactor === 'mass' ? 'sky' : 'emerald'}>
            {flight.limitingFactor === 'mass' ? 'Mass-limited' : 'Volume-limited'}
          </Badge>
        ) : (
          <Badge tone="amber">
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            Incomplete
          </Badge>
        )
      }
    >
      {!isValid && (
        <CalloutBanner
          tone="warning"
          title="Flight logistics waiting on inputs"
          className="mb-3"
        >
          {flight.missingReason ??
            'Enter the required application rate / water volume to calculate loads, hours, and effective work rate.'}
        </CalloutBanner>
      )}

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="min-w-0 truncate">{stat.label}</span>
              </div>
              <div className="mt-1 text-sm font-bold leading-tight text-slate-900">
                {stat.value}
              </div>
              {stat.sub && (
                <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                  {stat.sub}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export default FlightLogisticsCard;
