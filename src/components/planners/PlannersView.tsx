import { useState } from 'react';
import { Droplets, FlaskConical, Leaf, Wheat } from 'lucide-react';
import { Badge, CalloutBanner, Card } from '../ui';
import { PastureSeedPlanner } from './PastureSeedPlanner';
import { PastureHerbicidePlanner } from './PastureHerbicidePlanner';
import { MicronutrientPlanner } from './MicronutrientPlanner';
import { FallHerbicidePlanner } from './FallHerbicidePlanner';
import type { PlannerType } from '../../types/planners';

type PlannerTab = PlannerType;

interface PlannerTabDef {
  id: PlannerTab;
  number: string;
  label: string;
  shortLabel: string;
  icon: typeof Leaf;
  available: boolean;
}

const PLANNER_TABS: ReadonlyArray<PlannerTabDef> = [
  {
    id: 'pasture_seed',
    number: '1',
    label: 'Pasture Overseeding',
    shortLabel: 'Overseeding',
    icon: Leaf,
    available: true,
  },
  {
    id: 'micronutrient',
    number: '2',
    label: 'Soil Micronutrients',
    shortLabel: 'Micronutrients',
    icon: FlaskConical,
    available: true,
  },
  {
    id: 'fall_herbicide',
    number: '3',
    label: 'Fall Granular Herbicide',
    shortLabel: 'Fall Herbicide',
    icon: Wheat,
    available: true,
  },
  {
    id: 'pasture_herbicide',
    number: '4',
    label: 'Pasture Herbicide',
    shortLabel: 'Pasture Herbicide',
    icon: Droplets,
    available: true,
  },
];

interface PlannerPlaceholder {
  title: string;
  subtitle: string;
  description: string;
  bullets: ReadonlyArray<string>;
}

/**
 * Clean placeholders for Planners 2 & 3. SP08 replaces these two branches with the
 * real <MicronutrientPlanner /> and <FallHerbicidePlanner /> components; the shared
 * ScenarioHeader / FlightLogisticsCard / EconomicsSummaryPanel / ComparisonTable
 * components are already prop-driven and ready to reuse.
 */
const PLANNER_PLACEHOLDERS: Partial<Record<PlannerTab, PlannerPlaceholder>> = {
  micronutrient: {
    title: 'Planner 2 — Soil Micronutrients (Spreader)',
    subtitle: 'Cu 5% / B 10% variable-rate micronutrient trial zones',
    description:
      'This tab is reserved for Subplan SP08. It will convert active elemental rates into granular product weight with convertElementalToProduct() before Spreader flight physics, then compare spot-zone vs whole-field ground options.',
    bullets: [
      'Ruffin Tuff Cu 5% and AMP Boron 10 catalog presets with editable analysis and price',
      'Elemental rate → granular product rate conversion before computeMicronutrientScenario()',
      'Spot-zone vs whole-field comparison with mobilization fee and trampling loss',
    ],
  },
  fall_herbicide: {
    title: 'Planner 3 — Fall Applied Granular Herbicide (Spreader)',
    subtitle: 'Avadex / Edge / Fortress MicroActiv ahead of heavy harrows',
    description:
      'This tab is reserved for Subplan SP08. It will host the fall granular herbicide planner with blank Alberta Blue Book rate inputs, Spreader flight physics, and crop ground-rig comparison using the shared planner components.',
    bullets: [
      'Blank Blue Book rate inputs with amber lookup prompts (never NaN)',
      'computeFallHerbicideScenario() product-weight flight loads and costs',
      'Shared economics panel, comparison table, and multi-year NPV/ROI',
    ],
  },
};

function PlannerPlaceholderCard({ placeholder }: { placeholder: PlannerPlaceholder }) {
  return (
    <Card
      title={placeholder.title}
      subtitle={placeholder.subtitle}
      actions={<Badge tone="amber">SP08</Badge>}
    >
      <CalloutBanner tone="info" title="Placeholder tab — plugs in with SP08">
        {placeholder.description}
      </CalloutBanner>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-600">
        {placeholder.bullets.map((bullet) => (
          <li key={bullet}>{bullet}</li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Tab container hosting Planners 1–4. Spans all four planner workflows without
 * moving shared planner components; SP08 only needs to replace the two placeholder
 * branches for Planners 2 & 3.
 */
export function PlannersView() {
  const [activePlanner, setActivePlanner] = useState<PlannerTab>('pasture_seed');

  const placeholder = PLANNER_PLACEHOLDERS[activePlanner];

  return (
    <div className="space-y-4">
      <Card
        title="Application Planners (1–4)"
        subtitle="Pasture Overseeding, Soil Micronutrients, Fall Granular Herbicide, and Pasture Herbicide — all powered by the shared engine and live equipment profile."
        actions={<Badge tone="emerald">SP07 + SP08</Badge>}
        bodyClassName="p-3"
      >
        <div
          role="tablist"
          aria-label="Application planners"
          className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {PLANNER_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activePlanner === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`planner-tab-${tab.id}`}
                aria-selected={isActive}
                aria-controls={`planner-panel-${tab.id}`}
                onClick={() => setActivePlanner(tab.id)}
                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                  isActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isActive
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {tab.number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-semibold">{tab.label}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                    {tab.available ? tab.shortLabel : `${tab.shortLabel} · SP08 placeholder`}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <div
        role="tabpanel"
        id={`planner-panel-${activePlanner}`}
        aria-labelledby={`planner-tab-${activePlanner}`}
        className="space-y-4"
      >
        {activePlanner === 'pasture_seed' ? (
          <PastureSeedPlanner />
        ) : activePlanner === 'micronutrient' ? (
          <MicronutrientPlanner />
        ) : activePlanner === 'fall_herbicide' ? (
          <FallHerbicidePlanner />
        ) : activePlanner === 'pasture_herbicide' ? (
          <PastureHerbicidePlanner />
        ) : placeholder ? (
          <PlannerPlaceholderCard placeholder={placeholder} />
        ) : null}
      </div>
    </div>
  );
}

export default PlannersView;
