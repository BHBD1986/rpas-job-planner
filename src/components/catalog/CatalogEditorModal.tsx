import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ExternalLink,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BenchmarkRates,
  CatalogData,
  CatalogOverrides,
  CommodityPriceDefaults,
  FallHerbicideSpec,
  MicronutrientElement,
  MicronutrientSpec,
  PastureHerbicideSpec,
  PastureHerbicideTarget,
  PastureSeedSpec,
  SeedCategory,
} from '../../types/catalog';
import type { AircraftSpec } from '../../types/equipment';
import {
  BASE_CATALOG,
  getAircraftById,
  getEffectiveCatalog,
  getFallHerbById,
  getMicroById,
  getPastureHerbById,
  getSeedById,
} from '../../data/catalogHelpers';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId } from '../../store/defaults';
import { Badge, Button, NumberInput } from '../ui';
import { formatCurrency } from '../../engine/units';

type CatalogTab = 'aircraft' | 'seeds' | 'micros' | 'fall' | 'pasture' | 'benchmarks';

const TABS: ReadonlyArray<{ id: CatalogTab; label: string }> = [
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'seeds', label: 'Pasture Seeds' },
  { id: 'micros', label: 'Micronutrients' },
  { id: 'fall', label: 'Fall Herbicides' },
  { id: 'pasture', label: 'Pasture Herbicides' },
  { id: 'benchmarks', label: 'Custom & Benchmarks' },
];

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200';

function setRecordEntry<T>(
  record: Record<string, T> | undefined,
  key: string,
  value: T,
): Record<string, T> {
  return { ...(record ?? {}), [key]: value };
}

function removeRecordEntry<T>(
  record: Record<string, T> | undefined,
  key: string,
): Record<string, T> {
  if (!record) return {};
  const next = { ...record };
  delete next[key];
  return next;
}

function SourceLink({ url }: { url?: string }) {
  if (!url) {
    return <span className="text-[11px] text-slate-400">No source link (custom item)</span>;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1 break-all text-[11px] font-medium text-emerald-700 underline hover:text-emerald-900"
    >
      {url}
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
    </a>
  );
}

interface ItemCardProps {
  name: string;
  subtitle?: string;
  isCustom: boolean;
  isOverridden?: boolean;
  sourceUrl?: string;
  asOf?: string;
  onRemove?: () => void;
  children: ReactNode;
}

