import { useMemo } from 'react';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Droplets,
  FlaskConical,
  FolderOpen,
  Leaf,
  Map as MapIcon,
  Plane,
  Save,
  Sprout,
  Tractor,
  Wheat,
} from 'lucide-react';
import { Badge, Button, CalloutBanner, Card } from '../ui';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  SAMPLE_DATASETS,
  sampleToFieldRecord,
  type SampleDataset,
} from '../../data/sampleDatasets';
import {
  BASE_CATALOG,
  getAircraftById,
  getEffectiveCatalog,
} from '../../data/catalogHelpers';
import { resolveEffectiveAircraft } from '../../engine/ownershipEngine';
import { formatArea, formatCurrency } from '../../engine/units';

const SAMPLE_CARD_TITLES: Record<string, string> = {
  'sample-vermilion-ab-crop': 'Vermilion AB Crop',
  'sample-lloydminster-sk-pasture': 'Lloydminster SK Pasture',
  'sample-brandon-mb-grain': 'Brandon MB Grain',
};

const SAMPLE_CARD_TAGLINES: Record<string, string> = {
  'sample-vermilion-ab-crop':
    'Quarter-section hard red spring wheat with Cu/B deficiency zones, wild oat patch and synthetic yield points.',
  'sample-lloydminster-sk-pasture':
    'Rolling tame pasture with willow encroachment, invasive weed patch and thin hilltops for frost-seeding clover.',
  'sample-brandon-mb-grain':
    'Manitoba grain rotation field with a sandy ridge deficiency zone, weed patch and shelterbelt setbacks.',
};

interface PlannerTile {
  number: string;
  title: string;
  description: string;
  icon: typeof Leaf;
}

const PLANNER_TILES: ReadonlyArray<PlannerTile> = [
  {
    number: '1',
    title: 'Pasture Overseeding',
    description: 'Multi-species blends, $/ton and $/AUM, helicopter vs. do-nothing.',
    icon: Leaf,
  },
  {
    number: '2',
    title: 'Soil Micronutrients',
    description: 'Cu 5% / B 10% elemental-to-product rates and yield-gap zones.',
    icon: FlaskConical,
  },
  {
    number: '3',
    title: 'Fall Granular Herbicide',
    description: 'Blue Book rate lookup for Avadex, Edge and Fortress MicroActiv.',
    icon: Wheat,
  },
  {
    number: '4',
    title: 'Pasture Herbicide',
    description: 'Reclaim II, Restore II and Grazon XC with water-volume efficacy.',
    icon: Droplets,
  },
];

const INPUT_CLASSES =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200';

function sampleTitle(sample: SampleDataset): string {
  return SAMPLE_CARD_TITLES[sample.id] ?? `${sample.shortName} ${sample.province}`;
}

function sampleTagline(sample: SampleDataset): string {
  return SAMPLE_CARD_TAGLINES[sample.id] ?? sample.description;
}

