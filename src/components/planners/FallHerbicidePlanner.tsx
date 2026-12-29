import { useMemo } from 'react';
import { ExternalLink, Info, Wheat } from 'lucide-react';
import { Badge, Button, CalloutBanner, Card, NumberInput } from '../ui';
import { ScenarioHeader } from './shared/ScenarioHeader';
import { FlightLogisticsCard } from './shared/FlightLogisticsCard';
import { EconomicsSummaryPanel } from './shared/EconomicsSummaryPanel';
import { ComparisonTable } from './shared/ComparisonTable';
import { YieldGapBadge, type YieldGapPatch } from './shared/YieldGapBadge';
import { GroundComparisonControls } from './shared/GroundComparisonControls';
import { computeFallHerbicideScenario } from '../../engine/plannerMath';
import {
  ACRES_TO_HA,
  formatArea,
  formatCurrency,
  formatRate,
  formatVolume,
  kgHaToLbAc,
  lbAcToKgHa,
} from '../../engine/units';
import { getEffectiveCatalog, getFallHerbById } from '../../data/catalogHelpers';
import { SAMPLE_DATASETS, sampleToFieldRecord } from '../../data/sampleDatasets';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId } from '../../store/defaults';
import { calcAverageFerryDistanceM } from '../../gis/geometryOps';
import type { CatalogData } from '../../types/catalog';
import type {
  AlternativeParams,
  FallHerbicideScenario,
  FallHerbicideZoneConfig,
  MultiYearEconParams,
} from '../../types/planners';
import type { FieldRecord, ManagementZone } from '../../types/workspace';

const VERMILION_SAMPLE_ID = 'sample-vermilion-ab-crop';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function defaultCropForField(
  field: FieldRecord,
  catalog: CatalogData,
): { name: string; price: number } {
  const haystack = `${field.name} ${field.cropOrPastureType}`.toLowerCase();
  const prices = catalog.benchmarkRates.commodityPrices;
  if (haystack.includes('canola')) {
    return { name: 'Canola', price: prices.canolaPerBu };
  }
  if (haystack.includes('barley')) {
    return { name: 'Barley', price: prices.barleyPerBu };
  }
  return { name: 'Wheat', price: prices.wheatPerBu };
}

function defaultProductForZone(zone: ManagementZone, catalog: CatalogData): string {
  const haystack = `${zone.name} ${zone.soilNotes ?? ''}`.toLowerCase();
  const hasProduct = (id: string): boolean =>
    catalog.fallGranularHerbicides.some((item) => item.id === id);
  if (hasProduct('avadex_microactiv') && /(wild oat|grassy)/.test(haystack)) {
    return 'avadex_microactiv';
  }
  if (hasProduct('edge_microactiv') && /(cleaver|kochia|hemp|foxtail)/.test(haystack)) {
    return 'edge_microactiv';
  }
  if (hasProduct('fortress_microactiv') && /(fortress|wild oat.*broadleaf)/.test(haystack)) {
    return 'fortress_microactiv';
  }
  return catalog.fallGranularHerbicides[0]?.id ?? '';
}

function createDefaultFallHerbZoneConfig(
  zone: ManagementZone,
  catalog: CatalogData,
): FallHerbicideZoneConfig {
  const productId = defaultProductForZone(zone, catalog);
  const spec = getFallHerbById(catalog, productId);
  return {
    zoneId: zone.id,
    productId,
    // Intentionally blank on new scenarios — students must look up label rates in the Alberta Blue Book.
    productRateLbPerAc: null,
    weedTargetNotes: spec?.targetWeeds ?? zone.soilNotes ?? '',
    expectedYieldGainBuPerAc: null,
    yieldGainAutoCalculated: false,
  };
}

function createDefaultAlternative(catalog: CatalogData): AlternativeParams {
  return {
    selected: 'custom_spin_spreader',
    applyWholeField: false,
    customRatePerAc: catalog.benchmarkRates.spinSpreaderPerAc,
    mobilizationFeeCad: catalog.benchmarkRates.spinSpreaderMobFeeCad,
    tramplingLossPct: 0,
    cropValuePerAc: 0,
  };
}

