import { useRef, type ChangeEvent } from 'react';
import {
  FolderOpen,
  Plane,
  RotateCcw,
  Save,
  Tag,
} from 'lucide-react';
import { Button } from '../ui';
import { SaveStatusBadge } from './SaveStatusBadge';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { exportWorkspaceToJson, importWorkspaceFromFile } from '../../store/projectIO';

interface TopBarProps {
  onImportError: (message: string | null) => void;
}

export function TopBar({ onImportError }: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workspace = useWorkspaceStore((s) => s.workspace);
  const saveStatus = useWorkspaceStore((s) => s.saveStatus);
  const saveError = useWorkspaceStore((s) => s.saveError);
  const setUnits = useWorkspaceStore((s) => s.setUnits);
  const setActiveField = useWorkspaceStore((s) => s.setActiveField);
  const setCatalogModalOpen = useWorkspaceStore((s) => s.setCatalogModalOpen);
  const loadWorkspace = useWorkspaceStore((s) => s.loadWorkspace);
  const resetWorkspace = useWorkspaceStore((s) => s.resetWorkspace);

  const handleOpenClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const result = await importWorkspaceFromFile(file);
    if (!result.ok) {
      onImportError(result.error);
      return;
    }
    onImportError(null);
    loadWorkspace(result.workspace);
  };

  const handleNewProject = async () => {
    const confirmed = window.confirm(
      'Start a new blank project? This replaces the project currently saved in this browser. Tip: click Save .json first to keep a backup.'
    );
    if (!confirmed) return;
    onImportError(null);
    await resetWorkspace();
  };

  return (
    <header className="print:hidden sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 shadow-sm">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-sm">
          <Plane className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">
            PA 300 RPAS Job Planner
          </h1>
          <p className="truncate text-[11px] text-slate-500">
            {workspace.farmName || 'Untitled Farm'} · {workspace.termLabel}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Active field"
          value={workspace.activeFieldId ?? ''}
          onChange={(e) => setActiveField(e.target.value || null)}
          className="max-w-[180px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
        >
          {workspace.fields.length === 0 ? (
            <option value="">No fields yet</option>
          ) : (
            workspace.fields.map((field) => (
              <option key={field.id} value={field.id}>
                {field.name} ({field.province})
              </option>
            ))
          )}
        </select>

        <div
          role="group"
          aria-label="Measurement units"
          className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-medium"
        >
          <button
            type="button"
            onClick={() => setUnits('imperial')}
            className={`rounded-md px-2.5 py-1 transition-colors ${
              workspace.units === 'imperial'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Imperial (ac/lb/GPA)
          </button>
          <button
            type="button"
            onClick={() => setUnits('metric')}
            className={`rounded-md px-2.5 py-1 transition-colors ${
              workspace.units === 'metric'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Metric (ha/kg/L)
          </button>
        </div>

        <Button
          size="sm"
          variant="secondary"
          onClick={() => setCatalogModalOpen(true)}
          title="View or override course default prices"
        >
          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Price Catalog</span>
        </Button>

        <Button
          size="sm"
          variant="secondary"
          onClick={() => exportWorkspaceToJson(workspace)}
          title="Download project backup (.json)"
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Save .json</span>
        </Button>

        <Button
          size="sm"
          variant="secondary"
          onClick={handleOpenClick}
          title="Open a saved project (.json)"
        >
          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Open .json</span>
        </Button>

        <Button
          size="sm"
          variant="ghost"
          onClick={handleNewProject}
          title="Start a new blank project"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">New</span>
        </Button>

        <SaveStatusBadge status={saveStatus} error={saveError} />

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
    </header>
  );
}
