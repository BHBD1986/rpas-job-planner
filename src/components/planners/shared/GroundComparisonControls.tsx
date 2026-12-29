import { CalloutBanner, Card, NumberInput } from '../../ui';
import { ACRES_TO_HA, formatArea, formatCurrency } from '../../../engine/units';
import type { AlternativeParams } from '../../../types/planners';
import type { CatalogData } from '../../../types/catalog';
import type { UnitSystem } from '../../../types/workspace';

type GroundAlternativeMode = 'custom_spin_spreader' | 'custom_floater' | 'custom_valmar';

interface GroundOption {
  value: GroundAlternativeMode;
  label: string;
  ratePerAc: number;
  mobFeeCad: number;
  description: string;
}

export interface GroundComparisonControlsProps {
  alternative: AlternativeParams;
  onChange: (patch: Partial<AlternativeParams>) => void;
  catalog: CatalogData;
  /** Zoned/treated acres used by the RPAS and the Spot-Zone ground option. */
  spotAcres: number;
  /** Full net treatable field acres used by Whole-Field Broadcast. */
  netFieldAcres: number;
  /** Total product cost for the zoned acres from the engine result. */
  spotProductCostCad: number;
  units: UnitSystem;
  /** Show the Valmar / pneumatic applicator option (Planner 3). */
  allowValmar?: boolean;
  /** Word used in the dynamic savings sentence (e.g. "product", "granular herbicide"). */
  productLabel?: string;
  className?: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function safeFinite(value: number | null | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Shared crop-ground comparison controls for Planners 2 & 3:
 * - Custom Spin Spreader / Floater (and Valmar / Pneumatic for fall herbicide)
 * - Spot-Zone Only (same acres as RPAS) vs. Whole-Field Broadcast toggle
 * - Editable custom rate, mobilization fee, trampling loss % and crop value $/ac
 * - Dynamic product-savings callout sentence vs. broadcasting the whole field
 */
export function GroundComparisonControls({
  alternative,
  onChange,
  catalog,
  spotAcres,
  netFieldAcres,
  spotProductCostCad,
  units,
  allowValmar = false,
  productLabel = 'product',
  className = '',
}: GroundComparisonControlsProps) {
  const rates = catalog.benchmarkRates;
  const allOptions: GroundOption[] = [
    {
      value: 'custom_spin_spreader',
      label: 'Custom Spin Spreader',
      ratePerAc: rates.spinSpreaderPerAc,
      mobFeeCad: rates.spinSpreaderMobFeeCad,
      description:
        'Truck-mounted spinner spreader for granular product; limited by wet soils and crop stage.',
    },
    {
      value: 'custom_floater',
      label: 'Custom Floater',
      ratePerAc: rates.floaterPerAc,
      mobFeeCad: rates.floaterMobFeeCad,
      description:
        'High-clearance floater for wider application windows, with higher per-acre and mobilization cost.',
    },
    {
      value: 'custom_valmar',
      label: 'Valmar / Pneumatic Applicator',
      ratePerAc: rates.valmarPerAc,
      mobFeeCad: rates.valmarMobFeeCad,
      description:
        'Pneumatic granular applicator for accurate low-rate placement; spot-zone friendly but higher mobilization.',
    },
  ];
  const options = allowValmar
    ? allOptions
    : allOptions.filter((option) => option.value !== 'custom_valmar');

  const fallbackOption = options[0] ?? allOptions[0]!;
  const currentOption =
    options.find((option) => option.value === alternative.selected) ?? fallbackOption;

  const safeSpotAcres = Math.max(0, safeFinite(spotAcres));
  const safeNetFieldAcres = Math.max(safeSpotAcres, safeFinite(netFieldAcres));
  const safeSpotProductCost = Math.max(0, safeFinite(spotProductCostCad));
  const weightedProductCostPerAc =
    safeSpotAcres > 0 ? safeSpotProductCost / safeSpotAcres : 0;
  const wholeFieldProductCost = safeNetFieldAcres * weightedProductCostPerAc;
  const productSavings = Math.max(0, wholeFieldProductCost - safeSpotProductCost);
  const groundTreatedAcres = alternative.applyWholeField
    ? safeNetFieldAcres
    : safeSpotAcres;
  const groundApplicationCost =
    groundTreatedAcres * Math.max(0, safeFinite(alternative.customRatePerAc));
  const groundMobilizationCost =
    groundTreatedAcres > 0 ? Math.max(0, safeFinite(alternative.mobilizationFeeCad)) : 0;

  const rateUnit = units === 'metric' ? '$/ha' : '$/ac';
  const toDisplayPerArea = (valuePerAc: number | null | undefined): number =>
    round2(
      units === 'metric'
        ? safeFinite(valuePerAc) / ACRES_TO_HA
        : safeFinite(valuePerAc),
    );
  const fromDisplayPerArea = (value: number | null): number => {
    const safe = Math.max(0, value === null || !Number.isFinite(value) ? 0 : value);
    return units === 'metric' ? safe * ACRES_TO_HA : safe;
  };

  const handleModeChange = (nextMode: string) => {
    const next = options.find((option) => option.value === nextMode);
    if (!next) return;
    onChange({
      selected: next.value,
      customRatePerAc: next.ratePerAc,
      mobilizationFeeCad: next.mobFeeCad,
    });
  };

  const savingsTone =
    !alternative.applyWholeField && productSavings > 0 ? 'success' : 'info';

  return (
    <Card
      title="Ground Rig Comparison Controls"
      subtitle="Compare Owned / Custom RPAS against a custom ground applicator on spot zones vs. whole-field broadcast."
      className={className}
      bodyClassName="p-4"
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-1 lg:col-span-4">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-700">
              Ground Application Alternative
            </span>
            <select
              aria-label="Ground application alternative"
              value={currentOption.value}
              onChange={(event) => handleModeChange(event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} — {formatCurrency(option.ratePerAc, 2)}/ac +{' '}
                  {formatCurrency(option.mobFeeCad, 0)} mob
                </option>
              ))}
            </select>
          </label>
          <p className="text-[11px] leading-snug text-slate-500">
            {currentOption.description}
          </p>
        </div>

        <div className="flex flex-col gap-1.5 lg:col-span-4">
          <span className="text-xs font-medium text-slate-700">Application Area</span>
          <div
            role="group"
            aria-label="Ground application area"
            className="inline-flex w-fit rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-medium"
          >
            <button
              type="button"
              aria-pressed={!alternative.applyWholeField}
              onClick={() => onChange({ applyWholeField: false })}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                !alternative.applyWholeField
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Spot-Zone Only
            </button>
            <button
              type="button"
              aria-pressed={alternative.applyWholeField}
              onClick={() => onChange({ applyWholeField: true })}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                alternative.applyWholeField
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Whole-Field Broadcast
            </button>
          </div>
          <p className="text-[11px] leading-snug text-slate-500">
            {alternative.applyWholeField
              ? `Whole-field broadcast treats all ${formatArea(safeNetFieldAcres, units, 1)} of net field acres.`
              : `Spot-zone only treats ${formatArea(safeSpotAcres, units, 1)} — the same acres as the RPAS.`}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 lg:col-span-4">
          <NumberInput
            id="ground-custom-rate"
            label="Custom Application Rate"
            value={toDisplayPerArea(alternative.customRatePerAc)}
            onChange={(value) =>
              onChange({ customRatePerAc: fromDisplayPerArea(value) })
            }
            unit={rateUnit}
            min={0}
            step={0.25}
            allowEmpty={false}
          />
          <NumberInput
            id="ground-mobilization-fee"
            label="Mobilization Fee"
            value={Math.max(0, safeFinite(alternative.mobilizationFeeCad))}
            onChange={(value) =>
              onChange({
                mobilizationFeeCad: Math.max(
                  0,
                  value === null || !Number.isFinite(value) ? 0 : value,
                ),
              })
            }
            unit="$"
            min={0}
            step={25}
            allowEmpty={false}
          />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <NumberInput
          id="ground-trampling-loss"
          label="Trampling Loss"
          value={Math.min(100, Math.max(0, safeFinite(alternative.tramplingLossPct)))}
          onChange={(value) =>
            onChange({
              tramplingLossPct: Math.min(
                100,
                Math.max(0, value === null || !Number.isFinite(value) ? 0 : value),
              ),
            })
          }
          unit="%"
          min={0}
          max={100}
          step={0.5}
          allowEmpty={false}
          hint="Crop loss from ground-rig wheel tracks on treated acres."
        />
        <NumberInput
          id="ground-crop-value"
          label="Crop Value"
          value={toDisplayPerArea(alternative.cropValuePerAc)}
          onChange={(value) =>
            onChange({ cropValuePerAc: fromDisplayPerArea(value) })
          }
          unit={rateUnit}
          min={0}
          step={25}
          allowEmpty={false}
          hint="Used to value trampling loss on the ground-treated acres."
        />
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Current Ground Option
          </p>
          <div className="mt-1 text-xs leading-relaxed text-slate-700">
            <div>
              Treated area:{' '}
              <strong className="text-slate-900">
                {formatArea(groundTreatedAcres, units, 1)}
              </strong>
            </div>
            <div>
              Product cost:{' '}
              <strong className="text-slate-900">
                {formatCurrency(
                  alternative.applyWholeField ? wholeFieldProductCost : safeSpotProductCost,
                  0,
                )}
              </strong>
            </div>
            <div>
              Application:{' '}
              <strong className="text-slate-900">
                {formatCurrency(groundApplicationCost, 0)}
              </strong>
            </div>
            <div>
              Mobilization:{' '}
              <strong className="text-slate-900">
                {formatCurrency(groundMobilizationCost, 0)}
              </strong>
            </div>
          </div>
        </div>
      </div>

      <CalloutBanner tone={savingsTone} className="mt-3">
        Applying only to <strong>{formatArea(safeSpotAcres, units, 1)}</strong> zoned acres out
        of <strong>{formatArea(safeNetFieldAcres, units, 1)}</strong> net field acres saves{' '}
        <strong>{formatCurrency(productSavings, 0)}</strong> in {productLabel} vs. whole-field
        broadcast (before application &amp; mobilization fees).
      </CalloutBanner>
    </Card>
  );
}

export default GroundComparisonControls;
