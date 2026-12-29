import { create } from 'zustand';
import type {
  AppTab,
  CatalogOverrides,
  CustomRpasParams,
  EquipmentMode,
  FarmWorkspace,
  FieldRecord,
  OwnershipParams,
  ScenarioRecord,
  UnitSystem,
} from '../types';
import { createDefaultWorkspace } from './defaults';
import { clearWorkspace, loadLatestWorkspace, saveWorkspace } from './persistence';
import { parseWorkspaceJson } from './projectIO';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const SAVE_DEBOUNCE_MS = 600;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave(
  getWorkspace: () => FarmWorkspace,
  onStatus: (status: SaveStatus, error: string | null) => void
): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
  }
  onStatus('saving', null);
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    const result = await saveWorkspace(getWorkspace());
    if (result.ok) {
      onStatus('saved', null);
    } else {
      onStatus('error', result.error ?? 'Could not save to browser storage.');
    }
  }, SAVE_DEBOUNCE_MS);
}

interface WorkspaceMetaPatch {
  farmName?: string;
  studentName?: string;
  studentId?: string;
  termLabel?: string;
}

export interface WorkspaceStoreState {
  workspace: FarmWorkspace;
  activeTab: AppTab;
  hydrated: boolean;
  saveStatus: SaveStatus;
  saveError: string | null;
  catalogModalOpen: boolean;

  hydrateFromDb: () => Promise<void>;
  setActiveTab: (tab: AppTab) => void;
  setCatalogModalOpen: (open: boolean) => void;

  updateWorkspaceMeta: (patch: WorkspaceMetaPatch) => void;
  setUnits: (units: UnitSystem) => void;

  setEquipmentMode: (mode: EquipmentMode) => void;
  updateOwnership: (patch: Partial<OwnershipParams>) => void;
  updateCustomRpas: (patch: Partial<CustomRpasParams>) => void;

  updateCatalogOverrides: (overrides: CatalogOverrides) => void;
  resetCatalogOverrides: () => void;

  addField: (field: FieldRecord) => void;
  updateField: (fieldId: string, updater: (field: FieldRecord) => FieldRecord) => void;
  deleteField: (fieldId: string) => void;
  setActiveField: (fieldId: string | null) => void;

  addScenario: (fieldId: string, scenario: ScenarioRecord) => void;
  updateScenario: (
    fieldId: string,
    scenarioId: string,
    updater: (scenario: ScenarioRecord) => ScenarioRecord
  ) => void;
  deleteScenario: (fieldId: string, scenarioId: string) => void;
  setActiveScenario: (scenarioId: string | null) => void;

