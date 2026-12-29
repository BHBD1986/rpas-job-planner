import { useMemo } from 'react';
import { ExternalLink, Leaf } from 'lucide-react';
import { Badge, Button, CalloutBanner, Card, NumberInput } from '../ui';
import { ScenarioHeader } from './shared/ScenarioHeader';
import { FlightLogisticsCard } from './shared/FlightLogisticsCard';
import { EconomicsSummaryPanel, type CommodityUnitOption } from './shared/EconomicsSummaryPanel';
import { ComparisonTable } from './shared/ComparisonTable';
import { WaterEfficacyChart } from './WaterEfficacyChart';
import { computePastureHerbicideScenario } from '../../engine/plannerMath';
import { computeEfficacyFactor } from '../../engine/efficacyModel';
import {
  ACRES_TO_HA,
  formatArea,
  formatCurrency,
  gpaToLHa,
  lHaToGpa,
} from '../../engine/units';
import { getEffectiveCatalog, getPastureHerbById } from '../../data/catalogHelpers';
import { SAMPLE_DATASETS, sampleToFieldRecord } from '../../data/sampleDatasets';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId } from '../../store/defaults';
import { calcAverageFerryDistanceM } from '../../gis/geometryOps';
import type { CatalogData, PastureHerbicideSpec } from '../../types/catalog';
import type {
  AlternativeParams,
  CommodityUnit,
  ForageUnit,
  MultiYearEconParams,
  PastureHerbicideScenario,
  PastureHerbicideZoneConfig,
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

function isBlankRate(value: number | null): boolean {
  return value === null || !Number.isFinite(value) || value <= 0;
}

function targetGroupLabel(target: PastureHerbicideSpec['targetType']): string {
  switch (target) {
    case 'woody':
      return 'Woody Brush Control';
    case 'invasive_weed':
      return 'Non-Woody Invasive Weeds';
    case 'broad_spectrum':
    default:
      return 'Custom / Broad-Spectrum';
  }
}

function defaultProductForZone(zone: ManagementZone, catalog: CatalogData): string {
  const haystack = `${zone.name} ${zone.soilNotes ?? ''}`.toLowerCase();
  const hasProduct = (id: string): boolean =>
    catalog.pastureHerbicides.some((item) => item.id === id);
  if (hasProduct('restore_ii') && /(invasive|weed|restore)/.test(haystack)) {
    return 'restore_ii';
  }
  if (hasProduct('reclaim_ii') && /(willow|brush|woody|reclaim|grazon)/.test(haystack)) {
    return 'reclaim_ii';
  }
  return catalog.pastureHerbicides[0]?.id ?? '';
}

function createDefaultHerbZoneConfig(
  zone: ManagementZone,
  catalog: CatalogData,
  unit: ForageUnit
): PastureHerbicideZoneConfig {
  return {
    zoneId: zone.id,
    productId: defaultProductForZone(zone, catalog),
    // Intentionally blank on new scenarios — students must look these up in the Alberta Blue Book.
    productRatePerAc: null,
    waterVolumeGpa: null,
    manualEfficacyOverridePct: null,
    expectedForageGainPerYr: 1,
    forageUnit: unit,
  };
}

function createDefaultAlternative(catalog: CatalogData): AlternativeParams {
  return {
    selected: 'helicopter',
    applyWholeField: true,
    customRatePerAc: catalog.benchmarkRates.helicopterPerAc,
    mobilizationFeeCad: catalog.benchmarkRates.helicopterMobFeeCad,
    tramplingLossPct: 0,
    cropValuePerAc: 0,
  };
}

function createDefaultHerbScenario(
  field: FieldRecord,
  catalog: CatalogData,
  sequence: number
): PastureHerbicideScenario {
  const now = new Date().toISOString();
  const defaultUnit: ForageUnit = 'ton';
  return {
    id: createId('scenario'),
    fieldId: field.id,
    name: `Pasture Herbicide ${sequence}`,
    plannerType: 'pasture_herbicide',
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
    zonesConfig: field.zones.map((zone) =>
      createDefaultHerbZoneConfig(zone, catalog, defaultUnit)
    ),
  };
}

function resolveHerbScenario(
  scenario: PastureHerbicideScenario,
  field: FieldRecord,
  catalog: CatalogData
): PastureHerbicideScenario {
  const existingByZone = new Map(scenario.zonesConfig.map((config) => [config.zoneId, config]));
  const defaultUnit: ForageUnit = scenario.econ.commodityUnit === 'AUM' ? 'AUM' : 'ton';
  return {
    ...scenario,
    zonesConfig: field.zones.map(
      (zone) =>
        existingByZone.get(zone.id) ?? createDefaultHerbZoneConfig(zone, catalog, defaultUnit)
    ),
  };
}

/**
 * Planner 4 — Tame Pasture Herbicide Application (Sprayer).
 * Pre-loaded editable product prices grouped by target type; application rate and aerial
 * water volume start blank (null) for Alberta Blue Book lookup. Water volume drives flight
 * logistics and the interactive efficacy/cost sensitivity curve.
 */
export function PastureHerbicidePlanner() {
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
            (scenario): scenario is PastureHerbicideScenario =>
              scenario.plannerType === 'pasture_herbicide'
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
    return resolveHerbScenario(activeScenario, activeField, catalog);
  }, [activeField, activeScenario, catalog]);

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
    return computePastureHerbicideScenario(
      resolvedScenario,
      activeField,
      workspace.equipment,
      catalog,
      avgFerryDistM
    );
  }, [activeField, resolvedScenario, workspace.equipment, catalog, avgFerryDistM]);

  const productGroups = useMemo(
    () => ({
      woody: catalog.pastureHerbicides.filter((item) => item.targetType === 'woody'),
      invasive: catalog.pastureHerbicides.filter((item) => item.targetType === 'invasive_weed'),
      custom: catalog.pastureHerbicides.filter((item) => item.targetType === 'broad_spectrum'),
    }),
    [catalog]
  );

  const overrideValues = resolvedScenario
    ? resolvedScenario.zonesConfig
        .map((config) => config.manualEfficacyOverridePct)
        .filter((value): value is number => value !== null && Number.isFinite(value))
    : [];
  const overrideEnabled = overrideValues.length > 0;
  const overridePct = overrideValues[0] ?? null;

  const updateScenarioDoc = (
    updater: (scenario: PastureHerbicideScenario) => PastureHerbicideScenario
  ) => {
    if (!activeField || !activeScenario) return;
    const fieldId = activeField.id;
    const scenarioId = activeScenario.id;
    updateScenario(fieldId, scenarioId, (scenario) => {
      if (scenario.plannerType !== 'pasture_herbicide') return scenario;
      return updater(resolveHerbScenario(scenario, activeField, catalog));
    });
  };

  const patchZoneConfig = (
    zoneId: string,
    updater: (config: PastureHerbicideZoneConfig) => PastureHerbicideZoneConfig
  ) => {
    updateScenarioDoc((scenario) => ({
      ...scenario,
      zonesConfig: scenario.zonesConfig.map((config) =>
        config.zoneId === zoneId ? updater(config) : config
      ),
    }));
  };

  const updateProduct = (zoneId: string, productId: string) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      productId,
      // Force a fresh Alberta Blue Book lookup for the newly selected product label.
      productRatePerAc: null,
      waterVolumeGpa: null,
    }));
  };

  const updateProductRate = (zoneId: string, value: number | null) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      productRatePerAc:
        value === null || !Number.isFinite(value) ? null : Math.max(0, value),
    }));
  };

  const updateWaterVolume = (zoneId: string, displayValue: number | null) => {
    patchZoneConfig(zoneId, (config) => {
      if (displayValue === null || !Number.isFinite(displayValue)) {
        return { ...config, waterVolumeGpa: null };
      }
      const gpa =
        units === 'metric' ? lHaToGpa(Math.max(0, displayValue)) : Math.max(0, displayValue);
      return { ...config, waterVolumeGpa: gpa };
    });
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

  const handleOverrideEnabledChange = (enabled: boolean) => {
    if (!result) return;
    const currentGpa =
      result.weightedWaterVolumeGpa !== null && result.weightedWaterVolumeGpa > 0
        ? result.weightedWaterVolumeGpa
        : 5;
    const defaultPct =
      Math.round(computeEfficacyFactor(currentGpa, null).factor * 1000) / 10;
    updateScenarioDoc((scenario) => ({
      ...scenario,
      zonesConfig: scenario.zonesConfig.map((config) => ({
        ...config,
        manualEfficacyOverridePct: enabled ? defaultPct : null,
      })),
    }));
  };

  const handleOverridePctChange = (pct: number) => {
    const clamped = Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
    updateScenarioDoc((scenario) => ({
      ...scenario,
      zonesConfig: scenario.zonesConfig.map((config) => ({
        ...config,
        manualEfficacyOverridePct: clamped,
      })),
    }));
  };

  const handleApplyGpaToAllZones = (gpa: number) => {
    const clamped = Math.max(0, gpa);
    updateScenarioDoc((scenario) => ({
      ...scenario,
      zonesConfig: scenario.zonesConfig.map((config) => ({
        ...config,
        waterVolumeGpa: clamped,
      })),
    }));
  };

  const handleCreateScenario = () => {
    if (!activeField) return;
    const sequence = plannerScenarios.length + 1;
    addScenario(activeField.id, createDefaultHerbScenario(activeField, catalog, sequence));
  };

  const handleDuplicateScenario = (scenarioId: string) => {
    if (!activeField) return;
    const source = plannerScenarios.find((scenario) => scenario.id === scenarioId);
    if (!source) return;
    const copy: PastureHerbicideScenario = {
      ...source,
      id: createId('scenario'),
      name: `${source.name} (Copy)`,
      updatedAt: new Date().toISOString(),
      econ: { ...source.econ },
      alternative: { ...source.alternative },
      zonesConfig: source.zonesConfig.map((config) => ({ ...config })),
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
        (scenario) => scenario.plannerType === 'pasture_herbicide'
      );
      if (!existingScenario && existing.zones.length > 0) {
        addScenario(existing.id, createDefaultHerbScenario(existing, catalog, 1));
      }
      return;
    }
    const record = sampleToFieldRecord(sample);
    record.scenarios = [createDefaultHerbScenario(record, catalog, 1)];
    addField(record);
  };

  if (!activeField || activeField.zones.length === 0) {
    return (
      <div className="space-y-4">
        <Card
          title="Tame Pasture Herbicide Planner (Planner 4)"
          subtitle="Sprayer application with Alberta Blue Book lookups, water-volume efficacy sensitivity, and multi-year ROI."
          actions={<Badge tone="emerald">Planner 4</Badge>}
        >
          <CalloutBanner tone="info" className="mb-3">
            Draw zones in Field Map &amp; Data first — management zones define treated area,
            product selection, Blue Book rate/water inputs and Sprayer flight loads. You can also
            load the built-in Lloydminster SK rolling tame pasture sample below.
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
            The Lloydminster sample includes a woody willow zone (Reclaim II / Grazon XC) and a
            non-woody invasive weed patch (Restore II) ready for Blue Book rate lookups.
          </p>
        </Card>
      </div>
    );
  }

  if (!resolvedScenario || !result) {
    return (
      <div className="space-y-4">
        <Card
          title="Tame Pasture Herbicide Planner (Planner 4)"
          subtitle={activeField.name}
          actions={<Badge tone="emerald">Planner 4</Badge>}
        >
          <CalloutBanner tone="info" className="mb-3">
            No pasture herbicide scenario exists for <strong>{activeField.name}</strong> yet. Create
            a scenario to start selecting products and looking up rates in the Alberta Blue Book.
          </CalloutBanner>
          <Button variant="primary" size="sm" onClick={handleCreateScenario}>
            Create Pasture Herbicide Scenario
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
  const currentGpa =
    result.weightedWaterVolumeGpa !== null && result.weightedWaterVolumeGpa > 0
      ? result.weightedWaterVolumeGpa
      : null;
  const waterUnit = units === 'metric' ? 'L/ha' : 'US GPA';
  const costAreaUnit = units === 'metric' ? '/ha' : '/ac';

  return (
    <div className="space-y-4">
      <ScenarioHeader
        title="Tame Pasture Herbicide Planner (Planner 4)"
        subtitle="Sprayer · Alberta Blue Book rate & water lookups · efficacy sensitivity"
        badge={<Badge tone="emerald">Planner 4</Badge>}
        fieldName={activeField.name}
        scenarios={plannerScenarios}
        activeScenarioId={resolvedScenario.id}
        createLabel="New Herbicide Scenario"
        onSelect={(id) => setActiveScenario(id)}
        onCreate={handleCreateScenario}
        onDuplicate={handleDuplicateScenario}
        onDelete={handleDeleteScenario}
      />

      <CalloutBanner tone="info" title="Terrain & Comparison Assumption">
        Rough pasture terrain — compared against Doing Nothing and Helicopter application.
      </CalloutBanner>

      <CalloutBanner tone="warning" title="PMRA & Label Compliance Notice">
        Always verify current Health Canada PMRA product registration and aerial/RPAS label
        eligibility before spraying any herbicide by drone in Canada. Provincial pesticide
        applicator certification may also apply.
      </CalloutBanner>

      <CalloutBanner tone="info" title="Alberta Blue Book Lookups">
        Product application rate and aerial water volume start <strong>blank</strong> on every new
        scenario so you look them up from the current product label. Verify rates and water volumes
        in the{' '}
        <a
          href={catalog.referenceLinks.albertaBlueBook}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline hover:text-emerald-900"
        >
          Alberta Crop Protection Guide (Blue Book)
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
        , then enter them per zone below. Water volume drives tank loads, flight time and the
        efficacy curve.
      </CalloutBanner>

      {!result.isComplete && (
        <CalloutBanner tone="warning" title="Scenario incomplete — finish the Blue Book inputs below">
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
          Workspace units:{' '}
          <strong>{units === 'metric' ? 'Metric (ha/kg/L)' : 'Imperial (ac/lb/GPA)'}</strong> ·
          Current price: {formatCurrency(resolvedScenario.econ.commodityPricePerUnit, 2)}/
          {priceUnitLabel}
        </span>
      </div>

      <div className="space-y-4">
        {resolvedScenario.zonesConfig.map((zoneConfig) => {
          const zone = activeField.zones.find((item) => item.id === zoneConfig.zoneId);
          if (!zone) return null;
          const zoneResult = result.zones.find((item) => item.zoneId === zone.id);
          const currentSpec = getPastureHerbById(catalog, zoneConfig.productId);
          const rateMissing = isBlankRate(zoneConfig.productRatePerAc);
          const waterMissing = isBlankRate(zoneConfig.waterVolumeGpa);
          const displayWater =
            zoneConfig.waterVolumeGpa !== null &&
            Number.isFinite(zoneConfig.waterVolumeGpa)
              ? units === 'metric'
                ? round2(gpaToLHa(zoneConfig.waterVolumeGpa))
                : round2(zoneConfig.waterVolumeGpa)
              : null;
          const zoneCostPerAc = zoneResult?.productCostPerAc ?? currentSpec?.pricePerAcCad ?? 0;
          const zoneCostDisplay =
            units === 'metric' ? zoneCostPerAc / ACRES_TO_HA : zoneCostPerAc;
          const zoneTotalCost = zoneResult?.totalProductCostCad ?? 0;
          const efficacyPct =
            zoneResult?.efficacyFactor !== null && zoneResult?.efficacyFactor !== undefined
              ? zoneResult.efficacyFactor * 100
              : null;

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

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12 md:items-start">
                <div className="flex flex-col gap-1 md:col-span-6">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-slate-700">
                      Herbicide Product
                    </span>
                    <select
                      aria-label={`Herbicide product for ${zone.name}`}
                      value={zoneConfig.productId}
                      onChange={(event) => updateProduct(zone.id, event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                    >
                      {!currentSpec && (
                        <option value={zoneConfig.productId}>Select a product…</option>
                      )}
                      {productGroups.woody.length > 0 && (
                        <optgroup label="Woody Brush Control">
                          {productGroups.woody.map((spec) => (
                            <option key={spec.id} value={spec.id}>
                              {spec.name} — {formatCurrency(spec.pricePerAcCad, 2)}/ac
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {productGroups.invasive.length > 0 && (
                        <optgroup label="Non-Woody Invasive Weeds">
                          {productGroups.invasive.map((spec) => (
                            <option key={spec.id} value={spec.id}>
                              {spec.name} — {formatCurrency(spec.pricePerAcCad, 2)}/ac
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {productGroups.custom.length > 0 && (
                        <optgroup label="Custom Product">
                          {productGroups.custom.map((spec) => (
                            <option key={spec.id} value={spec.id}>
                              {spec.name} — {formatCurrency(spec.pricePerAcCad, 2)}/ac
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="neutral">
                      {formatCurrency(currentSpec?.pricePerAcCad ?? 0, 2)}/ac pre-loaded price
                    </Badge>
                    {currentSpec && (
                      <Badge tone={currentSpec.targetType === 'woody' ? 'amber' : 'rose'}>
                        {targetGroupLabel(currentSpec.targetType)}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] leading-snug text-slate-500">
                    {currentSpec?.blueBookHint ??
                      'Look up product rate and aerial water volume in the Alberta Blue Book.'}
                  </p>
                </div>

                <div className="flex flex-col gap-1 md:col-span-3">
                  <NumberInput
                    id={`herb-rate-${zone.id}`}
                    label="Product Rate (L/ac, oz/ac or label unit/ac)"
                    value={zoneConfig.productRatePerAc}
                    onChange={(value) => updateProductRate(zone.id, value)}
                    unit="unit/ac"
                    placeholder="Look up in Alberta Blue Book"
                    min={0}
                    step="any"
                    allowEmpty
                    highlightEmpty={rateMissing}
                  />
                  {rateMissing ? (
                    <div className="flex flex-col gap-1">
                      <Badge tone="amber" className="self-start">
                        Look up in Alberta Blue Book
                      </Badge>
                      <span className="text-[11px] text-amber-700">
                        Enter the label application rate per acre (starts blank).
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Rate entered from the product label / Blue Book.
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-1 md:col-span-3">
                  <NumberInput
                    id={`herb-water-${zone.id}`}
                    label={`Water Volume (${waterUnit})`}
                    value={displayWater}
                    onChange={(value) => updateWaterVolume(zone.id, value)}
                    unit={waterUnit}
                    placeholder="Look up in Alberta Blue Book"
                    min={0}
                    step="any"
                    allowEmpty
                    highlightEmpty={waterMissing}
                  />
                  {waterMissing ? (
                    <div className="flex flex-col gap-1">
                      <Badge tone="amber" className="self-start">
                        Look up in Alberta Blue Book
                      </Badge>
                      <span className="text-[11px] font-medium text-amber-700">
                        Required for flight time &amp; efficacy
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Drives tank loads, flight time and the efficacy curve.
                    </span>
                  )}
                </div>

                <div className="md:col-span-3">
                  <NumberInput
                    id={`herb-gain-${zone.id}`}
                    label="Expected Forage Gain / yr"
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
                  <p className="mt-1 text-[11px] text-slate-500">
                    Full-control gain before efficacy is applied.
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 md:col-span-9">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Zone Product &amp; Efficacy (from computePastureHerbicideScenario)
                  </p>
                  <div className="mt-1.5 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                    <div>
                      <div className="text-[11px] text-slate-500">Product cost</div>
                      <div className="font-semibold text-slate-800">
                        {formatCurrency(zoneCostDisplay, 2)}
                        <span className="text-slate-400">{costAreaUnit}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Estimated efficacy</div>
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">
                        {efficacyPct !== null ? `${efficacyPct.toFixed(1)}%` : '—'}
                        {zoneResult?.efficacySource === 'override' && (
                          <Badge tone="amber">Manual override</Badge>
                        )}
                        {zoneResult?.efficacySource === 'model' && (
                          <Badge tone="emerald">Curve model</Badge>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Zone product total</div>
                      <div className="font-semibold text-slate-800">
                        {formatCurrency(zoneTotalCost, 2)}
                      </div>
                    </div>
                  </div>
                  {zoneResult?.isIncomplete && zoneResult.missingReason && (
                    <p className="mt-2 text-[11px] font-medium text-amber-700">
                      {zoneResult.missingReason}
                    </p>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <WaterEfficacyChart
        scenario={resolvedScenario}
        field={activeField}
        equipment={workspace.equipment}
        catalog={catalog}
        result={result}
        units={units}
        avgFerryDistM={avgFerryDistM}
        currentGpa={currentGpa}
        overrideEnabled={overrideEnabled}
        overridePct={overridePct}
        onOverrideEnabledChange={handleOverrideEnabledChange}
        onOverridePctChange={handleOverridePctChange}
        onApplyGpa={handleApplyGpaToAllZones}
      />

      <FlightLogisticsCard
        flight={result.flight}
        units={units}
        title="Sprayer Flight Logistics"
        materialLabel="Total Spray Water"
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
        title="Pasture Herbicide Economics"
        subtitle="Efficacy-adjusted forage gain valued at hay $/ton or grazing $/AUM."
      />

      <ComparisonTable
        rows={result.comparisonRows}
        units={units}
        title="Herbicide Application Options Compared"
        subtitle="Owned RPAS vs Custom RPAS vs Helicopter vs Do Nothing — Sprayer at the current water volume."
      />
    </div>
  );
}

export default PastureHerbicidePlanner;
