import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { FarmWorkspace } from '../types';

const DB_NAME = 'rpas-job-planner';
const DB_VERSION = 1;
const STORE_NAME = 'workspaces';
const LATEST_KEY = 'latest';

interface RpasPlannerDb extends DBSchema {
  workspaces: {
    key: string;
    value: FarmWorkspace;
  };
}

export interface SaveResult {
  ok: boolean;
  quotaExceeded?: boolean;
  error?: string;
}

let dbPromise: Promise<IDBPDatabase<RpasPlannerDb>> | null = null;

function getDb(): Promise<IDBPDatabase<RpasPlannerDb>> {
  if (!dbPromise) {
    dbPromise = openDB<RpasPlannerDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }
  return dbPromise;
}

export async function loadLatestWorkspace(): Promise<FarmWorkspace | null> {
  try {
    const db = await getDb();
    const record = await db.get(STORE_NAME, LATEST_KEY);
    return record ?? null;
  } catch {
    return null;
  }
}

export async function saveWorkspace(workspace: FarmWorkspace): Promise<SaveResult> {
  try {
    const db = await getDb();
    await db.put(STORE_NAME, workspace, LATEST_KEY);
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    if (isQuota) {
      return {
        ok: false,
        quotaExceeded: true,
        error:
          'Browser storage is full. Save a .json backup and remove large imported overlays or yield files.',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save workspace to browser storage.',
    };
  }
}

export async function clearWorkspace(): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_NAME, LATEST_KEY);
}

/** Test helper: resets cached DB connection when switching fake-indexeddb instances. */
export async function resetDbConnectionForTests(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    db.close();
    dbPromise = null;
  }
}
