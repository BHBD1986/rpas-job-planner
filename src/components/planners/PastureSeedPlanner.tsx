import { useMemo } from 'react';
import { ExternalLink, Info, Leaf, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, CalloutBanner, Card, NumberInput } from '../ui';
import { ScenarioHeader } from './shared/ScenarioHeader';
import { FlightLogisticsCard } from './shared/FlightLogisticsCard';
import { EconomicsSummaryPanel, type CommodityUnitOption } from './shared/EconomicsSummaryPanel';
import { ComparisonTable } from './shared/ComparisonTable';
import { computePastureSeedScenario } from '../../engine/plannerMath';
import {
  ACRES_TO_HA,
  LB_TO_KG,
  formatArea,
  formatCurrency,
  formatRate,
  kgHaToLbAc,
  lbAcToKgHa,
} from '../../engine/units';
import { getEffectiveCatalog, getSeedById } from '../../data/catalogHelpers';
import { SAMPLE_DATASETS, sampleToFieldRecord } from '../../data/sampleDatasets';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId } from '../../store/defaults';
import { calcAverageFerryDistanceM } from '../../gis/geometryOps';
import type { PastureSeedSpec } from '../../types/catalog';
import type {
  AlternativeParams,
  CommodityUnit,
  ForageUnit,
  MultiYearEconParams,
  PastureSeedScenario,
  PastureSeedSpeciesRate,
  PastureSeedZoneConfig,
} from '../../types/planners';
import type { FieldRecord, ManagementZone } from '../../types/workspace';

const LLOYDMINSTER_SAMPLE_ID = 'sample-lloydminster-sk-pasture';