  loadWorkspace: (workspace: FarmWorkspace) => void;
  resetWorkspace: () => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => {
  const commit = (updater: (prev: FarmWorkspace) => FarmWorkspace): void => {
    set((state) => ({
      workspace: {
        ...updater(state.workspace),
        updatedAt: new Date().toISOString(),
      },
    }));
    if (get().hydrated) {
      scheduleSave(
        () => get().workspace,
        (saveStatus, saveError) => set({ saveStatus, saveError })
      );
    }
  };

  return {
    workspace: createDefaultWorkspace(),
    activeTab: 'dashboard',
    hydrated: false,
    saveStatus: 'idle',
    saveError: null,
    catalogModalOpen: false,

    hydrateFromDb: async () => {
      if (get().hydrated) return;
      const stored = await loadLatestWorkspace();
      if (stored) {
        const validated = parseWorkspaceJson(JSON.stringify(stored));
        if (validated.ok) {
          set({ workspace: validated.workspace, hydrated: true, saveStatus: 'saved', saveError: null });
          return;
        }
      }
      set({ hydrated: true, saveStatus: 'idle', saveError: null });
    },

    setActiveTab: (tab) => set({ activeTab: tab }),
    setCatalogModalOpen: (open) => set({ catalogModalOpen: open }),

    updateWorkspaceMeta: (patch) => commit((ws) => ({ ...ws, ...patch })),
    setUnits: (units) => commit((ws) => ({ ...ws, units })),

    setEquipmentMode: (mode) =>
      commit((ws) => ({
        ...ws,
        equipment: { ...ws.equipment, mode },
      })),

    updateOwnership: (patch) =>
      commit((ws) => ({
        ...ws,
        equipment: {
          ...ws.equipment,
          ownership: { ...ws.equipment.ownership, ...patch },
        },
      })),

    updateCustomRpas: (patch) =>
      commit((ws) => ({
        ...ws,
        equipment: {
          ...ws.equipment,
          customRpas: { ...ws.equipment.customRpas, ...patch },
        },
      })),

    updateCatalogOverrides: (overrides) =>
      commit((ws) => ({ ...ws, catalogOverrides: overrides })),

    resetCatalogOverrides: () => commit((ws) => ({ ...ws, catalogOverrides: {} })),

    addField: (field) =>
      commit((ws) => ({
        ...ws,
        fields: [...ws.fields, field],
        activeFieldId: field.id,
        activeScenarioId: field.scenarios[0]?.id ?? null,
      })),

    updateField: (fieldId, updater) =>
      commit((ws) => ({
        ...ws,
        fields: ws.fields.map((f) =>
          f.id === fieldId ? { ...updater(f), updatedAt: new Date().toISOString() } : f
        ),
      })),

    deleteField: (fieldId) =>
      commit((ws) => {
        const remaining = ws.fields.filter((f) => f.id !== fieldId);
        const nextActiveFieldId =
          ws.activeFieldId === fieldId ? (remaining[0]?.id ?? null) : ws.activeFieldId;
        const nextActiveField = remaining.find((f) => f.id === nextActiveFieldId) ?? null;
        return {
          ...ws,
          fields: remaining,
          activeFieldId: nextActiveFieldId,
          activeScenarioId:
            nextActiveField?.scenarios.some((s) => s.id === ws.activeScenarioId)
              ? ws.activeScenarioId
              : (nextActiveField?.scenarios[0]?.id ?? null),
        };
      }),

    setActiveField: (fieldId) =>
      commit((ws) => {
        const field = ws.fields.find((f) => f.id === fieldId) ?? null;
        return {
          ...ws,
          activeFieldId: field?.id ?? null,
          activeScenarioId: field?.scenarios[0]?.id ?? null,
        };
      }),

    addScenario: (fieldId, scenario) =>
      commit((ws) => ({
        ...ws,
        fields: ws.fields.map((f) =>
          f.id === fieldId
            ? {
                ...f,
                scenarios: [...f.scenarios, scenario],
                updatedAt: new Date().toISOString(),
              }
            : f
        ),
        activeFieldId: fieldId,
        activeScenarioId: scenario.id,
      })),

    updateScenario: (fieldId, scenarioId, updater) =>
      commit((ws) => ({
        ...ws,
        fields: ws.fields.map((f) =>
          f.id === fieldId
            ? {
                ...f,
                scenarios: f.scenarios.map((s) =>
                  s.id === scenarioId
                    ? { ...updater(s), updatedAt: new Date().toISOString() }
                    : s
                ),
                updatedAt: new Date().toISOString(),
              }
            : f
        ),
      })),

    deleteScenario: (fieldId, scenarioId) =>
      commit((ws) => {
        const fields = ws.fields.map((f) =>
          f.id === fieldId
            ? {
                ...f,
                scenarios: f.scenarios.filter((s) => s.id !== scenarioId),
                updatedAt: new Date().toISOString(),
              }
            : f
        );
        const activeField = fields.find((f) => f.id === ws.activeFieldId) ?? null;
        const activeScenarioId =
          ws.activeScenarioId === scenarioId
            ? (activeField?.scenarios[0]?.id ?? null)
            : ws.activeScenarioId;
        return { ...ws, fields, activeScenarioId };
      }),

    setActiveScenario: (scenarioId) => commit((ws) => ({ ...ws, activeScenarioId: scenarioId })),

    loadWorkspace: (workspace) => {
      set({ workspace, hydrated: true });
      scheduleSave(
        () => get().workspace,
        (saveStatus, saveError) => set({ saveStatus, saveError })
      );
    },

    resetWorkspace: async () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      await clearWorkspace();
      set({
        workspace: createDefaultWorkspace(),
        saveStatus: 'idle',
        saveError: null,
        activeTab: 'dashboard',
      });
    },
  };
});
