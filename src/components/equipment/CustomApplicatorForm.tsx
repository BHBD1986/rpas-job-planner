import { ExternalLink, RotateCcw } from 'lucide-react';
import type { BenchmarkRates, CatalogReferenceLinks } from '../../types/catalog';
import type { CustomRpasParams } from '../../types/equipment';
import { Badge, Button, CalloutBanner, Card, NumberInput } from '../ui';
import { formatCurrency } from '../../engine/units';

export interface CustomApplicatorFormProps {
  customRpas: CustomRpasParams;
  benchmarkRates: BenchmarkRates;
  referenceLinks: CatalogReferenceLinks;
  onChange: (patch: Partial<CustomRpasParams>) => void;
}

interface BenchmarkRow {
  label: string;
  perAc: number;
  mobFee: number;
  note: string;
}

export function CustomApplicatorForm({
  customRpas,
  benchmarkRates,
  referenceLinks,
  onChange,
}: CustomApplicatorFormProps) {
  const benchmarkRows: BenchmarkRow[] = [
    {
      label: 'Custom RPAS — spray',
      perAc: benchmarkRates.customRpasSprayPerAc,
      mobFee: benchmarkRates.customRpasMobFeeCad,
      note: 'Course benchmark for drone spraying (SpeedyDrone / Canadian custom RPAS quotes).',
    },
    {
      label: 'Custom RPAS — granular spread',
      perAc: benchmarkRates.customRpasSpreadPerAc,
      mobFee: benchmarkRates.customRpasMobFeeCad,
      note: 'Course benchmark for drone spreading / overseeding.',
    },
    {
      label: 'Custom RPAS — pasture seeding',
      perAc: benchmarkRates.customRpasSeedPerAc,
      mobFee: benchmarkRates.customRpasMobFeeCad,
      note: 'SpeedyDrone-style pasture overseeding benchmark.',
    },
    {
      label: 'Helicopter',
      perAc: benchmarkRates.helicopterPerAc,
      mobFee: benchmarkRates.helicopterMobFeeCad,
      note: 'Manned helicopter application — high mobilization, high per-acre rate.',
    },
    {
      label: 'Spin spreader (ground)',
      perAc: benchmarkRates.spinSpreaderPerAc,
      mobFee: benchmarkRates.spinSpreaderMobFeeCad,
      note: 'Ground spinner spreader; cannot treat wet or standing-crop pasture.',
    },
    {
      label: 'Floater (ground)',
      perAc: benchmarkRates.floaterPerAc,
      mobFee: benchmarkRates.floaterMobFeeCad,
      note: 'High-clearance ground floater for liquid herbicide.',
    },
    {
      label: 'Valmar (ground)',
      perAc: benchmarkRates.valmarPerAc,
      mobFee: benchmarkRates.valmarMobFeeCad,
      note: 'Pull-type granular applicator for pasture seeding.',
    },
  ];

  const applyCourseBenchmarks = () => {
    onChange({
      sprayRatePerAc: benchmarkRates.customRpasSprayPerAc,
      spreadRatePerAc: benchmarkRates.customRpasSpreadPerAc,
      seedingRatePerAc: benchmarkRates.customRpasSeedPerAc,
      mobilizationFeeCad: benchmarkRates.customRpasMobFeeCad,
      minimumJobCad: benchmarkRates.customRpasMinJobCad,
    });
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card
        title="Custom RPAS Applicator Rates"
        subtitle="Enter quoted per-acre rates and fees from a local custom drone applicator."
        actions={
          <Button size="sm" variant="secondary" onClick={applyCourseBenchmarks}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Use catalog benchmarks
          </Button>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <NumberInput
            id="custom-spray-rate"
            label="Custom Spray Rate ($/ac)"
            value={customRpas.sprayRatePerAc}
            onChange={(v) => onChange({ sprayRatePerAc: v ?? 0 })}
            unit="$/ac"
            min={0}
            step={0.5}
            hint="Liquid spray application, e.g. herbicide or foliar micronutrient."
          />
          <NumberInput
            id="custom-spread-rate"
            label="Custom Spread Rate ($/ac)"
            value={customRpas.spreadRatePerAc}
            onChange={(v) => onChange({ spreadRatePerAc: v ?? 0 })}
            unit="$/ac"
            min={0}
            step={0.5}
            hint="Dry granular broadcast, e.g. fall herbicide or granular micronutrient."
          />
          <NumberInput
            id="custom-seeding-rate"
            label="Custom Pasture Seeding Rate ($/ac)"
            value={customRpas.seedingRatePerAc}
            onChange={(v) => onChange({ seedingRatePerAc: v ?? 0 })}
            unit="$/ac"
            min={0}
            step={0.5}
            hint="Pasture overseeding / reseeding with a spreader drone."
          />
          <NumberInput
            id="custom-mobilization-fee"
            label="Mobilization / Travel Fee ($)"
            value={customRpas.mobilizationFeeCad}
            onChange={(v) => onChange({ mobilizationFeeCad: v ?? 0 })}
            unit="$"
            min={0}
            step={25}
            hint="One-time call-out, travel, or setup charge per job."
          />
          <NumberInput
            id="custom-minimum-job"
            label="Minimum Job Fee ($)"
            value={customRpas.minimumJobCad}
            onChange={(v) => onChange({ minimumJobCad: v ?? 0 })}
            unit="$"
            min={0}
            step={25}
            hint="Smallest invoice a custom applicator will accept; applies when rate × acres + mobilization is lower."
            className="sm:col-span-2"
          />
        </div>

        <div className="mt-4 space-y-2">
          <CalloutBanner tone="info" title="SpeedyDrone / Canadian custom RPAS notes">
            Canadian custom drone applicators typically quote{' '}
            {formatCurrency(benchmarkRates.customRpasSpreadPerAc, 2)}–$
            {benchmarkRates.customRpasSprayPerAc.toFixed(2)}/ac depending on spray vs. granular
            work, plus travel and a minimum job charge. Confirm current local quotes before
            relying on a single number.
            <span className="mt-1 flex flex-wrap gap-3">
              <a
                href={referenceLinks.speedyDroneOverseeding}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-sky-700 underline hover:text-sky-900"
              >
                SpeedyDrone pasture overseeding reference
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href={referenceLinks.auav}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-sky-700 underline hover:text-sky-900"
              >
                AUAV Canadian pricing
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </span>
          </CalloutBanner>
        </div>
      </Card>

      <Card
        title="Canadian Application Benchmarks"
        subtitle="Course reference rates for custom RPAS and conventional application methods."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Method
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  $/ac
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  Mob. fee
                </th>
              </tr>
            </thead>
            <tbody>
              {benchmarkRows.map((row) => (
                <tr key={row.label} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-3">
                    <div className="font-medium text-slate-800">{row.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{row.note}</div>
                  </td>
                  <td className="py-2 pr-3 text-right font-semibold text-slate-800">
                    {formatCurrency(row.perAc, 2)}
                  </td>
                  <td className="py-2 pr-3 text-right text-slate-600">
                    {formatCurrency(row.mobFee, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Badge tone="sky">Catalog editable</Badge>
          <span className="text-[11px] text-slate-500">
            Override any benchmark value in the Price Catalog editor.
          </span>
        </div>
      </Card>
    </div>
  );
}