function ItemCard({
  name,
  subtitle,
  isCustom,
  isOverridden = false,
  sourceUrl,
  asOf,
  onRemove,
  children,
}: ItemCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-800">{name}</h4>
            {isCustom && <Badge tone="emerald">Custom</Badge>}
            {isOverridden && <Badge tone="sky">Overridden</Badge>}
          </div>
          {subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {asOf && <span className="text-[11px] text-slate-400">as of {asOf}</span>}
          {isCustom && onRemove && (
            <Button
              size="sm"
              variant="ghost"
              onClick={onRemove}
              aria-label={`Remove custom item ${name}`}
              title="Remove custom item"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
      <div className="mt-1">
        <SourceLink url={sourceUrl} />
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function AddCustomSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-3.5">
      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        {title}
      </h4>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Add custom item forms                                               */
/* ------------------------------------------------------------------ */

function AddAircraftForm({
  asOf,
  onAdd,
}: {
  asOf: string;
  onAdd: (item: AircraftSpec) => void;
}) {
  const [manufacturer, setManufacturer] = useState('Custom');
  const [model, setModel] = useState('');
  const [airframe, setAirframe] = useState<number | null>(30000);
  const [batteryPrice, setBatteryPrice] = useState<number | null>(2500);
  const [payload, setPayload] = useState<number | null>(40);
  const [mtow, setMtow] = useState<number | null>(80);

  const handleAdd = () => {
    const payloadKg = Math.max(0, payload ?? 0);
    const item: AircraftSpec = {
      id: createId('custom_aircraft'),
      manufacturer: manufacturer.trim() || 'Custom',
      model: model.trim() || 'Custom RPAS',
      country: 'Canada',
      maxPayloadKg: payloadKg,
      sprayTankL: Math.round(payloadKg),
      spreaderHopperL: Math.round(payloadKg),
      spraySwathM: 10,
      spreadSwathM: 10,
      spraySpeedMS: 10,
      spreadSpeedMS: 10,
      ferrySpeedMS: 10,
      mtoWeightKg: Math.max(0, mtow ?? 0),
      baseAirframeCad: Math.max(0, airframe ?? 0),
      sprayKitCad: 0,
      spreaderKitCad: 0,
      batteryModel: 'Custom Battery',
      batteryPriceCad: Math.max(0, batteryPrice ?? 0),
      recommendedBatteries: 2,
      batteryRatedCycles: 1000,
      chargerPriceCad: 0,
      recommendedGeneratorCad: 0,
      sourceUrl: '',
      asOf,
      quoteNote: 'Student-added custom aircraft — review specs and prices.',
    };
    onAdd(item);
    setModel('');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Manufacturer</span>
          <input
            type="text"
            value={manufacturer}
            onChange={(e) => setManufacturer(e.target.value)}
            className={INPUT_CLASS}
            placeholder="e.g. DJI / AUAV / Custom"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Model Name</span>
          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className={INPUT_CLASS}
            placeholder="e.g. Agras T70"
          />
        </label>
        <NumberInput
          label="Airframe Price"
          value={airframe}
          onChange={setAirframe}
          unit="$ CAD"
          min={0}
          step={500}
        />
        <NumberInput
          label="Battery Unit Price"
          value={batteryPrice}
          onChange={setBatteryPrice}
          unit="$ CAD"
          min={0}
          step={50}
        />
        <NumberInput
          label="Max Payload"
          value={payload}
          onChange={setPayload}
          unit="kg"
          min={0}
          step={1}
        />
        <NumberInput
          label="MTOW"
          value={mtow}
          onChange={setMtow}
          unit="kg"
          min={0}
          step={1}
        />
      </div>
      <Button size="sm" variant="primary" onClick={handleAdd} disabled={!model.trim()}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add Custom Aircraft
      </Button>
    </div>
  );
}

function AddSeedForm({ onAdd }: { onAdd: (item: PastureSeedSpec) => void }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SeedCategory>('legume');
  const [price, setPrice] = useState<number | null>(4.5);
  const [minRate, setMinRate] = useState<number | null>(3);
  const [maxRate, setMaxRate] = useState<number | null>(8);
  const [density, setDensity] = useState<number | null>(0.6);

  const handleAdd = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    onAdd({
      id: createId('custom_seed'),
      name: cleanName,
      category,
      defaultPricePerLbCad: Math.max(0, price ?? 0),
      suggestedRateMinLbAc: Math.max(0, minRate ?? 0),
      suggestedRateMaxLbAc: Math.max(0, maxRate ?? 0),
      bulkDensityKgPerL: Math.max(0.01, density ?? 0.6),
      broadcastEstablishmentNote: 'Student-added custom pasture seed.',
      sourceUrl: BASE_CATALOG.referenceLinks.ufaPastureSeed,
    });
    setName('');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <label className="flex flex-col gap-1 lg:col-span-2">
          <span className="text-xs font-medium text-slate-700">Seed Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
            placeholder="e.g. Crested Wheatgrass"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Category</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value === 'grass' ? 'grass' : 'legume')}
            className={INPUT_CLASS}
          >
            <option value="legume">Legume</option>
            <option value="grass">Grass</option>
          </select>
        </label>
        <NumberInput
          label="Price"
          value={price}
          onChange={setPrice}
          unit="$/lb"
          min={0}
          step={0.05}
        />
        <NumberInput label="Min Rate" value={minRate} onChange={setMinRate} unit="lb/ac" min={0} step={0.5} />
        <NumberInput label="Max Rate" value={maxRate} onChange={setMaxRate} unit="lb/ac" min={0} step={0.5} />
        <NumberInput
          label="Bulk Density"
          value={density}
          onChange={setDensity}
          unit="kg/L"
          min={0.01}
          step={0.01}
        />
      </div>
      <Button size="sm" variant="primary" onClick={handleAdd} disabled={!name.trim()}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add Custom Seed
      </Button>
    </div>
  );
}

function AddMicroForm({ onAdd }: { onAdd: (item: MicronutrientSpec) => void }) {
  const [name, setName] = useState('');
  const [nutrient, setNutrient] = useState<MicronutrientElement>('Cu');
  const [analysisPct, setAnalysisPct] = useState<number | null>(5);
  const [price, setPrice] = useState<number | null>(15);
  const [density, setDensity] = useState<number | null>(1.0);

  const handleAdd = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    onAdd({
      id: createId('custom_micro'),
      name: cleanName,
      nutrient,
      analysisFraction: Math.min(1, Math.max(0, (analysisPct ?? 0) / 100)),
      pricePerLbElementCad: Math.max(0, price ?? 0),
      bulkDensityKgPerL: Math.max(0.01, density ?? 1),
      notes: 'Student-added custom micronutrient.',
    });
    setName('');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <label className="flex flex-col gap-1 lg:col-span-2">
          <span className="text-xs font-medium text-slate-700">Product Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
            placeholder="e.g. Zinc 20%"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Nutrient</span>
          <select
            value={nutrient}
            onChange={(e) => {
              const value = e.target.value;
              setNutrient(
                value === 'Cu' || value === 'B' || value === 'Zn' || value === 'Mn'
                  ? value
                  : 'Other',
              );
            }}
            className={INPUT_CLASS}
          >
            <option value="Cu">Cu (copper)</option>
            <option value="B">B (boron)</option>
            <option value="Zn">Zn (zinc)</option>
            <option value="Mn">Mn (manganese)</option>
            <option value="Other">Other</option>
          </select>
        </label>
        <NumberInput
          label="Analysis"
          value={analysisPct}
          onChange={setAnalysisPct}
          unit="%"
          min={0}
          max={100}
          step={0.5}
        />
        <NumberInput
          label="Price / lb Element"
          value={price}
          onChange={setPrice}
          unit="$/lb"
          min={0}
          step={0.25}
        />
        <NumberInput
          label="Bulk Density"
          value={density}
          onChange={setDensity}
          unit="kg/L"
          min={0.01}
          step={0.01}
        />
      </div>
      <Button size="sm" variant="primary" onClick={handleAdd} disabled={!name.trim()}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add Custom Micronutrient
      </Button>
    </div>
  );
}