const PASTURE_VALUATION_OPTIONS: ReadonlyArray<CommodityUnitOption> = [
  { value: 'ton', label: 'Hay ($/ton)' },
  { value: 'AUM', label: 'Grazing ($/AUM)' },
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function forageUnitLabel(unit: ForageUnit): string {
  return unit === 'AUM' ? 'AUM/ac' : 'ton/ac';
}

function suggestedRateForSeed(spec: PastureSeedSpec | undefined): number {
  if (!spec) return 0;
  const min = spec.suggestedRateMinLbAc;
  const max = spec.suggestedRateMaxLbAc;
  if (Number.isFinite(min) && Number.isFinite(max) && max >= min) {
    return Math.round(((min + max) / 2) * 10) / 10;
  }
  return Number.isFinite(min) ? min : 0;
}

function createDefaultSeedZoneConfig(
  zone: ManagementZone,
  unit: ForageUnit
): PastureSeedZoneConfig {
  return {
    zoneId: zone.id,
    speciesMix: [],
    expectedForageGainPerYr: 1,
    forageUnit: unit,
  };
}

function createDefaultAlternative(catalog: ReturnType<typeof getEffectiveCatalog>): AlternativeParams {
  return {
    selected: 'helicopter',
    applyWholeField: true,
    customRatePerAc: catalog.benchmarkRates.helicopterPerAc,
    mobilizationFeeCad: catalog.benchmarkRates.helicopterMobFeeCad,
    tramplingLossPct: 0,
    cropValuePerAc: 0,
  };
}

function createDefaultSeedScenario(
  field: FieldRecord,
  catalog: ReturnType<typeof getEffectiveCatalog>,
  sequence: number
): PastureSeedScenario {
  const now = new Date().toISOString();
  const defaultUnit: ForageUnit = 'ton';
  return {
    id: createId('scenario'),
    fieldId: field.id,
    name: `Pasture Overseeding ${sequence}`,
    plannerType: 'pasture_seed',
    econ: {
      horizonYears: 5,
      discountRate: catalog.benchmarkRates.defaultDiscountRate,
      commodityName: 'Hay',
      commodityPricePerUnit: catalog.benchmarkRates.commodityPrices.hayPerTon,
      commodityUnit: defaultUnit,
    },
    alternative: createDefaultAlternative(catalog),
    notes: '',
    updatedAt: now,
    zonesConfig: field.zones.map((zone) => createDefaultSeedZoneConfig(zone, defaultUnit)),
  };
}

function resolveSeedScenario(
  scenario: PastureSeedScenario,
  field: FieldRecord
): PastureSeedScenario {
  const existingByZone = new Map(scenario.zonesConfig.map((config) => [config.zoneId, config]));
  const defaultUnit: ForageUnit = scenario.econ.commodityUnit === 'AUM' ? 'AUM' : 'ton';
  return {
    ...scenario,
    zonesConfig: field.zones.map(
      (zone) => existingByZone.get(zone.id) ?? createDefaultSeedZoneConfig(zone, defaultUnit)
    ),
  };
}

/**
 * Planner 1 — Tame Pasture Overseeding (Spreader).
 * Multi-zone species mix builder using UFA-style Prairie species, SpeedyDrone broadcast
 * establishment guidance, hay $/ton or grazing $/AUM valuation, multi-year ROI, and
 * Owned RPAS vs Custom RPAS vs Helicopter vs Do Nothing comparison.
 */
export function PastureSeedPlanner() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const addField = useWorkspaceStore((s) => s.addField);
  const addScenario = useWorkspaceStore((s) => s.addScenario);
  const updateScenario = useWorkspaceStore((s) => s.updateScenario);
  const deleteScenario = useWorkspaceStore((s) => s.deleteScenario);
  const setActiveScenario = useWorkspaceStore((s) => s.setActiveScenario);
  const setActiveField = useWorkspaceStore((s) => s.setActiveField);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);

  const units = workspace.units;
  const catalog = useMemo(
    () => getEffectiveCatalog(workspace.catalogOverrides ?? {}),
    [workspace.catalogOverrides]
  );

  const activeField = useMemo(
    () => workspace.fields.find((field) => field.id === workspace.activeFieldId) ?? null,
    [workspace.fields, workspace.activeFieldId]
  );

  const plannerScenarios = useMemo(
    () =>
      activeField
        ? activeField.scenarios.filter(
            (scenario): scenario is PastureSeedScenario =>
              scenario.plannerType === 'pasture_seed'
          )
        : [],
    [activeField]
  );

  const activeScenario = useMemo(() => {
    if (!activeField) return null;
    return (
      plannerScenarios.find((scenario) => scenario.id === workspace.activeScenarioId) ??
      plannerScenarios[0] ??
      null
    );
  }, [activeField, plannerScenarios, workspace.activeScenarioId]);

  const resolvedScenario = useMemo(() => {
    if (!activeField || !activeScenario) return null;
    return resolveSeedScenario(activeScenario, activeField);
  }, [activeField, activeScenario]);

  const avgFerryDistM = useMemo(() => {
    if (!activeField || !activeField.stagingPoint) return 200;
    const targetGeoms =
      activeField.zones.length > 0
        ? activeField.zones.map((zone) => zone.geometry)
        : activeField.boundary
          ? [activeField.boundary]
          : [];
    if (targetGeoms.length === 0) return 200;
    return calcAverageFerryDistanceM(activeField.stagingPoint, targetGeoms);
  }, [activeField]);

  const result = useMemo(() => {
    if (!activeField || !resolvedScenario || activeField.zones.length === 0) return null;
    return computePastureSeedScenario(
      resolvedScenario,
      activeField,
      workspace.equipment,
      catalog,
      avgFerryDistM
    );
  }, [activeField, resolvedScenario, workspace.equipment, catalog, avgFerryDistM]);

  const updateScenarioDoc = (
    updater: (scenario: PastureSeedScenario) => PastureSeedScenario
  ) => {
    if (!activeField || !activeScenario) return;
    const fieldId = activeField.id;
    const scenarioId = activeScenario.id;
    updateScenario(fieldId, scenarioId, (scenario) => {
      if (scenario.plannerType !== 'pasture_seed') return scenario;
      return updater(resolveSeedScenario(scenario, activeField));
    });
  };

  const patchZoneConfig = (
    zoneId: string,
    updater: (config: PastureSeedZoneConfig) => PastureSeedZoneConfig
  ) => {
    updateScenarioDoc((scenario) => ({
      ...scenario,
      zonesConfig: scenario.zonesConfig.map((config) =>
        config.zoneId === zoneId ? updater(config) : config
      ),
    }));
  };

  const updateSpeciesMix = (
    zoneId: string,
    updater: (mix: PastureSeedSpeciesRate[]) => PastureSeedSpeciesRate[]
  ) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      speciesMix: updater(config.speciesMix),
    }));
  };

  const applyBlendTemplate = (zoneId: string, blendId: string) => {
    const blend = catalog.pastureBlends.find((item) => item.id === blendId);
    if (!blend) return;
    updateSpeciesMix(zoneId, () =>
      blend.species.map((entry) => ({
        speciesId: entry.speciesId,
        lbPerAc: entry.lbPerAc,
        priceOverrideCad: null,
      }))
    );
  };

  const addSpecies = (zoneId: string) => {
    updateSpeciesMix(zoneId, (mix) => {
      const used = new Set(mix.map((entry) => entry.speciesId));
      const nextSpec =
        catalog.pastureSeeds.find((spec) => !used.has(spec.id)) ?? catalog.pastureSeeds[0];
      if (!nextSpec) return mix;
      return [
        ...mix,
        {
          speciesId: nextSpec.id,
          lbPerAc: suggestedRateForSeed(nextSpec),
          priceOverrideCad: null,
        },
      ];
    });
  };

  const changeSpecies = (zoneId: string, index: number, speciesId: string) => {
    const spec = getSeedById(catalog, speciesId);
    updateSpeciesMix(zoneId, (mix) =>
      mix.map((entry, entryIndex) =>
        entryIndex === index
          ? {
              ...entry,
              speciesId,
              lbPerAc: suggestedRateForSeed(spec),
              priceOverrideCad: null,
            }
          : entry
      )
    );
  };

  const updateSpeciesRate = (
    zoneId: string,
    index: number,
    displayValue: number | null
  ) => {
    const raw = displayValue === null || !Number.isFinite(displayValue) ? 0 : displayValue;
    const lbPerAc = Math.max(0, units === 'metric' ? kgHaToLbAc(raw) : raw);
    updateSpeciesMix(zoneId, (mix) =>
      mix.map((entry, entryIndex) =>
        entryIndex === index ? { ...entry, lbPerAc } : entry
      )
    );
  };

  const updateSpeciesPrice = (
    zoneId: string,
    index: number,
    displayValue: number | null
  ) => {
    updateSpeciesMix(zoneId, (mix) =>
      mix.map((entry, entryIndex) => {
        if (entryIndex !== index) return entry;
        if (displayValue === null || !Number.isFinite(displayValue) || displayValue < 0) {
          return { ...entry, priceOverrideCad: null };
        }
        const pricePerLb = units === 'metric' ? displayValue * LB_TO_KG : displayValue;
        return { ...entry, priceOverrideCad: pricePerLb };
      })
    );
  };

  const removeSpecies = (zoneId: string, index: number) => {
    updateSpeciesMix(zoneId, (mix) => mix.filter((_, entryIndex) => entryIndex !== index));
  };

  const updateForageGain = (zoneId: string, value: number | null) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      expectedForageGainPerYr: Math.max(0, value ?? 0),
    }));
  };

  const patchEcon = (patch: Partial<MultiYearEconParams>) => {
    updateScenarioDoc((scenario) => ({
      ...scenario,
      econ: { ...scenario.econ, ...patch },
    }));
  };

  const applyForageValuation = (unit: ForageUnit) => {
    updateScenarioDoc((scenario) => ({
      ...scenario,
      econ: {
        ...scenario.econ,
        commodityUnit: unit,
        commodityName: unit === 'ton' ? 'Hay' : 'Grazing (AUM)',
        commodityPricePerUnit:
          unit === 'ton'
            ? catalog.benchmarkRates.commodityPrices.hayPerTon
            : catalog.benchmarkRates.commodityPrices.grazingPerAum,
      },
      zonesConfig: scenario.zonesConfig.map((config) => ({
        ...config,
        forageUnit: unit,
      })),
    }));
  };

  const handleCreateScenario = () => {
    if (!activeField) return;
    const sequence = plannerScenarios.length + 1;
    addScenario(activeField.id, createDefaultSeedScenario(activeField, catalog, sequence));
  };

  const handleDuplicateScenario = (scenarioId: string) => {
    if (!activeField) return;
    const source = plannerScenarios.find((scenario) => scenario.id === scenarioId);
    if (!source) return;
    const copy: PastureSeedScenario = {
      ...source,
      id: createId('scenario'),
      name: `${source.name} (Copy)`,
      updatedAt: new Date().toISOString(),
      econ: { ...source.econ },
      alternative: { ...source.alternative },
      zonesConfig: source.zonesConfig.map((config) => ({
        ...config,
        speciesMix: config.speciesMix.map((entry) => ({ ...entry })),
      })),
    };
    addScenario(activeField.id, copy);
  };

  const handleDeleteScenario = (scenarioId: string) => {
    if (!activeField) return;
    deleteScenario(activeField.id, scenarioId);
  };

  const handleLoadLloydminsterSample = () => {
    const sample = SAMPLE_DATASETS.find((item) => item.id === LLOYDMINSTER_SAMPLE_ID);
    if (!sample) return;
    const existing = workspace.fields.find((field) => field.id === sample.id);
    if (existing) {
      setActiveField(existing.id);
      const existingScenario = existing.scenarios.find(
        (scenario) => scenario.plannerType === 'pasture_seed'
      );
      if (!existingScenario && existing.zones.length > 0) {
        addScenario(
          existing.id,
          createDefaultSeedScenario(existing, catalog, 1)
        );
      }
      return;
    }
    const record = sampleToFieldRecord(sample);
    record.scenarios = [createDefaultSeedScenario(record, catalog, 1)];
    addField(record);
  };

  if (!activeField || activeField.zones.length === 0) {
    return (
      <div className="space-y-4">
        <Card
          title="Tame Pasture Overseeding Planner (Planner 1)"
          subtitle="Multi-zone species mix builder with Spreader flight physics, hay $/ton or grazing $/AUM valuation, and multi-year ROI."
          actions={<Badge tone="emerald">Planner 1</Badge>}
        >
          <CalloutBanner tone="info" className="mb-3">
            Draw zones in Field Map &amp; Data first — management zones define the seeded area,
            species rates, seed cost and Spreader flight loads. You can also load the built-in
            Lloydminster SK rolling tame pasture sample below.
          </CalloutBanner>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={handleLoadLloydminsterSample}>
              <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
              Load Lloydminster SK Sample Pasture
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setActiveTab('map')}>
              Open Field Map &amp; Data
            </Button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            The Lloydminster sample is a 140-acre rolling tame pasture with thin hilltops for
            frost-seeding clover, willow encroachment, and an invasive weed patch.
          </p>
        </Card>
      </div>
    );
  }

  if (!resolvedScenario || !result) {
    return (
      <div className="space-y-4">
        <Card
          title="Tame Pasture Overseeding Planner (Planner 1)"
          subtitle={activeField.name}
          actions={<Badge tone="emerald">Planner 1</Badge>}
        >
          <CalloutBanner tone="info" className="mb-3">
            No pasture overseeding scenario exists for <strong>{activeField.name}</strong> yet.
            Create a scenario to start building zone species mixes.
          </CalloutBanner>
          <Button variant="primary" size="sm" onClick={handleCreateScenario}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Create Pasture Overseeding Scenario
          </Button>
        </Card>
      </div>
    );
  }

  const valuationUnit: ForageUnit =
    resolvedScenario.econ.commodityUnit === 'AUM' ? 'AUM' : 'ton';
  const commodityUnitOptions =
    PASTURE_VALUATION_OPTIONS.map((option) => ({
      value: option.value,
      label: option.label,
    })) satisfies CommodityUnitOption[];
  const priceUnitLabel = valuationUnit === 'AUM' ? 'AUM' : 'ton';

  return (
    <div className="space-y-4">
      <ScenarioHeader
        title="Tame Pasture Overseeding Planner (Planner 1)"
        subtitle="Multi-zone species mix builder · Spreader · hay $/ton or grazing $/AUM"
        badge={<Badge tone="emerald">Planner 1</Badge>}
        fieldName={activeField.name}
        scenarios={plannerScenarios}
        activeScenarioId={resolvedScenario.id}
        createLabel="New Overseeding Scenario"
        onSelect={(id) => setActiveScenario(id)}
        onCreate={handleCreateScenario}
        onDuplicate={handleDuplicateScenario}
        onDelete={handleDeleteScenario}
      />

      <CalloutBanner tone="info" title="Terrain & Comparison Assumption">
        Rough pasture terrain assumed inaccessible to ground rigs — compared against Doing Nothing
        and Helicopter application.
      </CalloutBanner>

      {!result.isComplete && (
        <CalloutBanner tone="warning" title="Scenario incomplete — finish the inputs below">
          <ul className="list-disc space-y-0.5 pl-4">
            {result.missingReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </CalloutBanner>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-700">Forage Valuation</span>
          <div
            role="group"
            aria-label="Forage valuation"
            className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-medium"
          >
            <button
              type="button"
              aria-pressed={valuationUnit === 'ton'}
              onClick={() => applyForageValuation('ton')}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                valuationUnit === 'ton'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hay ($/ton)
            </button>
            <button
              type="button"
              aria-pressed={valuationUnit === 'AUM'}
              onClick={() => applyForageValuation('AUM')}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                valuationUnit === 'AUM'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Grazing ($/AUM)
            </button>
          </div>
        </div>
        <span className="text-[11px] text-slate-500">
          Workspace units: <strong>{units === 'metric' ? 'Metric (ha/kg/L)' : 'Imperial (ac/lb/GPA)'}</strong>{' '}
          · Current price: {formatCurrency(resolvedScenario.econ.commodityPricePerUnit, 2)}/{priceUnitLabel}
        </span>
      </div>

      <div className="space-y-4">
        {resolvedScenario.zonesConfig.map((zoneConfig) => {
          const zone = activeField.zones.find((item) => item.id === zoneConfig.zoneId);
          if (!zone) return null;
          const zoneResult = result.zones.find((item) => item.zoneId === zone.id);
          const seedRateUnit = units === 'metric' ? 'kg/ha' : 'lb/ac';
          const priceUnit = units === 'metric' ? '$/kg' : '$/lb';
          const costAreaUnit = units === 'metric' ? '/ha' : '/ac';
          const zoneRate = zoneResult?.appliedProductRatePerAc ?? null;
          const zoneCostPerAc = zoneResult?.productCostPerAc ?? 0;
          const zoneTotalCost = zoneResult?.totalProductCostCad ?? 0;
          const zoneCostDisplay =
            units === 'metric' ? zoneCostPerAc / ACRES_TO_HA : zoneCostPerAc;

          return (
            <Card key={zone.id} bodyClassName="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <span
                    className="mt-1 h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: zone.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-800">{zone.name}</h4>
                    <p className="text-[11px] text-slate-500">
                      {formatArea(zone.netAreaAcres, units)} net zone area
                      {zone.soilNotes ? ` · ${zone.soilNotes}` : ''}
                    </p>
                  </div>
                </div>
                <Badge tone={zoneResult?.isIncomplete ? 'amber' : 'emerald'}>
                  {zoneResult?.isIncomplete ? 'Incomplete' : 'Complete'}
                </Badge>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
                <label className="flex flex-col gap-1 md:col-span-7">
                  <span className="text-xs font-medium text-slate-700">
                    Quick Apply Blend Template
                  </span>
                  <select
                    aria-label={`Blend template for ${zone.name}`}
                    value=""
                    onChange={(event) => {
                      if (event.target.value) {
                        applyBlendTemplate(zone.id, event.target.value);
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                  >
                    <option value="">Choose a UFA-style Prairie blend…</option>
                    {catalog.pastureBlends.map((blend) => (
                      <option key={blend.id} value={blend.id} title={blend.description}>
                        {blend.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="md:col-span-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => addSpecies(zone.id)}
                    className="w-full md:w-auto"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Species
                  </Button>
                </div>
                <div className="md:col-span-2">
                  <NumberInput
                    id={`seed-gain-${zone.id}`}
                    label="Expected Forage Gain"
                    value={
                      Number.isFinite(zoneConfig.expectedForageGainPerYr)
                        ? zoneConfig.expectedForageGainPerYr
                        : 0
                    }
                    onChange={(value) => updateForageGain(zone.id, value)}
                    unit={forageUnitLabel(zoneConfig.forageUnit)}
                    min={0}
                    step="any"
                    allowEmpty={false}
                  />
                </div>
              </div>

              {zoneConfig.speciesMix.length === 0 ? (
                <CalloutBanner tone="info" className="mt-3">
                  No species in this zone yet. Apply a blend template above or click{' '}
                  <strong>Add Species</strong> to build a custom mix. Establishment guidance comes
                  from SpeedyDrone broadcast overseeding data.
                </CalloutBanner>
              ) : (
                <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[760px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <th className="px-2 py-2 text-left font-semibold">Species</th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Rate ({seedRateUnit})
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Price ({priceUnit})
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Line Cost ({costAreaUnit})
                        </th>
                        <th className="px-2 py-2 text-center font-semibold">Establishment</th>
                        <th className="px-2 py-2 text-right font-semibold" aria-label="Remove" />
                      </tr>
                    </thead>
                    <tbody>
                      {zoneConfig.speciesMix.map((entry, index) => {
                        const spec = getSeedById(catalog, entry.speciesId);
                        const effectivePricePerLb =
                          entry.priceOverrideCad ?? spec?.defaultPricePerLbCad ?? 0;
                        const displayRate =
                          units === 'metric'
                            ? round2(lbAcToKgHa(entry.lbPerAc))
                            : round2(entry.lbPerAc);
                        const displayPrice =
                          units === 'metric'
                            ? round2(effectivePricePerLb / LB_TO_KG)
                            : round2(effectivePricePerLb);
                        const lineCostPerAc = entry.lbPerAc * effectivePricePerLb;
                        const lineCostDisplay =
                          units === 'metric' ? lineCostPerAc / ACRES_TO_HA : lineCostPerAc;
                        const isOverride =
                          entry.priceOverrideCad !== null &&
                          entry.priceOverrideCad !== undefined;

                        return (
                          <tr
                            key={`${entry.speciesId}-${index}`}
                            className="border-b border-slate-100 last:border-b-0"
                          >
                            <td className="px-2 py-1.5">
                              <select
                                aria-label={`Species row ${index + 1} in ${zone.name}`}
                                value={entry.speciesId}
                                onChange={(event) =>
                                  changeSpecies(zone.id, index, event.target.value)
                                }
                                className="w-full min-w-[170px] rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                              >
                                {!spec && (
                                  <option value={entry.speciesId}>Select species…</option>
                                )}
                                {catalog.pastureSeeds.map((seed) => (
                                  <option key={seed.id} value={seed.id}>
                                    {seed.name} ({seed.category})
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-2 py-1.5">
                              <NumberInput
                                value={displayRate}
                                onChange={(value) => updateSpeciesRate(zone.id, index, value)}
                                unit={seedRateUnit}
                                min={0}
                                step={0.5}
                                allowEmpty={false}
                                className="w-28"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <div title="Edit to override the catalog price; clear to reset to the UFA-style default.">
                                <NumberInput
                                  value={displayPrice}
                                  onChange={(value) =>
                                    updateSpeciesPrice(zone.id, index, value)
                                  }
                                  unit={priceUnit}
                                  min={0}
                                  step={0.05}
                                  allowEmpty
                                  className="w-32"
                                />
                              </div>
                              {isOverride && (
                                <div className="mt-0.5 text-[10px] text-amber-700">
                                  Override
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-1.5 text-right font-medium text-slate-800">
                              {formatCurrency(lineCostDisplay, 2)}
                              <span className="text-slate-400">{costAreaUnit}</span>
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <span
                                title={
                                  spec?.broadcastEstablishmentNote ??
                                  'No establishment note available.'
                                }
                                aria-label={
                                  spec
                                    ? `Establishment note for ${spec.name}: ${spec.broadcastEstablishmentNote}`
                                    : 'Establishment note unavailable'
                                }
                                className="inline-flex cursor-help items-center justify-center rounded-full border border-slate-200 bg-slate-50 p-1 text-slate-500 hover:bg-slate-100"
                              >
                                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => removeSpecies(zone.id, index)}
                                aria-label={`Remove ${spec?.name ?? 'species'} from ${zone.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Zone Seed Totals (from computePastureSeedScenario)
                  </p>
                  <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">Total seed rate</div>
                      <div className="font-semibold text-slate-800">
                        {zoneRate !== null && zoneRate > 0
                          ? formatRate(zoneRate, units, 'dry', 2)
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Zone seed cost</div>
                      <div className="font-semibold text-slate-800">
                        {formatCurrency(zoneCostDisplay, 2)}
                        <span className="text-slate-400">{costAreaUnit}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Zone total</div>
                      <div className="font-semibold text-slate-800">
                        {formatCurrency(zoneTotalCost, 2)}
                      </div>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Valued at {formatCurrency(resolvedScenario.econ.commodityPricePerUnit, 2)}/
                    {priceUnitLabel} · gain {zoneConfig.expectedForageGainPerYr}{' '}
                    {forageUnitLabel(zoneConfig.forageUnit)}.
                  </p>
                </div>
                {zoneResult?.isIncomplete && zoneResult.missingReason && (
                  <CalloutBanner tone="warning" className="md:col-span-1">
                    {zoneResult.missingReason}
                  </CalloutBanner>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <FlightLogisticsCard
        flight={result.flight}
        units={units}
        title="Spreader Flight Logistics"
        materialLabel="Total Seed"
      />

      <EconomicsSummaryPanel
        econ={resolvedScenario.econ}
        result={result.economicsOwned}
        onChange={patchEcon}
        commodityUnitOptions={commodityUnitOptions}
        onCommodityUnitChange={(unit: CommodityUnit) =>
          applyForageValuation(unit === 'AUM' ? 'AUM' : 'ton')
        }
        basisLabel="Owned RPAS"
        title="Pasture Overseeding Economics"
        subtitle="Hay $/ton or grazing $/AUM value of the expected forage yield improvement."
      />

      <ComparisonTable
        rows={result.comparisonRows}
        units={units}
        title="Overseeding Options Compared"
        subtitle="Owned RPAS vs Custom RPAS vs Helicopter vs Do Nothing — Spreader seeding rates."
      />

      <Card
        title="Reference & Establishment Guidance"
        subtitle="UFA Range & Pasture seed reference and SpeedyDrone Canada broadcast overseeding guidance."
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <a
            href={catalog.referenceLinks.ufaPastureSeed}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            UFA — Range &amp; Pasture Seed
          </a>
          <a
            href={catalog.referenceLinks.speedyDroneOverseeding}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            SpeedyDrone Canada — Pasture Overseeding Guide
          </a>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
          SpeedyDrone broadcast establishment guidance: red clover is the easiest and most reliable
          legume to establish from the soil surface (3–7 lb/ac); white clover prefers moist lowland
          sites; birdsfoot trefoil tolerates poorer drainage but is slower; orchardgrass, alfalfa and
          cicer milkvetch are harder to establish by broadcast and benefit from frost-seeding or
          light covering. Hover the establishment icon on any species row for its note.
        </p>
      </Card>
    </div>
  );
}

export default PastureSeedPlanner;
