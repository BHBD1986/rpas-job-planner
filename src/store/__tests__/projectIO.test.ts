import { describe, expect, it } from 'vitest';
import { createDefaultWorkspace } from '../defaults';
import {
  buildProjectFilename,
  parseWorkspaceJson,
  serializeWorkspace,
} from '../projectIO';

describe('projectIO & defaults', () => {
  it('initializes default workspace with agreed PA 300 hardware defaults', () => {
    const ws = createDefaultWorkspace();
    expect(ws.schemaVersion).toBe(1);
    expect(ws.termLabel).toBe('Winter 2027');
    expect(ws.units).toBe('imperial');
    expect(ws.equipment.ownership.mixingSystemCad).toBe(10000);
    expect(ws.equipment.ownership.truckTrailerOverrideCad).toBe(0);
    expect(ws.equipment.ownership.totalAnnualFarmAcres).toBe(1000);
    expect(ws.fields).toEqual([]);
  });

  it('round-trips a full workspace through JSON serialization and Zod validation', () => {
    const ws = createDefaultWorkspace();
    ws.farmName = 'Vermilion Test Farm';
    ws.studentName = 'Alex Prairie';
    ws.studentId = 'LC-2027-01';
    ws.units = 'metric';

    const raw = serializeWorkspace(ws);
    const parsed = parseWorkspaceJson(raw);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.workspace.farmName).toBe('Vermilion Test Farm');
      expect(parsed.workspace.studentName).toBe('Alex Prairie');
      expect(parsed.workspace.units).toBe('metric');
      expect(parsed.workspace.equipment.ownership.mixingSystemCad).toBe(10000);
    }
  });

  it('rejects malformed JSON cleanly without throwing', () => {
    const parsed = parseWorkspaceJson('{not valid json');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toMatch(/valid JSON/i);
    }
  });

  it('rejects unsupported schemaVersion cleanly', () => {
    const ws = createDefaultWorkspace();
    const raw = JSON.stringify({ ...ws, schemaVersion: 2 });
    const parsed = parseWorkspaceJson(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toMatch(/schemaVersion/i);
    }
  });

  it('builds safe project filenames', () => {
    const name = buildProjectFilename('Vermilion Creek Farm / North!');
    expect(name).toMatch(/^PA300_Vermilion_Creek_Farm_North_\d{4}-\d{2}-\d{2}\.json$/);
  });
});
