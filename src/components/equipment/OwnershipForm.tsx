import { useState, type ReactNode } from 'react';
import {
  BatteryCharging,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plane,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import type { AircraftSpec, OwnershipParams } from '../../types/equipment';
import { Badge, Button, Card, NumberInput } from '../ui';

export interface OwnershipFormProps {
  ownership: OwnershipParams;
  catalogAircraft: AircraftSpec[];
  /** Catalog-resolved aircraft for the current aircraftId (before per-workspace overrides). */
  baseAircraft: AircraftSpec;
  /** Aircraft with ownership.customAircraftOverride merged in. */
  effectiveAircraft: AircraftSpec;
  onChange: (patch: Partial<OwnershipParams>) => void;
}

interface CollapsibleCardProps {
  title: string;
  subtitle: string;
  icon: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

function CollapsibleCard({
  title,
  subtitle,
  icon,
  defaultOpen = true,
  children,
}: CollapsibleCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card
      title={title}
      subtitle={subtitle}
      actions={
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={open ? `Collapse ${title}` : `Expand ${title}`}
        >
          {icon}
          {open ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
      }
    >
      {open && <div className="space-y-4">{children}</div>}
    </Card>
  );
}

const SELECT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200';
const CHECKBOX_CLASS = 'h-4 w-4 accent-emerald-600';

export function OwnershipForm({
  ownership,
  catalogAircraft,
  baseAircraft,
  effectiveAircraft,
  onChange,
}: OwnershipFormProps) {
  const override = ownership.customAircraftOverride ?? {};
  const hasAircraftOverride = Object.keys(override).length > 0;
  const allocateTruckTrailer = ownership.truckTrailerOverrideCad > 0;

  const updateSpec = (patch: Partial<AircraftSpec>) => {
    onChange({ customAircraftOverride: { ...override, ...patch } });
  };

  const handleAircraftChange = (aircraftId: string) => {
    const next = catalogAircraft.find((item) => item.id === aircraftId);
    if (!next) {
      onChange({ aircraftId });
      return;
    }
    onChange({
      aircraftId,
      customAircraftOverride: undefined,
      batteryPriceOverrideCad: null,
      batteryCount:
        next.recommendedBatteries > 0 ? next.recommendedBatteries : ownership.batteryCount,
      chargerPriceCad: next.chargerPriceCad,
      generatorPriceCad: next.recommendedGeneratorCad,
    });
  };

  const setFarmAcres = (value: number | null) => {
    onChange({ totalAnnualFarmAcres: value ?? 100 });
  };

  const sliderAcres = Math.min(
    10000,
    Math.max(100, Number.isFinite(ownership.totalAnnualFarmAcres) ? ownership.totalAnnualFarmAcres : 100),
  );

  return (
    <div className="space-y-4">
      <CollapsibleCard
        title="1. Aircraft & Kits (Canada)"
        subtitle="Choose a Canadian-market RPAS preset, then override any spec or price to match a dealer quote."
        icon={<Plane className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-xs font-medium text-slate-700">Aircraft Preset</span>
            <select
              aria-label="Aircraft preset"
              value={ownership.aircraftId}
              onChange={(e) => handleAircraftChange(e.target.value)}
              className={SELECT_CLASS}
            >
              {catalogAircraft.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.manufacturer} {item.model}
                  {item.maxPayloadKg > 0 ? ` — ${item.maxPayloadKg} kg payload` : ' — custom'}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-xs font-medium text-slate-700">Selected Aircraft</span>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-800">
              <span className="font-semibold">
                {effectiveAircraft.manufacturer} {effectiveAircraft.model}
              </span>
              <Badge
                tone={effectiveAircraft.mtoWeightKg > 25 ? 'amber' : 'emerald'}
              >
                MTOW {effectiveAircraft.mtoWeightKg} kg
              </Badge>
              {baseAircraft.country && <Badge tone="neutral">{baseAircraft.country}</Badge>}
              {hasAircraftOverride && <Badge tone="sky">Overrides active</Badge>}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-slate-700">Source:</span>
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
              <span>Custom aircraft — no dealer source link</span>
            )}
          </div>
          <div>
            <span className="font-medium text-slate-700">Prices as of:</span>{' '}
            <span>{baseAircraft.asOf || 'Not stated'}</span>
          </div>
          {baseAircraft.quoteNote && <p className="text-[11px] text-slate-500">{baseAircraft.quoteNote}</p>}
          {!baseAircraft.quoteNote && (baseAircraft.baseAirframeCad <= 0 || baseAircraft.batteryPriceCad <= 0) && (
            <p className="text-[11px] text-amber-700">
              This preset ships without a firm CAD price — enter your own dealer quote in the
              override fields below.
            </p>
          )}
        </div>

        {effectiveAircraft.mtoWeightKg > 25 && (
          <p className="text-[11px] text-amber-700">
            Over 25 kg MTOW — see the Transport Canada note above for SFOC/advanced
            authorization requirements.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              className={CHECKBOX_CLASS}
              checked={ownership.includeSprayKit}
              onChange={(e) => onChange({ includeSprayKit: e.target.checked })}
            />
            Include Spray Kit
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              className={CHECKBOX_CLASS}
              checked={ownership.includeSpreaderKit}
              onChange={(e) => onChange({ includeSpreaderKit: e.target.checked })}
            />
            Include Spreader Kit
          </label>
          {hasAircraftOverride && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onChange({ customAircraftOverride: undefined, batteryPriceOverrideCad: null })}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset aircraft overrides
            </Button>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 p-3">
          <div className="mb-2 text-xs font-semibold text-slate-700">
            Prices &amp; Specifications (editable overrides)
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            <NumberInput
              id="aircraft-airframe-price"
              label="Airframe Price"
              value={effectiveAircraft.baseAirframeCad}
              onChange={(v) => updateSpec({ baseAirframeCad: v ?? 0 })}
              unit="$ CAD"
              min={0}
              step={100}
              hint="Base aircraft without payload kits."
            />
            <NumberInput
              id="aircraft-spray-kit-price"
              label="Spray Kit Price"
              value={effectiveAircraft.sprayKitCad}
              onChange={(v) => updateSpec({ sprayKitCad: v ?? 0 })}
              unit="$ CAD"
              min={0}
              step={100}
              hint="Liquid spray kit/tank if sold separately."
            />
            <NumberInput
              id="aircraft-spreader-kit-price"
              label="Spreader Kit Price"
              value={effectiveAircraft.spreaderKitCad}
              onChange={(v) => updateSpec({ spreaderKitCad: v ?? 0 })}
              unit="$ CAD"
              min={0}
              step={100}
              hint="Granular spreader hopper kit if sold separately."
            />
            <NumberInput
              id="aircraft-battery-cycles"
              label="Battery Rated Cycles"
              value={effectiveAircraft.batteryRatedCycles}
              onChange={(v) => updateSpec({ batteryRatedCycles: v ?? 0 })}
              unit="cycles"
              min={0}
              step={50}
              hint="Manufacturer rated charge cycles before battery degradation."
            />
            <NumberInput
              id="aircraft-max-payload"
              label="Max Payload"
              value={effectiveAircraft.maxPayloadKg}
              onChange={(v) => updateSpec({ maxPayloadKg: v ?? 0 })}
              unit="kg"
              min={0}
              step={1}
              hint="Maximum takeoff payload for spray or spread."
            />
            <NumberInput
              id="aircraft-spray-tank"
              label="Spray Tank"
              value={effectiveAircraft.sprayTankL}
              onChange={(v) => updateSpec({ sprayTankL: v ?? 0 })}
              unit="L"
              min={0}
              step={1}
              hint="Liquid tank volume."
            />
            <NumberInput
              id="aircraft-spreader-hopper"
              label="Spreader Hopper"
              value={effectiveAircraft.spreaderHopperL}
              onChange={(v) => updateSpec({ spreaderHopperL: v ?? 0 })}
              unit="L"
              min={0}
              step={1}
              hint="Granular hopper volume."
            />
            <NumberInput
              id="aircraft-spray-swath"
              label="Spray Swath Width"
              value={effectiveAircraft.spraySwathM}
              onChange={(v) => updateSpec({ spraySwathM: v ?? 0 })}
              unit="m"
              min={0}
              step={0.5}
              hint="Effective spray boom swath."
            />
            <NumberInput
              id="aircraft-spread-swath"
              label="Spread Swath Width"
              value={effectiveAircraft.spreadSwathM}
              onChange={(v) => updateSpec({ spreadSwathM: v ?? 0 })}
              unit="m"
              min={0}
              step={0.5}
              hint="Effective granular spread swath."
            />
            <NumberInput
              id="aircraft-spray-speed"
              label="Spray Speed"
              value={effectiveAircraft.spraySpeedMS}
              onChange={(v) => updateSpec({ spraySpeedMS: v ?? 0 })}
              unit="m/s"
              min={0}
              step={0.5}
              hint="Working flight speed while spraying."
            />
            <NumberInput
              id="aircraft-spread-speed"
              label="Spread Speed"
              value={effectiveAircraft.spreadSpeedMS}
              onChange={(v) => updateSpec({ spreadSpeedMS: v ?? 0 })}
              unit="m/s"
              min={0}
              step={0.5}
              hint="Working flight speed while spreading."
            />
            <NumberInput
              id="aircraft-mtow"
              label="MTOW"
              value={effectiveAircraft.mtoWeightKg}
              onChange={(v) => updateSpec({ mtoWeightKg: v ?? 0 })}
              unit="kg"
              min={0}
              step={1}
              hint="Maximum takeoff weight; over 25 kg triggers Canadian advanced/SFOC rules."
            />
          </div>
        </div>
      </CollapsibleCard>

      <CollapsibleCard
        title="2. Power & Tender Infrastructure"
        subtitle="Batteries, charger, generator, mixing/tender system, and truck/trailer allocation."
        icon={<BatteryCharging className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          <NumberInput
            id="ownership-battery-count"
            label="Battery Count"
            value={ownership.batteryCount}
            onChange={(v) => onChange({ batteryCount: v ?? 0 })}
            unit="batteries"
            min={0}
            step={1}
            hint="Total flight batteries purchased. More batteries reduce swap delays."
          />
          <div className="flex flex-col gap-1">
            <NumberInput
              id="ownership-battery-price"
              label="Battery Unit Price"
              value={ownership.batteryPriceOverrideCad ?? effectiveAircraft.batteryPriceCad}
              onChange={(v) => onChange({ batteryPriceOverrideCad: v })}
              unit="$ CAD"
              min={0}
              step={50}
              hint="Price per battery. Leave blank to use the aircraft preset price."
            />
            {ownership.batteryPriceOverrideCad !== null &&
              ownership.batteryPriceOverrideCad !== undefined && (
                <button
                  type="button"
                  onClick={() => onChange({ batteryPriceOverrideCad: null })}
                  className="self-start text-[11px] font-medium text-emerald-700 underline hover:text-emerald-900"
                >
                  Use aircraft preset price
                </button>
              )}
          </div>
          <NumberInput
            id="ownership-charger-price"
            label="Charger Price"
            value={ownership.chargerPriceCad}
            onChange={(v) => onChange({ chargerPriceCad: v ?? 0 })}
            unit="$ CAD"
            min={0}
            step={50}
            hint="Fast charger / charging hub for the flight batteries."
          />
          <NumberInput
            id="ownership-generator-price"
            label="Generator Price"
            value={ownership.generatorPriceCad}
            onChange={(v) => onChange({ generatorPriceCad: v ?? 0 })}
            unit="$ CAD"
            min={0}
            step={50}
            hint="Generator sized to keep up with battery charging turnaround in the field."
          />
          <NumberInput
            id="ownership-mixing-system"
            label="Mixing / Tender System"
            value={ownership.mixingSystemCad}
            onChange={(v) => onChange({ mixingSystemCad: v ?? 0 })}
            unit="$ CAD"
            min={0}
            step={500}
            hint="Course default is $10,000 CAD for a field mixing/tender system (pumps, tanks, nurse setup)."
          />
          <div className="flex flex-col gap-1 sm:col-span-1">
            <span className="text-xs font-medium text-slate-700">Truck &amp; Trailer</span>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                className={CHECKBOX_CLASS}
                checked={allocateTruckTrailer}
                onChange={(e) =>
                  onChange({ truckTrailerOverrideCad: e.target.checked ? 8000 : 0 })
                }
              />
              Allocate truck/trailer cost to this enterprise
            </label>
            {allocateTruckTrailer ? (
              <NumberInput
                id="ownership-truck-trailer"
                label="Truck & Trailer Allocated Cost"
                value={ownership.truckTrailerOverrideCad}
                onChange={(v) => onChange({ truckTrailerOverrideCad: v ?? 0 })}
                unit="$ CAD"
                min={0}
                step={500}
                hint="Only the share of truck/trailer value you want charged to the RPAS enterprise."
              />
            ) : (
              <span className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                $0 — Assumed already owned
              </span>
            )}
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Mixing system defaults to $10,000 CAD (editable). Truck/trailer defaults to $0 because
          most farms already own a pickup and trailer.
        </p>
      </CollapsibleCard>

      <CollapsibleCard
        title="3. Annual Utilization & Fixed Costs"
        subtitle="Annual acres drive fixed cost per acre. Amortize the system over its useful life."
        icon={<Wrench className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="ownership-farm-acres-slider"
                className="text-xs font-medium text-slate-700"
              >
                Total Annual Farm Acres
              </label>
              <p className="text-[11px] text-slate-500">
                Acres treated per year by this RPAS. More acres spread the same fixed costs over
                more work, lowering fixed $/ac.
              </p>
              <input
                id="ownership-farm-acres-slider"
                type="range"
                min={100}
                max={10000}
                step={50}
                value={sliderAcres}
                onChange={(e) => setFarmAcres(Number(e.target.value))}
                className="mt-2 w-full accent-emerald-600"
              />
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>100 ac</span>
                <span>10,000 ac</span>
              </div>
            </div>
            <NumberInput
              id="ownership-farm-acres"
              label="Annual Acres (numeric)"
              value={ownership.totalAnnualFarmAcres}
              onChange={setFarmAcres}
              unit="ac/yr"
              min={100}
              max={10000}
              step={50}
              className="w-full sm:w-44"
              hint="Type an exact value (100–10,000 ac)."
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          <NumberInput
            id="ownership-useful-life"
            label="Useful Life"
            value={ownership.usefulLifeYears}
            onChange={(v) => onChange({ usefulLifeYears: v ?? 1 })}
            unit="years"
            min={1}
            max={20}
            step={1}
            hint="Years of service before replacement. Straight-line depreciation = (CapEx − salvage) ÷ life."
          />
          <NumberInput
            id="ownership-salvage-pct"
            label="Salvage Value"
            value={Math.round(ownership.salvageValuePct * 1000) / 10}
            onChange={(v) => onChange({ salvageValuePct: Math.min(1, Math.max(0, (v ?? 0) / 100)) })}
            unit="%"
            min={0}
            max={100}
            step={1}
            hint="Expected resale value as a percentage of total CapEx at end of life."
          />
          <NumberInput
            id="ownership-interest-rate"
            label="Interest / Opportunity Cost Rate"
            value={Math.round(ownership.interestRate * 1000) / 10}
            onChange={(v) => onChange({ interestRate: Math.max(0, (v ?? 0) / 100) })}
            unit="%"
            min={0}
            max={30}
            step={0.5}
            hint="Annual cost of capital (loan interest or foregone investment return) on average capital tied up."
          />
          <NumberInput
            id="ownership-insurance"
            label="Insurance"
            value={ownership.annualInsuranceCad}
            onChange={(v) => onChange({ annualInsuranceCad: v ?? 0 })}
            unit="$/yr"
            min={0}
            step={50}
            hint="Annual hull, liability, and spray-drift insurance premiums."
          />
          <NumberInput
            id="ownership-fixed-repairs"
            label="Fixed Repairs"
            value={ownership.annualRepairsFixedCad}
            onChange={(v) => onChange({ annualRepairsFixedCad: v ?? 0 })}
            unit="$/yr"
            min={0}
            step={50}
            hint="Annual fixed maintenance/repair reserve (excluding per-hour variable maintenance)."
          />
          <NumberInput
            id="ownership-licensing"
            label="Transport Canada / SFOC Licensing & Compliance"
            value={ownership.annualLicensingSfocCad}
            onChange={(v) => onChange({ annualLicensingSfocCad: v ?? 0 })}
            unit="$/yr"
            min={0}
            step={50}
            hint="Pilot certification, SFOC/advanced operations authorization, registration, and compliance admin."
          />
          <NumberInput
            id="ownership-storage"
            label="Storage"
            value={ownership.annualStorageCad}
            onChange={(v) => onChange({ annualStorageCad: v ?? 0 })}
            unit="$/yr"
            min={0}
            step={50}
            hint="Annual shed space, security, and battery storage costs."
          />
        </div>
      </CollapsibleCard>

      <CollapsibleCard
        title="4. Variable Operating Costs"
        subtitle="Hourly costs converted to $/ac using the effective work rate (ac/hr)."
        icon={<Wrench className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          <NumberInput
            id="ownership-operator-wage"
            label="Operator Wage"
            value={ownership.operatorWagePerHr}
            onChange={(v) => onChange({ operatorWagePerHr: v ?? 0 })}
            unit="$/hr"
            min={0}
            step={0.5}
            hint="Your labour or hired pilot wage, including loading and supervision time."
          />
          <NumberInput
            id="ownership-gen-fuel"
            label="Generator Fuel Use"
            value={ownership.genFuelLPerHr}
            onChange={(v) => onChange({ genFuelLPerHr: v ?? 0 })}
            unit="L/hr"
            min={0}
            step={0.1}
            hint="Diesel/gasoline consumed per operating hour while charging batteries."
          />
          <NumberInput
            id="ownership-fuel-price"
            label="Fuel Price"
            value={ownership.fuelPricePerL}
            onChange={(v) => onChange({ fuelPricePerL: v ?? 0 })}
            unit="$/L"
            min={0}
            step={0.01}
            hint="Delivered farm fuel price per litre."
          />
          <NumberInput
            id="ownership-variable-maint"
            label="Variable Maintenance"
            value={ownership.variableMaintPerHr}
            onChange={(v) => onChange({ variableMaintPerHr: v ?? 0 })}
            unit="$/hr"
            min={0}
            step={0.5}
            hint="Wear items, props, nozzles, pumps, and unexpected repairs per flight hour."
          />
          <NumberInput
            id="ownership-flight-cycles"
            label="Flight Cycles / hr"
            value={ownership.flightCyclesPerHr}
            onChange={(v) => onChange({ flightCyclesPerHr: v ?? 0 })}
            unit="cycles/hr"
            min={0}
            step={0.5}
            hint="Battery charge/discharge cycles used per operating hour — feeds the battery cycle reserve."
          />
          <NumberInput
            id="ownership-turnaround"
            label="Turnaround / Refill + Swap Time"
            value={ownership.turnaroundMin}
            onChange={(v) => onChange({ turnaroundMin: v ?? 0 })}
            unit="min/load"
            min={0}
            step={0.5}
            hint="Minutes between loads to refill the tank/hopper and swap batteries."
          />
        </div>
        <p className="text-[11px] text-slate-500">
          Variable operating cost per acre = (operator wage + generator fuel + battery cycle
          reserve + variable maintenance) ÷ effective work rate (ac/hr).
        </p>
      </CollapsibleCard>
    </div>
  );
}
