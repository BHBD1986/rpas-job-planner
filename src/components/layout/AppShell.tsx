import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Badge, Button, CalloutBanner, Card } from '../ui';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { MapView } from '../map/MapView';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

const TAB_PLACEHOLDERS: Record<
  string,
  { title: string; subtitle: string; subplan: string; description: string }
> = {
  dashboard: {
    title: 'Farm Workspace Dashboard',
    subtitle: 'Foundation ready — sample fields and quick-start cards arrive in SP02 & SP10.',
    subplan: 'SP01 Complete',
    description:
      'Edit your farm metadata below to confirm IndexedDB auto-save across browser refreshes, or use Save .json / Open .json in the top bar.',
  },
  equipment: {
    title: 'Equipment & Ownership Workbench',
    subtitle: 'Coming in Subplan SP06',
    subplan: 'SP06',
    description:
      'Configure Canadian RPAS presets (DJI Agras & AUAV), batteries, generator, $10,000 mixing system, and view Break-Even Annual Acres vs. custom applicators.',
  },
  map: {
    title: 'Prairie Field Map & Data Layers',
    subtitle: 'Coming in Subplans SP04 & SP05',
    subplan: 'SP04 + SP05',
    description:
      'Search AB/SK/MB legal land descriptions (ATS/DLS), draw boundaries/obstacles/zones, and import ISOXML, Shapefile, GeoJSON, KML, CSV, or PNG/JPG screenshots.',
  },
  planners: {
    title: 'Application Planners (1–4)',
    subtitle: 'Coming in Subplans SP07 & SP08',
    subplan: 'SP07 + SP08',
    description:
      'Run Pasture Overseeding, Soil Micronutrients (Cu 5% / B 10%), Fall Granular Herbicide, and Pasture Herbicide scenarios with Blue Book lookups and ROI analysis.',
  },
  export: {
    title: 'DJI Agras Export & Print/PDF Report',
    subtitle: 'Coming in Subplan SP09',
    subplan: 'SP09',
    description:
      'Download DJI SmartFarm-ready WGS84 prescription Shapefile bundles (.zip + KML) and print clean Letter-size PA 300 PDF reports.',
  },
};

export function AppShell() {
  const [importError, setImportError] = useState<string | null>(null);
  const hydrateFromDb = useWorkspaceStore((s) => s.hydrateFromDb);
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const workspace = useWorkspaceStore((s) => s.workspace);
  const saveError = useWorkspaceStore((s) => s.saveError);
  const updateWorkspaceMeta = useWorkspaceStore((s) => s.updateWorkspaceMeta);
  const catalogModalOpen = useWorkspaceStore((s) => s.catalogModalOpen);
  const setCatalogModalOpen = useWorkspaceStore((s) => s.setCatalogModalOpen);

  useEffect(() => {
    void hydrateFromDb();
  }, [hydrateFromDb]);

  const placeholder = TAB_PLACEHOLDERS[activeTab] ?? TAB_PLACEHOLDERS.dashboard!;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <TopBar onImportError={setImportError} />

      <div className="flex flex-1 flex-col md:flex-row">
        <Sidebar />

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto flex max-w-6xl flex-col gap-4">
            {importError && (
              <CalloutBanner tone="danger" title="Could not open project file">
                <div className="flex items-start justify-between gap-2">
                  <span>{importError}</span>
                  <button
                    type="button"
                    onClick={() => setImportError(null)}
                    className="rounded p-0.5 hover:bg-rose-100"
                    aria-label="Dismiss error"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </CalloutBanner>
            )}

            {saveError && (
              <CalloutBanner tone="warning" title="Browser auto-save warning">
                {saveError}
              </CalloutBanner>
            )}

            {!hydrated ? (
              <Card>
                <p className="text-sm text-slate-500">Loading workspace from browser storage...</p>
              </Card>
            ) : activeTab === 'map' ? (
              <MapView />
            ) : (
              <Card
                title={placeholder.title}
                subtitle={placeholder.subtitle}
                actions={<Badge tone="emerald">{placeholder.subplan}</Badge>}
              >
                <p className="text-sm text-slate-600">{placeholder.description}</p>

                {activeTab === 'dashboard' && (
                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">Farm Name</span>
                      <input
                        type="text"
                        value={workspace.farmName}
                        onChange={(e) => updateWorkspaceMeta({ farmName: e.target.value })}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                        placeholder="e.g. Vermilion Creek Farm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">Student Name</span>
                      <input
                        type="text"
                        value={workspace.studentName}
                        onChange={(e) => updateWorkspaceMeta({ studentName: e.target.value })}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                        placeholder="Your name"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">Student ID</span>
                      <input
                        type="text"
                        value={workspace.studentId}
                        onChange={(e) => updateWorkspaceMeta({ studentId: e.target.value })}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                        placeholder="Optional ID"
                      />
                    </label>
                  </div>
                )}
              </Card>
            )}
          </div>
        </main>
      </div>

      {catalogModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Price Catalog"
        >
          <Card
            title="Price Catalog Editor"
            subtitle="Full editable catalog arrives in Subplans SP02 & SP06."
            className="w-full max-w-lg"
            actions={
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setCatalogModalOpen(false)}
                aria-label="Close catalog modal"
              >
                <X className="h-4 w-4" />
              </Button>
            }
          >
            <p className="text-sm text-slate-600">
              All course-default Canadian equipment, seed, micronutrient, and herbicide prices
              will be loaded from <code>src/data/catalog.json</code> and editable here.
            </p>
            <div className="mt-4 flex justify-end">
              <Button variant="primary" size="sm" onClick={() => setCatalogModalOpen(false)}>
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
