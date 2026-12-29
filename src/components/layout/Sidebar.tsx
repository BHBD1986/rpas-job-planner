import {
  Calculator,
  FileDown,
  LayoutDashboard,
  Map,
  Tractor,
} from 'lucide-react';
import type { AppTab } from '../../types';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface NavItem {
  id: AppTab;
  label: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    subtitle: 'Farm & quick start',
    icon: LayoutDashboard,
  },
  {
    id: 'equipment',
    label: 'Equipment & Ownership',
    subtitle: 'Own vs. custom RPAS',
    icon: Tractor,
  },
  {
    id: 'map',
    label: 'Field Map & Data',
    subtitle: 'DLS, zones & imports',
    icon: Map,
  },
  {
    id: 'planners',
    label: 'Planners (1–4)',
    subtitle: 'Seed, micro & herbicide',
    icon: Calculator,
  },
  {
    id: 'export',
    label: 'Export & Report',
    subtitle: 'DJI .zip & PDF report',
    icon: FileDown,
  },
];

export function Sidebar() {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);

  return (
    <aside className="print:hidden flex w-full flex-row overflow-x-auto border-b border-slate-200 bg-white md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
      <nav aria-label="Main navigation" className="flex flex-1 flex-row gap-1 p-2 md:flex-col md:p-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                isActive
                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="block text-xs font-semibold sm:text-sm">
                  {item.label}
                </span>
                <span className="hidden text-[11px] text-slate-500 md:block">
                  {item.subtitle}
                </span>
              </span>
            </button>
          );
        })}
      </nav>
      <div className="hidden border-t border-slate-100 p-3 text-[11px] text-slate-500 md:block">
        <p className="font-semibold text-slate-700">Lakeland College</p>
        <p>PA 300 Precision Farming</p>
        <p className="mt-1 text-slate-400">Local-first · No install required</p>
      </div>
    </aside>
  );
}