function createDefaultFallHerbScenario(
  field: FieldRecord,
  catalog: CatalogData,
  sequence: number,
): FallHerbicideScenario {
  const now = new Date().toISOString();
  const crop = defaultCropForField(field, catalog);
  return {
    id: createId('scenario'),
    fieldId: field.id,
    name: `Fall Granular Herbicide ${sequence}`,
    plannerType: 'fall_herbicide',
    econ: {
      horizonYears: 3,
      discountRate: catalog.benchmarkRates.defaultDiscountRate,
      commodityName: crop.name,
      commodityPricePerUnit: crop.price,
      commodityUnit: 'bu',
    },
    alternative: createDefaultAlternative(catalog),
    notes: '',
    updatedAt: now,
    zonesConfig: field.zones.map((zone) =>
      createDefaultFallHerbZoneConfig(zone, catalog),
    ),
  };
}

function resolveFallHerbScenario(
  scenario: FallHerbicideScenario,
  field: FieldRecord,
  catalog: CatalogData,
): FallHerbicideScenario {
  const existingByZone = new Map(scenario.zonesConfig.map((config) => [config.zoneId, config]));
  return {
    ...scenario,
    zonesConfig: field.zones.map(
      (zone) =>
        existingByZone.get(zone.id) ?? createDefaultFallHerbZoneConfig(zone, catalog),
    ),
  };
}

/**
 * Planner 3 — Fall Applied Granular Herbicide (Spreader ahead of heavy harrows).
 * Granular product rates intentionally start blank (null) for Alberta Blue Book
 * lookups; no NaN values are shown while blank. Compares spot-zone RPAS and ground
 * application vs. broadcasting the entire quarter section.
 */