function AddFallHerbicideForm({ onAdd }: { onAdd: (item: FallHerbicideSpec) => void }) {
  const [name, setName] = useState('');
  const [targetWeeds, setTargetWeeds] = useState('');
  const [price, setPrice] = useState<number | null>(4);
  const [density, setDensity] = useState<number | null>(0.65);

  const handleAdd = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    onAdd({
      id: createId('custom_fall_herb'),
      name: cleanName,
      targetWeeds: targetWeeds.trim() || 'Enter target weeds',
      defaultPricePerLbCad: Math.max(0, price ?? 0),
      bulkDensityKgPerL: Math.max(0.01, density ?? 0.65),
      isPlaceholderPrice: true,
      blueBookHint: 'Confirm local retail price & look up rate in Alberta Blue Book',
    });
    setName('');
    setTargetWeeds('');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Product Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
            placeholder="e.g. Custom Granular Herbicide"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Target Weeds</span>
          <input
            type="text"
            value={targetWeeds}
            onChange={(e) => setTargetWeeds(e.target.value)}
            className={INPUT_CLASS}
            placeholder="e.g. Wild oats / broadleaf"
          />
        </label>
        <NumberInput label="Price" value={price} onChange={setPrice} unit="$/lb" min={0} step={0.05} />
        <NumberInput
          label="Bulk Density"
          value={density}
          onChange={setDensity}
          unit="kg/L"
          min={0.01}
          step={0.01}
        />
      </div>
      <Button size="sm" variant="primary" onClick={handleAdd} disabled={!name.trim()}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add Custom Fall Herbicide
      </Button>
    </div>
  );
}

