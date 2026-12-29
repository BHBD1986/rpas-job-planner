import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDefaultWorkspace } from '../defaults';
import {
  clearWorkspace,
  loadLatestWorkspace,
  resetDbConnectionForTests,
  saveWorkspace,
} from '../persistence';

describe('IndexedDB persistence', () => {
  beforeEach(async () => {
    await resetDbConnectionForTests();
    await clearWorkspace();
  });

  it('returns null when no workspace has been saved', async () => {
    const loaded = await loadLatestWorkspace();
    expect(loaded).toBeNull();
  });

  it('saves, loads, and clears a workspace cleanly', async () => {
    const ws = createDefaultWorkspace();
    ws.farmName = 'Lakeland Research Quarter';

    const saveResult = await saveWorkspace(ws);
    expect(saveResult.ok).toBe(true);

    const loaded = await loadLatestWorkspace();
    expect(loaded).not.toBeNull();
    expect(loaded?.farmName).toBe('Lakeland Research Quarter');
    expect(loaded?.equipment.ownership.mixingSystemCad).toBe(10000);

    await clearWorkspace();
    const afterClear = await loadLatestWorkspace();
    expect(afterClear).toBeNull();
  });
});