export function FallHerbicidePlanner() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const addField = useWorkspaceStore((s) => s.addField);
  const addScenario = useWorkspaceStore((s) => s.addScenario);
  const updateScenario = useWorkspaceStore((s) => s.updateScenario);
  const deleteScenario = useWorkspaceStore((s) => s.deleteScenario);
  const setActiveScenario = useWorkspaceStore((s) => s.setActiveScenario);
  const setActiveField = useWorkspaceStore((s) => s.setActiveField);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const updateCatalogOverrides = useWorkspaceStore((s) => s.updateCatalogOverrides);

  const units = workspace.units;
  const catalog = useMemo(
    () => getEffectiveCatalog(workspace.catalogOverrides ?? {}),
    [workspace.catalogOverrides],
  );

  const activeField = useMemo(
    () => workspace.fields.find((field) => field.id === workspace.activeFieldId) ?? null,
    [workspace.fields, workspace.activeFieldId],
  );

  const plannerScenarios = useMemo(
    () =>
      activeField
        ? activeField.scenarios.filter(
            (scenario): scenario is FallHerbicideScenario =>
              scenario.plannerType === 'fall_herbicide',
          )
        : [],
    [activeField],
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
    return resolveFallHerbScenario(activeScenario, activeField, catalog);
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

  const yieldLayer = useMemo(
    () => activeField?.layers.find((layer) => layer.role === 'yield') ?? null,
    [activeField],
  );

  const result = useMemo(() => {
    if (!activeField || !resolvedScenario || activeField.zones.length === 0) return null;
    return computeFallHerbicideScenario(
      resolvedScenario,
      activeField,
      workspace.equipment,
      catalog,
      avgFerryDistM,
    );
  }, [activeField, resolvedScenario, workspace.equipment, catalog, avgFerryDistM]);

  const updateScenarioDoc = (
    updater: (scenario: FallHerbicideScenario) => FallHerbicideScenario,
  ) => {
    if (!activeField || !activeScenario) return;
    const fieldId = activeField.id;
    const scenarioId = activeScenario.id;
    updateScenario(fieldId, scenarioId, (scenario) => {
      if (scenario.plannerType !== 'fall_herbicide') return scenario;
      return updater(resolveFallHerbScenario(scenario, activeField, catalog));
    });
  };

  const patchZoneConfig = (
    zoneId: string,
    updater: (config: FallHerbicideZoneConfig) => FallHerbicideZoneConfig,
  ) => {
    updateScenarioDoc((scenario) => ({
      ...scenario,
      zonesConfig: scenario.zonesConfig.map((config) =>
        config.zoneId === zoneId ? updater(config) : config,
      ),
    }));
  };

  const updateProduct = (zoneId: string, productId: string) => {
    patchZoneConfig(zoneId, (config) => {
      const nextSpec = getFallHerbById(catalog, productId);
      const previousSpec = getFallHerbById(catalog, config.productId);
      const shouldReplaceNotes =
        config.weedTargetNotes.trim() === '' ||
        config.weedTargetNotes === previousSpec?.targetWeeds;
      return {
        ...config,
        productId,
        // Force a fresh Alberta Blue Book lookup for the newly selected product label.
        productRateLbPerAc: null,
        weedTargetNotes: shouldReplaceNotes
          ? (nextSpec?.targetWeeds ?? config.weedTargetNotes)
          : config.weedTargetNotes,
      };
    });
  };

  const updateProductRate = (zoneId: string, displayValue: number | null) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      productRateLbPerAc:
        displayValue === null || !Number.isFinite(displayValue)
          ? null
          : Math.max(0, units === 'metric' ? kgHaToLbAc(displayValue) : displayValue),
    }));
  };

  const updateWeedNotes = (zoneId: string, value: string) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      weedTargetNotes: value,
    }));
  };

  const updateYieldGap = (zoneId: string, patch: YieldGapPatch) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      expectedYieldGainBuPerAc:
        patch.expectedYieldGainBuPerAc !== undefined
          ? patch.expectedYieldGainBuPerAc
          : config.expectedYieldGainBuPerAc,
      yieldGainAutoCalculated:
        patch.yieldGainAutoCalculated !== undefined
          ? patch.yieldGainAutoCalculated
          : config.yieldGainAutoCalculated,
    }));
  };

  const patchEcon = (patch: Partial<MultiYearEconParams>) => {
    updateScenarioDoc((scenario) => ({
      ...scenario,
      econ: { ...scenario.econ, ...patch },
    }));
  };

  const patchAlternative = (patch: Partial<AlternativeParams>) => {
    updateScenarioDoc((scenario) => ({
      ...scenario,
      alternative: { ...scenario.alternative, ...patch },
    }));
  };

  const patchCatalogFallHerbicidePrice = (productId: string, price: number) => {
    updateCatalogOverrides({
      ...workspace.catalogOverrides,
      fallHerbicidePrices: {
        ...(workspace.catalogOverrides.fallHerbicidePrices ?? {}),
        [productId]: Math.max(0, Number.isFinite(price) ? price : 0),
      },
    });
  };

  const handleCreateScenario = () => {
    if (!activeField) return;
    const sequence = plannerScenarios.length + 1;
    addScenario(
      activeField.id,
      createDefaultFallHerbScenario(activeField, catalog, sequence),
    );
  };

  const handleDuplicateScenario = (scenarioId: string) => {
    if (!activeField) return;
    const source = plannerScenarios.find((scenario) => scenario.id === scenarioId);
    if (!source) return;
    const copy: FallHerbicideScenario = {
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

  const handleLoadVermilionSample = () => {
    const sample = SAMPLE_DATASETS.find((item) => item.id === VERMILION_SAMPLE_ID);
    if (!sample) return;
    const existing = workspace.fields.find((field) => field.id === sample.id);
    if (existing) {
      setActiveField(existing.id);
      const existingScenario = existing.scenarios.find(
        (scenario) => scenario.plannerType === 'fall_herbicide',
      );
      if (!existingScenario && existing.zones.length > 0) {
        addScenario(existing.id, createDefaultFallHerbScenario(existing, catalog, 1));
      }
      return;
    }
    const record = sampleToFieldRecord(sample);
    record.scenarios = [createDefaultFallHerbScenario(record, catalog, 1)];
    addField(record);
  };

  if (!activeField || activeField.zones.length === 0) {
    return (
      <div className="space-y-4">
        <Card
          title="Fall Applied Granular Herbicide Planner (Planner 3)"
          subtitle="Spreader ahead of heavy harrows with blank Alberta Blue Book lookups and spot-zone vs. whole-field comparison."
          actions={<Badge tone="emerald">Planner 3</Badge>}
        >
          <CalloutBanner tone="info" className="mb-3">
            Load the Vermilion AB Crop Sample Field (with yield &amp; deficiency zones) or draw
            zones in Field Map &amp; Data.
          </CalloutBanner>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={handleLoadVermilionSample}>
              <Wheat className="h-3.5 w-3.5" aria-hidden="true" />
              Load Vermilion AB Crop Sample
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setActiveTab('map')}>
              Open Field Map &amp; Data
            </Button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            The Vermilion sample is a 155-acre crop quarter with a wild oat patch, Cu/B deficiency
            zones and synthetic yield-monitor points ready for Yield-Gap auto-fill.
          </p>
        </Card>
      </div>
    );
  }

  if (!resolvedScenario || !result) {
    return (
      <div className="space-y-4">
        <Card
          title="Fall Applied Granular Herbicide Planner (Planner 3)"
          subtitle={activeField.name}
          actions={<Badge tone="emerald">Planner 3</Badge>}
        >
          <CalloutBanner tone="info" className="mb-3">
            No fall granular herbicide scenario exists for{' '}
            <strong>{activeField.name}</strong> yet. Create a scenario to select products and look
            up label rates in the Alberta Blue Book.
          </CalloutBanner>
          <Button variant="primary" size="sm" onClick={handleCreateScenario}>
            Create Fall Herbicide Scenario
          </Button>
        </Card>
      </div>
    );
  }

  const costAreaSuffix = units === 'metric' ? '/ha' : '/ac';
  const rateUnit = units === 'metric' ? 'kg/ha' : 'lb/ac';
  const areaCostPerArea = (costPerAc: number): number =>
    units === 'metric' ? costPerAc / ACRES_TO_HA : costPerAc;
  const spotSavings = result.spotVsWholeFieldProductSavingsCad ?? 0;

  return (
    <div className="space-y-4">
      <ScenarioHeader
        title="Fall Applied Granular Herbicide Planner (Planner 3)"
        subtitle="Spreader ahead of heavy harrows · Alberta Blue Book rate lookups · Wheat–Canola–Barley"
        badge={<Badge tone="emerald">Planner 3</Badge>}
        fieldName={activeField.name}
        scenarios={plannerScenarios}
        activeScenarioId={resolvedScenario.id}
        createLabel="New Fall Herbicide Scenario"
        onSelect={(id) => setActiveScenario(id)}
        onCreate={handleCreateScenario}
        onDuplicate={handleDuplicateScenario}
        onDelete={handleDeleteScenario}
      />

      <CalloutBanner tone="info" title="Fall Granular Herbicide — Crop Land Context">
        Dry granular herbicide applied ahead of heavy harrows on Wheat–Canola–Barley crop land.
        Look up label rates in the Alberta Blue Book.
      </CalloutBanner>

      <CalloutBanner tone="warning" title="Alberta Blue Book Rate Lookups">
        Granular product rates start <strong>blank</strong> on every new scenario so students look
        up the label rate for the selected product and weed target. Verify rates and local retail
        prices in the{' '}
        <a
          href={catalog.referenceLinks.albertaBlueBook}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-amber-900 underline hover:text-amber-950"
        >
          Alberta Crop Protection Guide (Blue Book)
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
        , then enter the rate per zone below. Blank rates show dashes and keep the scenario
        incomplete until label rates are entered.
      </CalloutBanner>

      {!result.isComplete && (
        <CalloutBanner
          tone="warning"
          title="Scenario incomplete — finish the Blue Book lookups below"
        >
          <ul className="list-disc space-y-0.5 pl-4">
            {result.missingReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </CalloutBanner>
      )}

      <div className="space-y-4">
        {resolvedScenario.zonesConfig.map((zoneConfig) => {
          const zone = activeField.zones.find((item) => item.id === zoneConfig.zoneId);
          if (!zone) return null;
          const zoneResult = result.zones.find((item) => item.zoneId === zone.id);
          const currentSpec = getFallHerbById(catalog, zoneConfig.productId);
          const storedRate = zoneConfig.productRateLbPerAc;
          const rateMissing =
            storedRate === null || !Number.isFinite(storedRate) || storedRate <= 0;
          const rateDisplay =
            storedRate !== null && Number.isFinite(storedRate)
              ? units === 'metric'
                ? round2(lbAcToKgHa(storedRate))
                : round2(storedRate)
              : null;
          const priceValue =
            currentSpec &&
            Number.isFinite(currentSpec.defaultPricePerLbCad) &&
            currentSpec.defaultPricePerLbCad > 0
              ? round2(currentSpec.defaultPricePerLbCad)
              : null;
          const appliedRate = zoneResult?.appliedProductRatePerAc ?? null;
          const appliedRateText =
            appliedRate !== null && Number.isFinite(appliedRate)
              ? formatRate(appliedRate, units, 'dry', 1)
              : '—';
          const zoneCostPerAc =
            zoneResult && Number.isFinite(zoneResult.productCostPerAc)
              ? zoneResult.productCostPerAc
              : 0;
          const zoneCostDisplay = areaCostPerArea(zoneCostPerAc);
          const zoneTotalCost =
            zoneResult && Number.isFinite(zoneResult.totalProductCostCad)
              ? zoneResult.totalProductCostCad
              : 0;
          const zoneProductQty =
            zoneResult && Number.isFinite(zoneResult.totalProductQty)
              ? zoneResult.totalProductQty
              : 0;
          const productPrice =
            currentSpec && Number.isFinite(currentSpec.defaultPricePerLbCad)
              ? currentSpec.defaultPricePerLbCad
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
                      {formatArea(zone.netAreaAcres, units)} net zone area (auto-clipped from map)
                      {zone.soilNotes ? ` · ${zone.soilNotes}` : ''}
                    </p>
                  </div>
                </div>
                <Badge tone={zoneResult?.isIncomplete ? 'amber' : 'emerald'}>
                  {zoneResult?.isIncomplete ? 'Incomplete' : 'Complete'}
                </Badge>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12 md:items-start">
                <div className="flex flex-col gap-1 md:col-span-5">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-slate-700">
                      Granular Herbicide Product
                    </span>
                    <select
                      aria-label={`Fall granular herbicide product for ${zone.name}`}
                      value={zoneConfig.productId}
                      onChange={(event) => updateProduct(zone.id, event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                    >
                      {!currentSpec && (
                        <option value={zoneConfig.productId}>Select a product…</option>
                      )}
                      {catalog.fallGranularHerbicides.map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.name} — {spec.targetWeeds}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span title="Verify local retail quote">
                      <Badge tone="neutral">
                        {productPrice !== null
                          ? `${formatCurrency(productPrice, 2)}/lb placeholder price`
                          : 'Enter placeholder price'}
                      </Badge>
                    </span>
                    {currentSpec?.isPlaceholderPrice && (
                      <span title="Verify local retail quote" className="cursor-help">
                        <Badge tone="amber">Verify local retail quote</Badge>
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] leading-snug text-slate-500">
                    {currentSpec?.blueBookHint ??
                      'Confirm local retail price and look up rate in Alberta Blue Book.'}
                  </p>
                </div>

                <div className="flex flex-col gap-1 md:col-span-4">
                  <NumberInput
                    id={`fall-rate-${zone.id}`}
                    label={`Granular Product Rate (${rateUnit})`}
                    value={rateDisplay}
                    onChange={(value) => updateProductRate(zone.id, value)}
                    unit={rateUnit}
                    placeholder="Look up rate in Alberta Blue Book"
                    min={0}
                    step="any"
                    allowEmpty
                    highlightEmpty={rateMissing}
                  />
                  {rateMissing ? (
                    <div className="flex flex-col gap-1">
                      <Badge tone="amber" className="self-start">
                        Look up rate in Alberta Blue Book
                      </Badge>
                      <span className="text-[11px] text-amber-700">
                        Enter the label granular product rate per acre (starts blank).
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Rate entered from the product label / Alberta Blue Book.
                    </span>
                  )}
                </div>

                <div className="md:col-span-3">
                  <div title="Verify local retail quote">
                    <NumberInput
                      id={`fall-price-${zone.id}`}
                      label="Placeholder Price"
                      value={priceValue}
                      onChange={(value) =>
                        patchCatalogFallHerbicidePrice(
                          zoneConfig.productId,
                          value === null || !Number.isFinite(value) ? 0 : value,
                        )
                      }
                      unit="$/lb"
                      min={0}
                      step={0.05}
                      allowEmpty
                      hint="Verify local retail quote."
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12 md:items-start">
                <label className="flex flex-col gap-1 md:col-span-5">
                  <span className="text-xs font-medium text-slate-700">
                    Weed Target Notes
                  </span>
                  <input
                    type="text"
                    aria-label={`Weed target notes for ${zone.name}`}
                    value={zoneConfig.weedTargetNotes}
                    onChange={(event) => updateWeedNotes(zone.id, event.target.value)}
                    placeholder="e.g. wild oats, cleavers, kochia"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                  <span className="text-[11px] text-slate-500">
                    Record the weed species and growth stage that drove the product choice.
                  </span>
                </label>

                <div className="md:col-span-7">
                  <YieldGapBadge
                    zone={zone}
                    boundary={activeField.boundary}
                    allZones={activeField.zones}
                    yieldLayer={yieldLayer}
                    expectedYieldGainBuPerAc={zoneConfig.expectedYieldGainBuPerAc}
                    yieldGainAutoCalculated={zoneConfig.yieldGainAutoCalculated}
                    onChange={(patch) => updateYieldGap(zone.id, patch)}
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Zone Granular Herbicide Totals (from computeFallHerbicideScenario)
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div>
                      <div className="text-[11px] text-slate-500">Applied product rate</div>
                      <div className="font-semibold text-slate-800">{appliedRateText}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Product cost</div>
                      <div className="font-semibold text-slate-800">
                        {formatCurrency(zoneCostDisplay, 2)}
                        <span className="text-slate-400">{costAreaSuffix}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Zone product total</div>
                      <div className="font-semibold text-slate-800">
                        {formatCurrency(zoneTotalCost, 2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Total product weight</div>
                      <div className="font-semibold text-slate-800">
                        {formatVolume(zoneProductQty, units, 'mass', 1)}
                      </div>
                    </div>
                  </div>
                </div>
                {zoneResult?.isIncomplete && zoneResult.missingReason ? (
                  <CalloutBanner tone="warning">{zoneResult.missingReason}</CalloutBanner>
                ) : (
                  <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-snug text-slate-500">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>
                      Spreader loads use the granular herbicide product rate ({appliedRateText}) and
                      the product price above.
                    </span>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <GroundComparisonControls
        alternative={resolvedScenario.alternative}
        onChange={patchAlternative}
        catalog={catalog}
        spotAcres={result.totalTreatedAcres}
        netFieldAcres={activeField.netTreatableAcres}
        spotProductCostCad={result.totalProductCostCad}
        units={units}
        allowValmar
        productLabel="granular herbicide"
      />

      {!resolvedScenario.alternative.applyWholeField && spotSavings > 0 && (
        <CalloutBanner tone="success" title="Spot-Zone RPAS Saves Product Dollars">
          Treating only the {formatArea(result.totalTreatedAcres, units, 1)} of zoned acres instead
          of broadcasting the entire {formatArea(activeField.netTreatableAcres, units, 1)} quarter
          section saves <strong>{formatCurrency(spotSavings, 0)}</strong> in granular herbicide
          product before application and mobilization fees.
        </CalloutBanner>
      )}

      <FlightLogisticsCard
        flight={result.flight}
        units={units}
        title="Spreader Flight Logistics"
        subtitle="Loads calculated from the entered granular herbicide product rate (blank until Blue Book lookup)."
        materialLabel="Total Granular Herbicide"
      />

      <EconomicsSummaryPanel
        econ={resolvedScenario.econ}
        result={result.economicsOwned}
        onChange={patchEcon}
        basisLabel="Owned RPAS"
        title="Fall Granular Herbicide Economics"
        subtitle="Weed-control yield benefit valued at crop $/bu over the selected rotation horizon."
      />

      <ComparisonTable
        rows={result.comparisonRows}
        units={units}
        title="Fall Granular Herbicide Options Compared"
        subtitle="Owned RPAS vs Custom RPAS vs Custom Spin Spreader / Floater / Valmar — spot-zone vs whole-field product cost."
      />
    </div>
  );
}

export default FallHerbicidePlanner;