function AddPastureHerbicideForm({ onAdd }: { onAdd: (item: PastureHerbicideSpec) => void }) {
  const [name, setName] = useState('');
  const [targetType, setTargetType] = useState<PastureHerbicideTarget>('broad_spectrum');
  const [price, setPrice] = useState<number | null>(50);

  const handleAdd = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    onAdd({
      id: createId('custom_pasture_herb'),
      name: cleanName,
      targetType,
      pricePerAcCad: Math.max(0, price ?? 0),
      blueBookHint: 'Enter product price and look up rate & aerial water volume in Alberta Blue Book',
    });
    setName('');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <label className="flex flex-col gap-1 md:col-span-2">
          <span className="text-xs font-medium text-slate-700">Product Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
            placeholder="e.g. Custom Pasture Herbicide"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Target Type</span>
          <select
            value={targetType}
            onChange={(e) => {
              const value = e.target.value;
              setTargetType(
                value === 'woody' || value === 'invasive_weed' ? value : 'broad_spectrum',
              );
            }}
            className={INPUT_CLASS}
          >
            <option value="woody">Woody brush</option>
            <option value="invasive_weed">Invasive weed</option>
            <option value="broad_spectrum">Broad spectrum</option>
          </select>
        </label>
        <NumberInput label="Price" value={price} onChange={setPrice} unit="$/ac" min={0} step={1} />
      </div>
      <Button size="sm" variant="primary" onClick={handleAdd} disabled={!name.trim()}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add Custom Pasture Herbicide
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Benchmarks                                                          */
/* ------------------------------------------------------------------ */

type BenchmarkRateKey = Exclude<keyof BenchmarkRates, 'commodityPrices'>;
type CommodityKey = keyof CommodityPriceDefaults;

const BENCHMARK_FIELDS: ReadonlyArray<{
  key: BenchmarkRateKey;
  label: string;
  unit: string;
  step: number;
  isPercent?: boolean;
}> = [
  { key: 'customRpasSprayPerAc', label: 'Custom RPAS Spray Rate', unit: '$/ac', step: 0.5 },
  { key: 'customRpasSpreadPerAc', label: 'Custom RPAS Spread Rate', unit: '$/ac', step: 0.5 },
  { key: 'customRpasSeedPerAc', label: 'Custom RPAS Pasture Seeding Rate', unit: '$/ac', step: 0.5 },
  { key: 'customRpasMinJobCad', label: 'Custom RPAS Minimum Job Fee', unit: '$', step: 25 },
  { key: 'customRpasMobFeeCad', label: 'Custom RPAS Mobilization Fee', unit: '$', step: 25 },
  { key: 'helicopterPerAc', label: 'Helicopter Rate', unit: '$/ac', step: 0.5 },
  { key: 'helicopterMobFeeCad', label: 'Helicopter Mobilization Fee', unit: '$', step: 25 },
  { key: 'spinSpreaderPerAc', label: 'Spin Spreader Rate', unit: '$/ac', step: 0.5 },
  { key: 'spinSpreaderMobFeeCad', label: 'Spin Spreader Mobilization Fee', unit: '$', step: 25 },
  { key: 'floaterPerAc', label: 'Floater Rate', unit: '$/ac', step: 0.5 },
  { key: 'floaterMobFeeCad', label: 'Floater Mobilization Fee', unit: '$', step: 25 },
  { key: 'valmarPerAc', label: 'Valmar Rate', unit: '$/ac', step: 0.5 },
  { key: 'valmarMobFeeCad', label: 'Valmar Mobilization Fee', unit: '$', step: 25 },
  { key: 'defaultDiscountRate', label: 'Default Discount Rate', unit: '%', step: 0.5, isPercent: true },
];

const COMMODITY_FIELDS: ReadonlyArray<{
  key: CommodityKey;
  label: string;
  unit: string;
}> = [
  { key: 'wheatPerBu', label: 'Wheat', unit: '$/bu' },
  { key: 'canolaPerBu', label: 'Canola', unit: '$/bu' },
  { key: 'barleyPerBu', label: 'Barley', unit: '$/bu' },
  { key: 'hayPerTon', label: 'Hay', unit: '$/ton' },
  { key: 'grazingPerAum', label: 'Grazing', unit: '$/AUM' },
];

/* ------------------------------------------------------------------ */
/* Main modal                                                          */
/* ------------------------------------------------------------------ */

export function CatalogEditorModal() {
  const catalogOverrides = useWorkspaceStore((s) => s.workspace.catalogOverrides);
  const updateCatalogOverrides = useWorkspaceStore((s) => s.updateCatalogOverrides);
  const resetCatalogOverrides = useWorkspaceStore((s) => s.resetCatalogOverrides);
  const setCatalogModalOpen = useWorkspaceStore((s) => s.setCatalogModalOpen);

  const [activeTab, setActiveTab] = useState<CatalogTab>('aircraft');

  const overrides = catalogOverrides ?? {};
  const catalog: CatalogData = useMemo(() => getEffectiveCatalog(overrides), [overrides]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCatalogModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setCatalogModalOpen]);

  const baseAircraftIds = useMemo(
    () => new Set(BASE_CATALOG.aircraft.map((item) => item.id)),
    [],
  );
  const baseSeedIds = useMemo(
    () => new Set(BASE_CATALOG.pastureSeeds.map((item) => item.id)),
    [],
  );
  const baseMicroIds = useMemo(
    () => new Set(BASE_CATALOG.micronutrients.map((item) => item.id)),
    [],
  );
  const baseFallIds = useMemo(
    () => new Set(BASE_CATALOG.fallGranularHerbicides.map((item) => item.id)),
    [],
  );
  const basePastureIds = useMemo(
    () => new Set(BASE_CATALOG.pastureHerbicides.map((item) => item.id)),
    [],
  );

  const closeModal = () => setCatalogModalOpen(false);

  const handleResetAll = () => {
    const confirmed = window.confirm(
      'Reset ALL prices, custom items, and benchmark rates to the shipped PA 300 course defaults? Your custom edits will be removed.',
    );
    if (!confirmed) return;
    resetCatalogOverrides();
  };

  /* ---------------- aircraft handlers ---------------- */
  const updateAircraftField = (
    item: AircraftSpec,
    field:
      | 'baseAirframeCad'
      | 'sprayKitCad'
      | 'spreaderKitCad'
      | 'batteryPriceCad'
      | 'chargerPriceCad'
      | 'recommendedGeneratorCad',
    value: number,
  ) => {
    if (baseAircraftIds.has(item.id)) {
      const existing = overrides.aircraftPrices?.[item.id] ?? {};
      updateCatalogOverrides({
        ...overrides,
        aircraftPrices: setRecordEntry(overrides.aircraftPrices, item.id, {
          ...existing,
          [field]: value,
        }),
      });
    } else {
      const list = (overrides.customAircraft ?? []).map((entry) =>
        entry.id === item.id ? { ...entry, [field]: value } : entry,
      );
      updateCatalogOverrides({ ...overrides, customAircraft: list });
    }
  };

  const addCustomAircraft = (item: AircraftSpec) => {
    updateCatalogOverrides({
      ...overrides,
      customAircraft: [...(overrides.customAircraft ?? []), item],
    });
  };

  const removeCustomAircraft = (id: string) => {
    updateCatalogOverrides({
      ...overrides,
      customAircraft: (overrides.customAircraft ?? []).filter((entry) => entry.id !== id),
      aircraftPrices: removeRecordEntry(overrides.aircraftPrices, id),
    });
  };

  /* ---------------- seed handlers ---------------- */
  const updateSeedPrice = (item: PastureSeedSpec, value: number) => {
    if (baseSeedIds.has(item.id)) {
      updateCatalogOverrides({
        ...overrides,
        seedPrices: setRecordEntry(overrides.seedPrices, item.id, value),
      });
    } else {
      updateCatalogOverrides({
        ...overrides,
        customSeeds: (overrides.customSeeds ?? []).map((entry) =>
          entry.id === item.id ? { ...entry, defaultPricePerLbCad: value } : entry,
        ),
      });
    }
  };

  const addCustomSeed = (item: PastureSeedSpec) => {
    updateCatalogOverrides({
      ...overrides,
      customSeeds: [...(overrides.customSeeds ?? []), item],
    });
  };

  const removeCustomSeed = (id: string) => {
    updateCatalogOverrides({
      ...overrides,
      customSeeds: (overrides.customSeeds ?? []).filter((entry) => entry.id !== id),
      seedPrices: removeRecordEntry(overrides.seedPrices, id),
    });
  };

  /* ---------------- micronutrient handlers ---------------- */
  const updateMicroField = (
    item: MicronutrientSpec,
    field: 'pricePerLbElementCad' | 'analysisFraction' | 'bulkDensityKgPerL',
    value: number,
  ) => {
    if (baseMicroIds.has(item.id)) {
      const existing = overrides.micronutrientOverrides?.[item.id] ?? {};
      updateCatalogOverrides({
        ...overrides,
        micronutrientOverrides: setRecordEntry(overrides.micronutrientOverrides, item.id, {
          ...existing,
          [field]: value,
        }),
      });
    } else {
      updateCatalogOverrides({
        ...overrides,
        customMicronutrients: (overrides.customMicronutrients ?? []).map((entry) =>
          entry.id === item.id ? { ...entry, [field]: value } : entry,
        ),
      });
    }
  };

  const addCustomMicro = (item: MicronutrientSpec) => {
    updateCatalogOverrides({
      ...overrides,
      customMicronutrients: [...(overrides.customMicronutrients ?? []), item],
    });
  };

  const removeCustomMicro = (id: string) => {
    updateCatalogOverrides({
      ...overrides,
      customMicronutrients: (overrides.customMicronutrients ?? []).filter(
        (entry) => entry.id !== id,
      ),
      micronutrientOverrides: removeRecordEntry(overrides.micronutrientOverrides, id),
    });
  };

  /* ---------------- fall herbicide handlers ---------------- */
  const updateFallPrice = (item: FallHerbicideSpec, value: number) => {
    if (baseFallIds.has(item.id)) {
      updateCatalogOverrides({
        ...overrides,
        fallHerbicidePrices: setRecordEntry(overrides.fallHerbicidePrices, item.id, value),
      });
    } else {
      updateCatalogOverrides({
        ...overrides,
        customFallHerbicides: (overrides.customFallHerbicides ?? []).map((entry) =>
          entry.id === item.id ? { ...entry, defaultPricePerLbCad: value } : entry,
        ),
      });
    }
  };

  const addCustomFall = (item: FallHerbicideSpec) => {
    updateCatalogOverrides({
      ...overrides,
      customFallHerbicides: [...(overrides.customFallHerbicides ?? []), item],
    });
  };

  const removeCustomFall = (id: string) => {
    updateCatalogOverrides({
      ...overrides,
      customFallHerbicides: (overrides.customFallHerbicides ?? []).filter(
        (entry) => entry.id !== id,
      ),
      fallHerbicidePrices: removeRecordEntry(overrides.fallHerbicidePrices, id),
    });
  };

  /* ---------------- pasture herbicide handlers ---------------- */
  const updatePasturePrice = (item: PastureHerbicideSpec, value: number) => {
    if (basePastureIds.has(item.id)) {
      updateCatalogOverrides({
        ...overrides,
        pastureHerbicidePrices: setRecordEntry(
          overrides.pastureHerbicidePrices,
          item.id,
          value,
        ),
      });
    } else {
      updateCatalogOverrides({
        ...overrides,
        customPastureHerbicides: (overrides.customPastureHerbicides ?? []).map((entry) =>
          entry.id === item.id ? { ...entry, pricePerAcCad: value } : entry,
        ),
      });
    }
  };

  const addCustomPasture = (item: PastureHerbicideSpec) => {
    updateCatalogOverrides({
      ...overrides,
      customPastureHerbicides: [...(overrides.customPastureHerbicides ?? []), item],
    });
  };

  const removeCustomPasture = (id: string) => {
    updateCatalogOverrides({
      ...overrides,
      customPastureHerbicides: (overrides.customPastureHerbicides ?? []).filter(
        (entry) => entry.id !== id,
      ),
      pastureHerbicidePrices: removeRecordEntry(overrides.pastureHerbicidePrices, id),
    });
  };

  /* ---------------- benchmark handlers ---------------- */
  const updateBenchmarkRate = (key: BenchmarkRateKey, value: number) => {
    updateCatalogOverrides({
      ...overrides,
      benchmarkRates: {
        ...(overrides.benchmarkRates ?? {}),
        [key]: value,
      },
    });
  };

  const updateCommodity = (key: CommodityKey, value: number) => {
    updateCatalogOverrides({
      ...overrides,
      benchmarkRates: {
        ...(overrides.benchmarkRates ?? {}),
        commodityPrices: {
          ...(overrides.benchmarkRates?.commodityPrices ?? {}),
          [key]: value,
        },
      },
    });
  };

  const customCounts = {
    aircraft: overrides.customAircraft?.length ?? 0,
    seeds: overrides.customSeeds?.length ?? 0,
    micros: overrides.customMicronutrients?.length ?? 0,
    fall: overrides.customFallHerbicides?.length ?? 0,
    pasture: overrides.customPastureHerbicides?.length ?? 0,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Price Catalog Editor"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeModal();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Price Catalog Editor</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Course catalog v{catalog.catalogVersion} · as of {catalog.asOf} · edit any price
              or add custom items; changes save automatically and update every planner.
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={closeModal} aria-label="Close catalog modal">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="overflow-x-auto border-b border-slate-200 bg-white px-3">
          <div role="tablist" aria-label="Catalog categories" className="flex gap-1">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {catalog.disclaimer && (
            <p className="text-[11px] text-slate-500">{catalog.disclaimer}</p>
          )}

          {activeTab === 'aircraft' && (
            <div className="space-y-3">
              {catalog.aircraft.map((item) => {
                const base = getAircraftById(BASE_CATALOG, item.id);
                const isCustom = !baseAircraftIds.has(item.id);
                const isOverridden = Boolean(overrides.aircraftPrices?.[item.id]);
                return (
                  <ItemCard
                    key={item.id}
                    name={`${item.manufacturer} ${item.model}`}
                    subtitle={`${item.maxPayloadKg} kg payload · ${item.sprayTankL} L spray tank · ${item.spreaderHopperL} L hopper · ${item.mtoWeightKg} kg MTOW · ${item.batteryRatedCycles} rated battery cycles`}
                    isCustom={isCustom}
                    isOverridden={isOverridden}
                    sourceUrl={item.sourceUrl}
                    asOf={item.asOf}
                    onRemove={isCustom ? () => removeCustomAircraft(item.id) : undefined}
                  >
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
                      <NumberInput
                        label="Airframe Price"
                        value={item.baseAirframeCad}
                        onChange={(v) => updateAircraftField(item, 'baseAirframeCad', v ?? 0)}
                        unit="$ CAD"
                        min={0}
                        step={100}
                        hint={base ? `Default: ${formatCurrency(base.baseAirframeCad, 0)}` : undefined}
                      />
                      <NumberInput
                        label="Spray Kit Price"
                        value={item.sprayKitCad}
                        onChange={(v) => updateAircraftField(item, 'sprayKitCad', v ?? 0)}
                        unit="$ CAD"
                        min={0}
                        step={100}
                        hint={base ? `Default: ${formatCurrency(base.sprayKitCad, 0)}` : undefined}
                      />
                      <NumberInput
                        label="Spreader Kit Price"
                        value={item.spreaderKitCad}
                        onChange={(v) => updateAircraftField(item, 'spreaderKitCad', v ?? 0)}
                        unit="$ CAD"
                        min={0}
                        step={100}
                        hint={base ? `Default: ${formatCurrency(base.spreaderKitCad, 0)}` : undefined}
                      />
                      <NumberInput
                        label="Battery Unit Price"
                        value={item.batteryPriceCad}
                        onChange={(v) => updateAircraftField(item, 'batteryPriceCad', v ?? 0)}
                        unit="$ CAD"
                        min={0}
                        step={50}
                        hint={base ? `Default: ${formatCurrency(base.batteryPriceCad, 0)}` : undefined}
                      />
                      <NumberInput
                        label="Charger Price"
                        value={item.chargerPriceCad}
                        onChange={(v) => updateAircraftField(item, 'chargerPriceCad', v ?? 0)}
                        unit="$ CAD"
                        min={0}
                        step={50}
                        hint={base ? `Default: ${formatCurrency(base.chargerPriceCad, 0)}` : undefined}
                      />
                      <NumberInput
                        label="Generator Price"
                        value={item.recommendedGeneratorCad}
                        onChange={(v) =>
                          updateAircraftField(item, 'recommendedGeneratorCad', v ?? 0)
                        }
                        unit="$ CAD"
                        min={0}
                        step={50}
                        hint={
                          base
                            ? `Default: ${formatCurrency(base.recommendedGeneratorCad, 0)}`
                            : undefined
                        }
                      />
                    </div>
                  </ItemCard>
                );
              })}
              <AddCustomSection title="+ Add Custom Item — Aircraft">
                <AddAircraftForm asOf={catalog.asOf} onAdd={addCustomAircraft} />
              </AddCustomSection>
            </div>
          )}

          {activeTab === 'seeds' && (
            <div className="space-y-3">
              {catalog.pastureSeeds.map((item) => {
                const base = getSeedById(BASE_CATALOG, item.id);
                const isCustom = !baseSeedIds.has(item.id);
                const isOverridden = overrides.seedPrices?.[item.id] !== undefined;
                return (
                  <ItemCard
                    key={item.id}
                    name={item.name}
                    subtitle={`${item.category === 'legume' ? 'Legume' : 'Grass'} · suggested ${item.suggestedRateMinLbAc}–${item.suggestedRateMaxLbAc} lb/ac · bulk density ${item.bulkDensityKgPerL} kg/L`}
                    isCustom={isCustom}
                    isOverridden={isOverridden}
                    sourceUrl={item.sourceUrl}
                    onRemove={isCustom ? () => removeCustomSeed(item.id) : undefined}
                  >
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <NumberInput
                        label="Price per lb"
                        value={item.defaultPricePerLbCad}
                        onChange={(v) => updateSeedPrice(item, v ?? 0)}
                        unit="$/lb"
                        min={0}
                        step={0.05}
                        hint={base ? `Default: ${formatCurrency(base.defaultPricePerLbCad, 2)}/lb` : undefined}
                      />
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">{item.broadcastEstablishmentNote}</p>
                  </ItemCard>
                );
              })}
              <AddCustomSection title="+ Add Custom Item — Pasture Seed">
                <AddSeedForm onAdd={addCustomSeed} />
              </AddCustomSection>
            </div>
          )}

          {activeTab === 'micros' && (
            <div className="space-y-3">
              {catalog.micronutrients.map((item) => {
                const base = getMicroById(BASE_CATALOG, item.id);
                const isCustom = !baseMicroIds.has(item.id);
                const isOverridden = Boolean(overrides.micronutrientOverrides?.[item.id]);
                return (
                  <ItemCard
                    key={item.id}
                    name={item.name}
                    subtitle={`Nutrient: ${item.nutrient} · price is per lb of ACTUAL elemental nutrient`}
                    isCustom={isCustom}
                    isOverridden={isOverridden}
                    sourceUrl={BASE_CATALOG.referenceLinks.albertaBlueBook}
                    onRemove={isCustom ? () => removeCustomMicro(item.id) : undefined}
                  >
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <NumberInput
                        label="Price / lb Element"
                        value={item.pricePerLbElementCad}
                        onChange={(v) => updateMicroField(item, 'pricePerLbElementCad', v ?? 0)}
                        unit="$/lb"
                        min={0}
                        step={0.25}
                        hint={
                          base
                            ? `Default: ${formatCurrency(base.pricePerLbElementCad, 2)}/lb element`
                            : undefined
                        }
                      />
                      <NumberInput
                        label="Analysis (elemental %)"
                        value={Math.round(item.analysisFraction * 1000) / 10}
                        onChange={(v) =>
                          updateMicroField(
                            item,
                            'analysisFraction',
                            Math.min(1, Math.max(0, (v ?? 0) / 100)),
                          )
                        }
                        unit="%"
                        min={0}
                        max={100}
                        step={0.5}
                        hint={
                          base
                            ? `Default: ${Math.round(base.analysisFraction * 1000) / 10}%`
                            : undefined
                        }
                      />
                      <NumberInput
                        label="Bulk Density"
                        value={item.bulkDensityKgPerL}
                        onChange={(v) => updateMicroField(item, 'bulkDensityKgPerL', v ?? 0)}
                        unit="kg/L"
                        min={0.01}
                        step={0.01}
                        hint={
                          base ? `Default: ${base.bulkDensityKgPerL} kg/L` : undefined
                        }
                      />
                    </div>
                    {item.notes && <p className="mt-2 text-[11px] text-slate-500">{item.notes}</p>}
                  </ItemCard>
                );
              })}
              <AddCustomSection title="+ Add Custom Item — Micronutrient">
                <AddMicroForm onAdd={addCustomMicro} />
              </AddCustomSection>
            </div>
          )}

          {activeTab === 'fall' && (
            <div className="space-y-3">
              {catalog.fallGranularHerbicides.map((item) => {
                const base = getFallHerbById(BASE_CATALOG, item.id);
                const isCustom = !baseFallIds.has(item.id);
                const isOverridden = overrides.fallHerbicidePrices?.[item.id] !== undefined;
                return (
                  <ItemCard
                    key={item.id}
                    name={item.name}
                    subtitle={`${item.targetWeeds} · bulk density ${item.bulkDensityKgPerL} kg/L · ${item.blueBookHint}`}
                    isCustom={isCustom}
                    isOverridden={isOverridden}
                    sourceUrl={BASE_CATALOG.referenceLinks.albertaBlueBook}
                    onRemove={isCustom ? () => removeCustomFall(item.id) : undefined}
                  >
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <NumberInput
                        label="Price per lb"
                        value={item.defaultPricePerLbCad}
                        onChange={(v) => updateFallPrice(item, v ?? 0)}
                        unit="$/lb"
                        min={0}
                        step={0.05}
                        hint={
                          base
                            ? `Default: ${formatCurrency(base.defaultPricePerLbCad, 2)}/lb`
                            : undefined
                        }
                      />
                    </div>
                    {item.isPlaceholderPrice && (
                      <div className="mt-2">
                        <Badge tone="amber">Placeholder price — confirm local retail quote</Badge>
                      </div>
                    )}
                  </ItemCard>
                );
              })}
              <AddCustomSection title="+ Add Custom Item — Fall Granular Herbicide">
                <AddFallHerbicideForm onAdd={addCustomFall} />
              </AddCustomSection>
            </div>
          )}

          {activeTab === 'pasture' && (
            <div className="space-y-3">
              {catalog.pastureHerbicides.map((item) => {
                const base = getPastureHerbById(BASE_CATALOG, item.id);
                const isCustom = !basePastureIds.has(item.id);
                const isOverridden = overrides.pastureHerbicidePrices?.[item.id] !== undefined;
                const targetLabel =
                  item.targetType === 'woody'
                    ? 'Woody brush'
                    : item.targetType === 'invasive_weed'
                      ? 'Invasive weed'
                      : 'Broad spectrum';
                return (
                  <ItemCard
                    key={item.id}
                    name={item.name}
                    subtitle={`${targetLabel} · ${item.blueBookHint}`}
                    isCustom={isCustom}
                    isOverridden={isOverridden}
                    sourceUrl={BASE_CATALOG.referenceLinks.albertaBlueBook}
                    onRemove={isCustom ? () => removeCustomPasture(item.id) : undefined}
                  >
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <NumberInput
                        label="Price per acre"
                        value={item.pricePerAcCad}
                        onChange={(v) => updatePasturePrice(item, v ?? 0)}
                        unit="$/ac"
                        min={0}
                        step={0.5}
                        hint={
                          base
                            ? `Default: ${formatCurrency(base.pricePerAcCad, 2)}/ac`
                            : undefined
                        }
                      />
                    </div>
                  </ItemCard>
                );
              })}
              <AddCustomSection title="+ Add Custom Item — Pasture Herbicide">
                <AddPastureHerbicideForm onAdd={addCustomPasture} />
              </AddCustomSection>
            </div>
          )}

          {activeTab === 'benchmarks' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">
                      Custom RPAS &amp; Application Benchmarks
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Used as comparison defaults for custom applicators, helicopter, and ground
                      machines. Catalog as of {catalog.asOf}.
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {customCounts.aircraft + customCounts.seeds + customCounts.micros + customCounts.fall + customCounts.pasture}{' '}
                    custom item(s) added
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                  {BENCHMARK_FIELDS.map((field) => {
                    const rawValue =
                      catalog.benchmarkRates[field.key] ??
                      BASE_CATALOG.benchmarkRates[field.key];
                    const isOverridden =
                      overrides.benchmarkRates?.[field.key] !== undefined;
                    return (
                      <NumberInput
                        key={field.key}
                        id={`benchmark-${field.key}`}
                        label={field.label}
                        value={
                          field.isPercent
                            ? Math.round(rawValue * 1000) / 10
                            : rawValue
                        }
                        onChange={(v) =>
                          updateBenchmarkRate(
                            field.key,
                            field.isPercent
                              ? Math.max(0, (v ?? 0) / 100)
                              : Math.max(0, v ?? 0),
                          )
                        }
                        unit={field.unit}
                        min={0}
                        step={field.step}
                        hint={`Default: ${
                          field.isPercent
                            ? `${Math.round(BASE_CATALOG.benchmarkRates[field.key] * 1000) / 10}%`
                            : formatCurrency(BASE_CATALOG.benchmarkRates[field.key], 2)
                        }${isOverridden ? ' · overridden' : ''}`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800">Commodity Prices</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Default crop and forage values used for expected annual benefit calculations.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                  {COMMODITY_FIELDS.map((field) => {
                    const value = catalog.benchmarkRates.commodityPrices[field.key];
                    const defaultValue = BASE_CATALOG.benchmarkRates.commodityPrices[field.key];
                    const isOverridden =
                      overrides.benchmarkRates?.commodityPrices?.[field.key] !== undefined;
                    return (
                      <NumberInput
                        key={field.key}
                        id={`commodity-${field.key}`}
                        label={field.label}
                        value={value}
                        onChange={(v) => updateCommodity(field.key, Math.max(0, v ?? 0))}
                        unit={field.unit}
                        min={0}
                        step={0.25}
                        hint={`Default: ${formatCurrency(defaultValue, 2)}${
                          isOverridden ? ' · overridden' : ''
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800">
                  Custom Items &amp; Reference Links
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Add custom aircraft, seeds, micronutrients, or herbicides from their own tabs.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge tone="neutral">Aircraft: {customCounts.aircraft}</Badge>
                  <Badge tone="neutral">Pasture Seeds: {customCounts.seeds}</Badge>
                  <Badge tone="neutral">Micronutrients: {customCounts.micros}</Badge>
                  <Badge tone="neutral">Fall Herbicides: {customCounts.fall}</Badge>
                  <Badge tone="neutral">Pasture Herbicides: {customCounts.pasture}</Badge>
                </div>
                <div className="mt-3 flex flex-col gap-1.5 text-xs">
                  <a
                    href={catalog.referenceLinks.auav}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 break-all font-medium text-emerald-700 underline hover:text-emerald-900"
                  >
                    AUAV Canadian RPAS pricing — {catalog.referenceLinks.auav}
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                  <a
                    href={catalog.referenceLinks.ufaPastureSeed}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 break-all font-medium text-emerald-700 underline hover:text-emerald-900"
                  >
                    UFA pasture seed pricing — {catalog.referenceLinks.ufaPastureSeed}
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                  <a
                    href={catalog.referenceLinks.speedyDroneOverseeding}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 break-all font-medium text-emerald-700 underline hover:text-emerald-900"
                  >
                    SpeedyDrone pasture overseeding — {catalog.referenceLinks.speedyDroneOverseeding}
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                  <a
                    href={catalog.referenceLinks.albertaBlueBook}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 break-all font-medium text-emerald-700 underline hover:text-emerald-900"
                  >
                    Alberta Blue Book (Crop Protection Guide) — {catalog.referenceLinks.albertaBlueBook}
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3">
          <Button size="sm" variant="danger" onClick={handleResetAll}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset All to Course Defaults
          </Button>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500">
              Edits save automatically to this browser.
            </span>
            <Button size="sm" variant="primary" onClick={closeModal}>
              Done
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
