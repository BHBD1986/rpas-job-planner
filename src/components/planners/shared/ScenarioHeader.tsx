import type { ReactNode } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card } from '../../ui';

export interface ScenarioSummary {
  id: string;
  name: string;
  updatedAt?: string;
}

export interface ScenarioHeaderProps {
  /** Planner title, e.g. "Pasture Overseeding Planner (Planner 1)". */
  title: string;
  subtitle?: string;
  /** Optional badge shown beside the title (e.g. planner number). */
  badge?: ReactNode;
  /** Active field name shown in the subtitle line. */
  fieldName?: string;
  /** Scenarios available for this planner on the active field. */
  scenarios: ReadonlyArray<ScenarioSummary>;
  activeScenarioId: string | null;
  createLabel?: string;
  duplicateLabel?: string;
  onSelect: (scenarioId: string) => void;
  onCreate: () => void;
  onDuplicate: (scenarioId: string) => void;
  onDelete: (scenarioId: string) => void;
  /** Optional extra actions rendered beside the scenario controls. */
  actions?: ReactNode;
}

/**
 * Shared scenario switcher (create / switch / duplicate / delete) used by all four
 * application planners. Purely controlled so SP08 planners can reuse it unchanged.
 */
export function ScenarioHeader({
  title,
  subtitle,
  badge,
  fieldName,
  scenarios,
  activeScenarioId,
  createLabel = 'New Scenario',
  duplicateLabel = 'Duplicate',
  onSelect,
  onCreate,
  onDuplicate,
  onDelete,
  actions,
}: ScenarioHeaderProps) {
  const activeScenario = scenarios.find((scenario) => scenario.id === activeScenarioId) ?? null;

  const handleDelete = () => {
    if (!activeScenario) return;
    const confirmed =
      typeof window === 'undefined' ||
      window.confirm(
        `Delete scenario "${activeScenario.name}"? This cannot be undone.`
      );
    if (confirmed) {
      onDelete(activeScenario.id);
    }
  };

  return (
    <Card
      title={title}
      subtitle={
        fieldName
          ? `${fieldName}${subtitle ? ` · ${subtitle}` : ''}`
          : subtitle
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {badge ?? <Badge tone="emerald">{scenarios.length} scenario{scenarios.length === 1 ? '' : 's'}</Badge>}
          {actions}
        </div>
      }
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs font-medium text-slate-700">Scenario</span>
          <select
            aria-label="Active scenario"
            value={activeScenario?.id ?? ''}
            onChange={(event) => onSelect(event.target.value)}
            disabled={scenarios.length === 0}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
          >
            {scenarios.length === 0 ? (
              <option value="">No scenarios yet</option>
            ) : (
              scenarios.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.name}
                </option>
              ))
            )}
          </select>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="primary" onClick={onCreate}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {createLabel}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => activeScenario && onDuplicate(activeScenario.id)}
            disabled={!activeScenario}
            title="Duplicate the active scenario"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {duplicateLabel}
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={handleDelete}
            disabled={!activeScenario}
            title="Delete the active scenario"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </Button>
        </div>
      </div>
    </Card>
  );
}

export default ScenarioHeader;