export function DashboardView() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const addField = useWorkspaceStore((s) => s.addField);
  const setActiveField = useWorkspaceStore((s) => s.setActiveField);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const updateWorkspaceMeta = useWorkspaceStore((s) => s.updateWorkspaceMeta);

  const catalog = useMemo(
    () => getEffectiveCatalog(workspace.catalogOverrides ?? {}),
    [workspace.catalogOverrides]
  );

  const baseAircraft = useMemo(() => {
    const found = getAircraftById(catalog, workspace.equipment.ownership.aircraftId);
    return found ?? catalog.aircraft[0] ?? BASE_CATALOG.aircraft[0]!;
  }, [catalog, workspace.equipment.ownership.aircraftId]);

  const aircraft = useMemo(
    () =>
      resolveEffectiveAircraft(
        baseAircraft,
        workspace.equipment.ownership.customAircraftOverride
      ),
    [baseAircraft, workspace.equipment.ownership.customAircraftOverride]
  );

  const { mode, ownership, customRpas } = workspace.equipment;
  const units = workspace.units;
  const isOwn = mode === 'own';
  const over25Kg = aircraft.mtoWeightKg > 25;
  const loadedSampleIds = new Set(workspace.fields.map((field) => field.id));
  const activeField =
    workspace.fields.find((field) => field.id === workspace.activeFieldId) ?? null;

  const handleLoadSample = (sample: SampleDataset) => {
    const existing = workspace.fields.find((field) => field.id === sample.id);
    if (existing) {
      setActiveField(existing.id);
    } else {
      addField(sampleToFieldRecord(sample));
    }
    setActiveTab('map');
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-hidden border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-sky-50">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="emerald">Lakeland College</Badge>
              <Badge tone="sky">PA 300 Precision Farming</Badge>
              <Badge tone="neutral">{workspace.termLabel || 'Winter 2027'}</Badge>
            </div>
            <h2 className="mt-3 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Welcome to the PA 300 RPAS Job Planner
            </h2>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
              Plan real Alberta, Saskatchewan and Manitoba fields — compare owning an RPAS
              against custom applicators and ground alternatives, build zone prescriptions,
              and export DJI Agras-ready maps and a classroom report. Everything runs in your
              browser: no install, no login, no account.
            </p>
          </div>
          <div className="flex flex-col items-start gap-1.5 rounded-lg border border-emerald-200 bg-white/80 px-3.5 py-2.5 text-xs text-slate-600">
            <span className="flex items-center gap-1.5 font-semibold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Workspace summary
            </span>
            <span>
              <strong className="text-slate-800">{workspace.fields.length}</strong>{' '}
              {workspace.fields.length === 1 ? 'field' : 'fields'} saved in this browser
            </span>
            <span>
              Active field:{' '}
              <strong className="text-slate-800">
                {activeField ? `${activeField.name} (${activeField.province})` : 'none yet'}
              </strong>
            </span>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card
          title="Student & Farm Details"
          subtitle="Your name and farm appear on exported .json files and printed reports."
          actions={<Badge tone="emerald">Auto-saved</Badge>}
          className="lg:col-span-1"
        >
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">Student Name</span>
              <input
                type="text"
                value={workspace.studentName}
                onChange={(e) => updateWorkspaceMeta({ studentName: e.target.value })}
                className={INPUT_CLASSES}
                placeholder="e.g. Jordan Smith"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">Student ID</span>
              <input
                type="text"
                value={workspace.studentId}
                onChange={(e) => updateWorkspaceMeta({ studentId: e.target.value })}
                className={INPUT_CLASSES}
                placeholder="Optional Lakeland student ID"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">Farm Name</span>
              <input
                type="text"
                value={workspace.farmName}
                onChange={(e) => updateWorkspaceMeta({ farmName: e.target.value })}
                className={INPUT_CLASSES}
                placeholder="e.g. Vermilion Creek Farm"
              />
            </label>
          </div>
        </Card>

        <Card
          title="Current Equipment Profile"
          subtitle="Live summary from the Equipment & Ownership workbench."
          actions={
            <Badge tone={isOwn ? 'emerald' : 'sky'}>
              {isOwn ? 'Own RPAS' : 'Custom RPAS Applicator'}
            </Badge>
          }
          className="lg:col-span-2"
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Plane className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <p className="text-base font-semibold text-slate-900">
                    {aircraft.manufacturer} {aircraft.model}
                  </p>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {isOwn
                    ? `Evaluating ownership over ${Math.round(ownership.totalAnnualFarmAcres).toLocaleString('en-CA')} ac/yr — ${formatCurrency(ownership.mixingSystemCad, 0)} mixing system, ${formatCurrency(ownership.truckTrailerOverrideCad, 0)} truck/trailer.`
                    : `Comparing against custom quotes: spray ${formatCurrency(customRpas.sprayRatePerAc, 2)}/ac, spread ${formatCurrency(customRpas.spreadRatePerAc, 2)}/ac, seed ${formatCurrency(customRpas.seedingRatePerAc, 2)}/ac.`}
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setActiveTab('equipment')}>
                <Tractor className="h-3.5 w-3.5" aria-hidden="true" />
                Open Equipment
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                  Max Payload
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-800">
                  {aircraft.maxPayloadKg} kg
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                  Spray Tank
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-800">
                  {aircraft.sprayTankL} L
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                  Spreader Hopper
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-800">
                  {aircraft.spreaderHopperL} L
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                  MTOW
                </p>
                <p
                  className={`mt-0.5 text-sm font-semibold ${
                    over25Kg ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {aircraft.mtoWeightKg} kg
                </p>
              </div>
            </div>

            {over25Kg ? (
              <CalloutBanner tone="warning" title="Transport Canada — over 25 kg MTOW">
                This aircraft exceeds 25 kg MTOW. Advanced operations / SFOC (or applicable
                Level 1 Complex) authorization and compliant pilot credentials apply in
                Canada — factor licensing and insurance into your ownership costs.
              </CalloutBanner>
            ) : (
              <CalloutBanner tone="success" title="Under 25 kg MTOW">
                Basic RPAS operations may apply — still verify pilot certification, site
                survey and all Transport Canada rules before every flight.
              </CalloutBanner>
            )}
          </div>
        </Card>
      </div>

      <section aria-labelledby="sample-fields-heading">
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3
              id="sample-fields-heading"
              className="text-sm font-semibold text-slate-800"
            >
              Prairie Sample Fields — Quick Load
            </h3>
            <p className="text-xs text-slate-500">
              Load a built-in AB, SK or MB field with boundaries, obstacles, zones and
              synthetic yield points, then jump straight to the map.
            </p>
          </div>
          <Badge tone="neutral">3 built-in fields</Badge>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {SAMPLE_DATASETS.map((sample) => {
            const loaded = loadedSampleIds.has(sample.id);
            return (
              <Card key={sample.id} className="flex h-full flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="emerald">{sample.province}</Badge>
                      <span className="text-[11px] font-medium text-slate-500">
                        {sample.legalLandDesc}
                      </span>
                    </div>
                    <h4 className="mt-1.5 text-sm font-semibold text-slate-900">
                      {sampleTitle(sample)}
                    </h4>
                  </div>
                  {loaded && (
                    <Badge tone="sky">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Loaded
                    </Badge>
                  )}
                </div>
                <p className="mt-1.5 flex-1 text-xs leading-relaxed text-slate-600">
                  {sampleTagline(sample)}
                </p>
                <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-md bg-slate-50 px-2 py-1.5">
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">Net</p>
                    <p className="text-xs font-semibold text-emerald-700">
                      {formatArea(sample.netTreatableAcres, units)}
                    </p>
                  </div>
                  <div className="rounded-md bg-slate-50 px-2 py-1.5">
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">Zones</p>
                    <p className="text-xs font-semibold text-slate-800">
                      {sample.zones.length}
                    </p>
                  </div>
                  <div className="rounded-md bg-slate-50 px-2 py-1.5">
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">
                      Obstacles
                    </p>
                    <p className="text-xs font-semibold text-slate-800">
                      {sample.obstacles.length}
                    </p>
                  </div>
                </div>
                <p className="mt-2.5 text-[11px] text-slate-500">
                  {sample.cropOrPastureType}
                </p>
                <Button
                  variant={loaded ? 'secondary' : 'primary'}
                  size="sm"
                  className="mt-3 w-full"
                  onClick={() => handleLoadSample(sample)}
                >
                  {loaded ? (
                    <>
                      <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      Open on Map
                    </>
                  ) : (
                    <>
                      <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                      Load Sample Field
                    </>
                  )}
                </Button>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="planner-launch-heading">
        <div className="mb-2">
          <h3 id="planner-launch-heading" className="text-sm font-semibold text-slate-800">
            Application Planners (1–4)
          </h3>
          <p className="text-xs text-slate-500">
            Pick a planner to size rates, flight loads and economics for your active field.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PLANNER_TILES.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.number}
                type="button"
                onClick={() => setActiveTab('planners')}
                className="group flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-emerald-300 hover:bg-emerald-50/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                    {tile.number}
                  </span>
                  <Icon className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                </div>
                <span className="mt-2.5 text-sm font-semibold text-slate-900">
                  {tile.title}
                </span>
                <span className="mt-1 flex-1 text-xs leading-relaxed text-slate-600">
                  {tile.description}
                </span>
                <span className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 group-hover:text-emerald-900">
                  <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                  Launch planner
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <CalloutBanner
        tone="warning"
        title="Lab computer tip — Save your .json to OneDrive before you leave"
      >
        <p>
          Auto-save keeps your work inside <strong>this browser on this computer only</strong>.
          Before you leave a college lab PC, click{' '}
          <span className="inline-flex items-center gap-1 rounded bg-white/70 px-1 py-0.5 font-semibold">
            <Save className="h-3 w-3" aria-hidden="true" />
            Save .json
          </span>{' '}
          in the top bar and store the file in your OneDrive or student folder.
        </p>
        <p className="mt-1.5">
          On any other lab PC or personal laptop, open the app in Chrome or Edge and click{' '}
          <span className="inline-flex items-center gap-1 rounded bg-white/70 px-1 py-0.5 font-semibold">
            <FolderOpen className="h-3 w-3" aria-hidden="true" />
            Open .json
          </span>{' '}
          to restore every field, overlay, scenario and price override exactly as you left
          it.
        </p>
      </CalloutBanner>
    </div>
  );
}

export default DashboardView;
