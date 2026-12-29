import { useMemo } from 'react';
import { FlaskConical, Info } from 'lucide-react';
import { Badge, Button, CalloutBanner, Card, NumberInput } from '../ui';
import { ScenarioHeader } from './shared/ScenarioHeader';
import { FlightLogisticsCard } from './shared/FlightLogisticsCard';
import { EconomicsSummaryPanel } from './shared/EconomicsSummaryPanel';
import { ComparisonTable } from './shared/ComparisonTable';
import { YieldGapBadge, type YieldGapPatch } from './shared/YieldGapBadge';
import { GroundComparisonControls } from './shared/GroundComparisonControls';
import {
  computeMicronutrientScenario,
  convertElementalToProduct,
  type ElementalConversionResult,
} from '../../engine/plannerMath';
import {
  ACRES_TO_HA,
  formatArea,
  formatCurrency,
  formatRate,
  formatVolume,
  kgHaToLbAc,
  lbAcToKgHa,
} from '../../engine/units';
import { getEffectiveCatalog, getMicroById } from '../../data/catalogHelpers';
import { SAMPLE_DATASETS, sampleToFieldRecord } from '../../data/sampleDatasets';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId } from '../../store/defaults';
import { calcAverageFerryDistanceM } from '../../gis/geometryOps';
import type { CatalogData, MicronutrientSpec } from '../../types/catalog';
import type {
  AlternativeParams,
  MicronutrientScenario,
  MicronutrientZoneConfig,
  MultiYearEconParams,
} from '../../types/planners';
import type { FieldRecord, ManagementZone } from '../../types/workspace';

const VERMILION_SAMPLE_ID = 'sample-vermilion-ab-crop';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatPricePerLb(value: number): string {
  return formatCurrency(value, Math.abs(value) < 1 ? 4 : 2);
}

function formatRatio(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

function nutrientSymbol(spec: MicronutrientSpec | undefined): string {
  if (!spec || spec.nutrient === 'Other') return 'nutrient';
  return spec.nutrient;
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
    catalog.micronutrients.some((item) => item.id === id);
  if (hasProduct('ruffin_tuff_cu5') && /(\bcu\b|copper)/.test(haystack)) {
    return 'ruffin_tuff_cu5';
  }
  if (hasProduct('amp_boron_10') && /(boron|\bb\b)/.test(haystack)) {
    return 'amp_boron_10';
  }
  return catalog.micronutrients[0]?.id ?? '';
}

function createDefaultMicroZoneConfig(
  zone: ManagementZone,
  catalog: CatalogData,
): MicronutrientZoneConfig {
  return {
    zoneId: zone.id,
    productId: defaultProductForZone(zone, catalog),
    elementalRateLbPerAc: null,
    soilTestPpm: null,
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

function createDefaultMicroScenario(
  field: FieldRecord,
  catalog: CatalogData,
  sequence: number,
): MicronutrientScenario {
  const now = new Date().toISOString();
  const crop = defaultCropForField(field, catalog);
  return {
    id: createId('scenario'),
    fieldId: field.id,
    name: `Soil Micronutrient ${sequence}`,
    plannerType: 'micronutrient',
    econ: {
      // Micronutrients (especially Cu) often last 3-5+ years, so default to a 5-year horizon.
      horizonYears: 5,
      discountRate: catalog.benchmarkRates.defaultDiscountRate,
      commodityName: crop.name,
      commodityPricePerUnit: crop.price,
      commodityUnit: 'bu',
    },
    alternative: createDefaultAlternative(catalog),
    notes: '',
    updatedAt: now,
    zonesConfig: field.zones.map((zone) => createDefaultMicroZoneConfig(zone, catalog)),
  };
}

function resolveMicroScenario(
  scenario: MicronutrientScenario,
  field: FieldRecord,
  catalog: CatalogData,
): MicronutrientScenario {
  const existingByZone = new Map(scenario.zonesConfig.map((config) => [config.zoneId, config]));
  const alternative: AlternativeParams =
    scenario.alternative.selected === 'custom_valmar'
      ? {
          ...scenario.alternative,
          selected: 'custom_spin_spreader',
          customRatePerAc: catalog.benchmarkRates.spinSpreaderPerAc,
          mobilizationFeeCad: catalog.benchmarkRates.spinSpreaderMobFeeCad,
        }
      : scenario.alternative;
  return {
    ...scenario,
    alternative,
    zonesConfig: field.zones.map(
      (zone) => existingByZone.get(zone.id) ?? createDefaultMicroZoneConfig(zone, catalog),
    ),
  };
}

/**
 * Planner 2 — Soil Micronutrient Application (Spreader, Wheat–Canola–Barley).
 * Converts active elemental nutrient rates into granular product weight with
 * convertElementalToProduct() before Spreader flight physics and ground comparison.
 */
export function MicronutrientPlanner() {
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
            (scenario): scenario is MicronutrientScenario =>
              scenario.plannerType === 'micronutrient',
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
    return resolveMicroScenario(activeScenario, activeField, catalog);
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
    return computeMicronutrientScenario(
      resolvedScenario,
      activeField,
      workspace.equipment,
      catalog,
      avgFerryDistM,
    );
  }, [activeField, resolvedScenario, workspace.equipment, catalog, avgFerryDistM]);

  const updateScenarioDoc = (
    updater: (scenario: MicronutrientScenario) => MicronutrientScenario,
  ) => {
    if (!activeField || !activeScenario) return;
    const fieldId = activeField.id;
    const scenarioId = activeScenario.id;
    updateScenario(fieldId, scenarioId, (scenario) => {
      if (scenario.plannerType !== 'micronutrient') return scenario;
      return updater(resolveMicroScenario(scenario, activeField, catalog));
    });
  };

  const patchZoneConfig = (
    zoneId: string,
    updater: (config: MicronutrientZoneConfig) => MicronutrientZoneConfig,
  ) => {
    updateScenarioDoc((scenario) => ({
      ...scenario,
      zonesConfig: scenario.zonesConfig.map((config) =>
        config.zoneId === zoneId ? updater(config) : config,
      ),
    }));
  };

  const updateProduct = (zoneId: string, productId: string) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      productId,
      // Elemental nutrient changes (e.g. Cu -> B), so require a fresh rate entry.
      elementalRateLbPerAc: null,
    }));
  };

  const updateElementalRate = (zoneId: string, displayValue: number | null) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      elementalRateLbPerAc:
        displayValue === null || !Number.isFinite(displayValue)
          ? null
          : Math.max(0, units === 'metric' ? kgHaToLbAc(displayValue) : displayValue),
    }));
  };

  const updateSoilTestPpm = (zoneId: string, value: number | null) => {
    patchZoneConfig(zoneId, (config) => ({
      ...config,
      soilTestPpm:
        value === null || !Number.isFinite(value) ? null : Math.max(0, value),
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

  const patchCatalogMicro = (
    productId: string,
    patch: { analysisFraction?: number; pricePerLbElementCad?: number },
  ) => {
    const existing = workspace.catalogOverrides.micronutrientOverrides?.[productId] ?? {};
    updateCatalogOverrides({
      ...workspace.catalogOverrides,
      micronutrientOverrides: {
        ...(workspace.catalogOverrides.micronutrientOverrides ?? {}),
        [productId]: { ...existing, ...patch },
      },
    });
  };

  const handleCreateScenario = () => {
    if (!activeField) return;
    const sequence = plannerScenarios.length + 1;
    addScenario(activeField.id, createDefaultMicroScenario(activeField, catalog, sequence));
  };

  const handleDuplicateScenario = (scenarioId: string) => {
    if (!activeField) return;
    const source = plannerScenarios.find((scenario) => scenario.id === scenarioId);
    if (!source) return;
    const copy: MicronutrientScenario = {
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
        (scenario) => scenario.plannerType === 'micronutrient',
      );
      if (!existingScenario && existing.zones.length > 0) {
        addScenario(existing.id, createDefaultMicroScenario(existing, catalog, 1));
      }
      return;
    }
    const record = sampleToFieldRecord(sample);
    record.scenarios = [createDefaultMicroScenario(record, catalog, 1)];
    addField(record);
  };

  if (!activeField || activeField.zones.length === 0) {
    return (
      <div className="space-y-4">
        <Card
          title="Soil Micronutrient Planner (Planner 2)"
          subtitle="Elemental → granular product conversion, Spreader flight physics, yield-gap auto-fill, and ground-rig comparison."
          actions={<Badge tone="emerald">Planner 2</Badge>}
        >
          <CalloutBanner tone="info" className="mb-3">
            Load the Vermilion AB Crop Sample Field (with yield &amp; deficiency zones) or draw
            zones in Field Map &amp; Data.
          </CalloutBanner>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={handleLoadVermilionSample}>
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              Load Vermilion AB Crop Sample
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setActiveTab('map')}>
              Open Field Map &amp; Data
            </Button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            The Vermilion sample is a 155-acre crop quarter with Cu and B deficiency zones plus a
            wild oat patch, and includes synthetic yield-monitor points so Yield-Gap auto-fill works
            out of the box.
          </p>
        </Card>
      </div>
    );
  }

  if (!resolvedScenario || !result) {
    return (
      <div className="space-y-4">
        <Card
          title="Soil Micronutrient Planner (Planner 2)"
          subtitle={activeField.name}
          actions={<Badge tone="emerald">Planner 2</Badge>}
        >
          <CalloutBanner tone="info" className="mb-3">
            No soil micronutrient scenario exists for <strong>{activeField.name}</strong> yet.
            Create a scenario to build zone rates and compare spot-zone vs. whole-field ground
            application.
          </CalloutBanner>
          <Button variant="primary" size="sm" onClick={handleCreateScenario}>
            Create Micronutrient Scenario
          </Button>
        </Card>
      </div>
    );
  }

  const costAreaSuffix = units === 'metric' ? '/ha' : '/ac';
  const soilCostPerArea = (costPerAc: number): number =>
    units === 'metric' ? costPerAc / ACRES_TO_HA : costPerAc;

  return (
    <div className="space-y-4">
      <ScenarioHeader
        title="Soil Micronutrient Planner (Planner 2)"
        subtitle="Spreader · elemental → granular product conversion · Wheat–Canola–Barley · yield-gap auto-fill"
        badge={<Badge tone="emerald">Planner 2</Badge>}
        fieldName={activeField.name}
        scenarios={plannerScenarios}
        activeScenarioId={resolvedScenario.id}
        createLabel="New Micronutrient Scenario"
        onSelect={(id) => setActiveScenario(id)}
        onCreate={handleCreateScenario}
        onDuplicate={handleDuplicateScenario}
        onDelete={handleDeleteScenario}
      />

      <CalloutBanner tone="warning" title="Spreader Flight Physics Note">
        Flight loads calculated using ACTUAL GRANULAR PRODUCT WEIGHT (not elemental rate).
      </CalloutBanner>

      <CalloutBanner tone="info" title="Elemental Rate → Granular Product Rate">
        Enter the desired rate of actual elemental nutrient (e.g. lb Cu/ac). The planner converts
        it to granular product weight and cost with{' '}
        <strong>convertElementalToProduct()</strong> before computing Spreader loads, then compares
        spot-zone RPAS with custom ground application.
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

      <div className="space-y-4">
        {resolvedScenario.zonesConfig.map((zoneConfig) => {
          const zone = activeField.zones.find((item) => item.id === zoneConfig.zoneId);
          if (!zone) return null;
          const zoneResult = result.zones.find((item) => item.zoneId === zone.id);
          const currentSpec = getMicroById(catalog, zoneConfig.productId);
          const symbol = nutrientSymbol(currentSpec);
          const rate = zoneConfig.elementalRateLbPerAc;
          const rateMissing = rate === null || !Number.isFinite(rate) || rate <= 0;
          const elementalDisplay =
            rate !== null && Number.isFinite(rate)
              ? units === 'metric'
                ? round2(lbAcToKgHa(rate))
                : round2(rate)
              : null;

          let conversion: ElementalConversionResult | null = null;
          if (
            currentSpec &&
            Number.isFinite(currentSpec.analysisFraction) &&
            currentSpec.analysisFraction > 0 &&
            Number.isFinite(currentSpec.pricePerLbElementCad) &&
            rate !== null &&
            Number.isFinite(rate) &&
            rate > 0
          ) {
            conversion = convertElementalToProduct(
              rate,
              currentSpec.analysisFraction,
              currentSpec.pricePerLbElementCad,
            );
          }

          const analysisPctText =
            currentSpec && currentSpec.analysisFraction > 0
              ? `${Math.round(currentSpec.analysisFraction * 1000) / 10}%`
              : '—';
          const ratioText =
            currentSpec && currentSpec.analysisFraction > 0
              ? formatRatio(1 / currentSpec.analysisFraction)
              : '—';
          const elementalRateText =
            conversion && rate !== null
              ? units === 'metric'
                ? `${lbAcToKgHa(rate).toFixed(1)} kg ${symbol}/ha`
                : `${rate.toFixed(1)} lb ${symbol}/ac`
              : null;
          const productRateText = conversion
            ? units === 'metric'
              ? `${lbAcToKgHa(conversion.productRateLbPerAc).toFixed(1)} kg product/ha`
              : `${conversion.productRateLbPerAc.toFixed(1)} lb product/ac`
            : null;
          const conversionBadgeText =
            elementalRateText && productRateText
              ? `${elementalRateText} → ${productRateText} (${analysisPctText} analysis)`
              : null;

          const pricePerLbElement =
            currentSpec && Number.isFinite(currentSpec.pricePerLbElementCad)
              ? currentSpec.pricePerLbElementCad
              : null;
          const analysisPctValue =
            currentSpec && currentSpec.analysisFraction > 0
              ? round2(currentSpec.analysisFraction * 100)
              : null;
          const priceElementValue =
            pricePerLbElement !== null && pricePerLbElement > 0
              ? round2(pricePerLbElement)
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
          const zoneCostDisplay = soilCostPerArea(zoneCostPerAc);
          const zoneTotalCost =
            zoneResult && Number.isFinite(zoneResult.totalProductCostCad)
              ? zoneResult.totalProductCostCad
              : 0;
          const zoneProductQty =
            zoneResult && Number.isFinite(zoneResult.totalProductQty)
              ? zoneResult.totalProductQty
              : 0;
          const soilTestValue =
            zoneConfig.soilTestPpm !== null &&
            zoneConfig.soilTestPpm !== undefined &&
            Number.isFinite(zoneConfig.soilTestPpm)
              ? zoneConfig.soilTestPpm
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
                    </p>
                    {zone.soilNotes && (
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                        <span className="font-medium text-slate-600">Soil notes:</span>{' '}
                        {zone.soilNotes}
                      </p>
                    )}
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
                      Micronutrient Product
                    </span>
                    <select
                      aria-label={`Micronutrient product for ${zone.name}`}
                      value={zoneConfig.productId}
                      onChange={(event) => updateProduct(zone.id, event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                    >
                      {!currentSpec && (
                        <option value={zoneConfig.productId}>Select a product…</option>
                      )}
                      {catalog.micronutrients.map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.name}
                          {spec.analysisFraction > 0
                            ? ` — ${Math.round(spec.analysisFraction * 1000) / 10}% ${spec.nutrient}`
                            : ' — enter custom analysis'}
                          {spec.pricePerLbElementCad > 0
                            ? ` · ${formatCurrency(spec.pricePerLbElementCad, 2)}/lb ${
                                spec.nutrient === 'Other' ? 'element' : spec.nutrient
                              }`
                            : ' · enter price'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-[11px] leading-snug text-slate-500">
                    {currentSpec?.notes ??
                      'Select Ruffin Tuff Cu 5%, AMP Boron 10, or Custom and enter analysis % and price per lb of element.'}
                  </p>
                </div>

                <div className="md:col-span-3">
                  <NumberInput
                    id={`micro-analysis-${zone.id}`}
                    label="Product Analysis"
                    value={analysisPctValue}
                    onChange={(value) =>
                      patchCatalogMicro(zoneConfig.productId, {
                        analysisFraction:
                          value === null || !Number.isFinite(value)
                            ? 0
                            : Math.max(0, value) / 100,
                      })
                    }
                    unit="%"
                    min={0}
                    max={100}
                    step="any"
                    allowEmpty
                    hint="Editable catalog override (applies to all zones using this product)."
                  />
                </div>

                <div className="md:col-span-2">
                  <NumberInput
                    id={`micro-price-${zone.id}`}
                    label="Price per lb Element"
                    value={priceElementValue}
                    onChange={(value) =>
                      patchCatalogMicro(zoneConfig.productId, {
                        pricePerLbElementCad:
                          value === null || !Number.isFinite(value)
                            ? 0
                            : Math.max(0, value),
                      })
                    }
                    unit={`$/lb ${symbol}`}
                    min={0}
                    step={0.01}
                    allowEmpty
                    hint="Price of ACTUAL elemental nutrient."
                  />
                </div>

                <div className="md:col-span-2">
                  <NumberInput
                    id={`micro-soil-ppm-${zone.id}`}
                    label="Soil Test"
                    value={soilTestValue}
                    onChange={(value) => updateSoilTestPpm(zone.id, value)}
                    unit="ppm"
                    min={0}
                    step="any"
                    allowEmpty
                    hint="Optional soil test result."
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12 md:items-start">
                <div className="md:col-span-3">
                  <NumberInput
                    id={`micro-rate-${zone.id}`}
                    label={`Elemental Rate (actual ${symbol})`}
                    value={elementalDisplay}
                    onChange={(value) => updateElementalRate(zone.id, value)}
                    unit={units === 'metric' ? `kg ${symbol}/ha` : `lb ${symbol}/ac`}
                    placeholder={units === 'metric' ? 'e.g. 2.2' : 'e.g. 2.0'}
                    min={0}
                    step="any"
                    allowEmpty
                    highlightEmpty={rateMissing}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Enter the active elemental nutrient rate (
                    {units === 'metric' ? `kg ${symbol}/ha` : `lb actual ${symbol}/ac`}), not
                    product weight.
                  </p>
                </div>

                <div className="md:col-span-9">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                        Elemental Rate → Granular Product Rate
                      </span>
                      {conversionBadgeText ? (
                        <Badge tone="emerald">{conversionBadgeText}</Badge>
                      ) : (
                        <Badge tone="amber">
                          Enter a valid elemental rate and analysis % to convert
                        </Badge>
                      )}
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                      <div>
                        <div className="text-[11px] text-slate-500">
                          Elemental price ($ / lb element
                          {symbol !== 'nutrient' ? `, ${symbol}` : ''})
                        </div>
                        <div className="font-semibold text-slate-800">
                          {pricePerLbElement !== null
                            ? `${formatCurrency(pricePerLbElement, 2)} / lb ${symbol}`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">
                          Product price ($ / lb product)
                        </div>
                        <div className="font-semibold text-slate-800">
                          {conversion
                            ? `${formatPricePerLb(conversion.pricePerLbProductCad)} / lb product`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">
                          Product cost ($ / {units === 'metric' ? 'ha' : 'ac'})
                        </div>
                        <div className="font-semibold text-slate-800">
                          {conversion
                            ? `${formatCurrency(
                                soilCostPerArea(conversion.productCostPerAc),
                                2,
                              )}${costAreaSuffix}`
                            : '—'}
                        </div>
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] leading-snug text-slate-600">
                      {currentSpec && currentSpec.analysisFraction > 0 ? (
                        <>
                          <strong>
                            1 lb {symbol} = {ratioText} lb product
                          </strong>{' '}
                          ({analysisPctText} analysis). Entering{' '}
                          {symbol === 'Cu' ? '2 lb Cu/ac' : symbol === 'B' ? '1 lb B/ac' : '1 lb element/ac'}{' '}
                      produces the granular product rate above; flight loads use the granular
                      product weight.
                        </>
                      ) : (
                        'Enter a positive analysis percentage and elemental price to see the conversion math.'
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-3">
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

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Zone Granular Product Totals (from computeMicronutrientScenario)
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
                      Spreader flight loads and hopper sizing are calculated from the actual granular
                      product weight ({appliedRateText}), not the elemental nutrient rate.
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
        allowValmar={false}
        productLabel="micronutrient product"
      />

      <FlightLogisticsCard
        flight={result.flight}
        units={units}
        title="Spreader Flight Logistics"
        subtitle="Loads calculated from ACTUAL GRANULAR PRODUCT WEIGHT, not elemental nutrient weight."
        materialLabel="Total Granular Product"
      />

      <EconomicsSummaryPanel
        econ={resolvedScenario.econ}
        result={result.economicsOwned}
        onChange={patchEcon}
        basisLabel="Owned RPAS"
        title="Micronutrient Economics"
        subtitle="Multi-year residual benefit (default 5-year horizon) valued at crop $/bu."
      />

      <ComparisonTable
        rows={result.comparisonRows}
        units={units}
        title="Micronutrient Application Options Compared"
        subtitle="Owned RPAS vs Custom RPAS vs Custom Spin Spreader / Floater — spot-zone vs whole-field product cost."
      />
    </div>
  );
}

export default MicronutrientPlanner;
