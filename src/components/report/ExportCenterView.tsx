import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileDown,
  FileJson,
  Info,
  Printer,
  XCircle,
} from 'lucide-react';
import { Badge, Button, CalloutBanner, Card } from '../ui';
import { PrintableJobReport, PLANNER_META } from './PrintableJobReport';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { exportWorkspaceToJson } from '../../store/projectIO';
import { getAircraftById, getEffectiveCatalog } from '../../data/catalogHelpers';
import { computeScenario } from '../../engine/plannerMath';
import { formatArea, formatCurrency } from '../../engine/units';
import { calcAverageFerryDistanceM } from '../../gis/geometryOps';
import {
  checkExportReadiness,
  downloadDjiExportBundle,
} from '../../gis/exporters/djiBundleExporter';
import type { ScenarioCalculationResult } from '../../types/results';
import type { ScenarioRecord } from '../../types/planners';

interface ChecklistItem {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

interface StatusMessage {
  tone: 'success' | 'danger';
  title: string;
  message: string;
}

const SELECT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-slate-50 disabled:text-slate-400';

function plannerLabel(scenario: ScenarioRecord): string {
  const meta = PLANNER_META[scenario.plannerType];
  return `Planner ${meta.number} — ${meta.short}`;
}

/**
 * SP09 Export Center: field & scenario selection, export readiness checklist,
 * DJI Agras bundle (.zip) download, project .json download, and the on-screen
 * preview of the Letter-size PA 300 printable report.
 */
export function ExportCenterView() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);

  const initialFieldId = workspace.activeFieldId ?? workspace.fields[0]?.id ?? '';
  const initialField = workspace.fields.find((f) => f.id === initialFieldId) ?? null;
  const initialScenario =
    initialField?.scenarios.find((s) => s.id === workspace.activeScenarioId) ??
    initialField?.scenarios[0] ??
    null;

  const [selectedFieldId, setSelectedFieldId] = useState<string>(initialFieldId);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    initialScenario?.id ?? '',
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StatusMessage | null>(null);

  const field = useMemo(
    () => workspace.fields.find((f) => f.id === selectedFieldId) ?? null,
    [workspace.fields, selectedFieldId],
  );

  const scenario = useMemo(() => {
    if (!field) return null;
    return field.scenarios.find((s) => s.id === selectedScenarioId) ?? field.scenarios[0] ?? null;
  }, [field, selectedScenarioId]);

  const catalog = useMemo(
    () => getEffectiveCatalog(workspace.catalogOverrides ?? {}),
    [workspace.catalogOverrides],
  );

  const avgFerryDistM = useMemo(() => {
    if (!field || !field.stagingPoint) return 200;
    const targetGeoms =
      field.zones.length > 0
        ? field.zones.map((zone) => zone.geometry)
        : field.boundary
          ? [field.boundary]
          : [];
    if (targetGeoms.length === 0) return 200;
    try {
      return calcAverageFerryDistanceM(field.stagingPoint, targetGeoms);
    } catch {
      return 200;
    }
  }, [field]);

  const calc = useMemo<ScenarioCalculationResult | null>(() => {
    if (!field || !scenario || field.zones.length === 0) return null;
    try {
      return computeScenario(scenario, field, workspace.equipment, catalog, avgFerryDistM);
    } catch {
      return null;
    }
  }, [field, scenario, workspace.equipment, catalog, avgFerryDistM]);

  const readiness = useMemo(
    () => checkExportReadiness(field, scenario, calc),
    [field, scenario, calc],
  );

  const equipmentCheck = useMemo(() => {
    const { mode, ownership, customRpas } = workspace.equipment;
    if (mode === 'custom_rpas') {
      const rate =
        scenario?.plannerType === 'pasture_seed'
          ? customRpas.seedingRatePerAc
          : scenario?.plannerType === 'pasture_herbicide'
            ? customRpas.sprayRatePerAc
            : customRpas.spreadRatePerAc;
      const ok = Number.isFinite(rate) && rate > 0;
      return {
        ok,
        detail: ok
          ? `Custom RPAS rate ${formatCurrency(rate, 2)}/ac · mobilization ${formatCurrency(
              customRpas.mobilizationFeeCad,
              0,
            )} · minimum job ${formatCurrency(customRpas.minimumJobCad, 0)}`
          : 'Enter a positive Custom RPAS application rate on the Equipment & Ownership tab.',
      };
    }

    const aircraft =
      getAircraftById(catalog, ownership.aircraftId) ??
      catalog.aircraft.find((a) => a.id === 'dji_t50') ??
      catalog.aircraft[0];
    const problems: string[] = [];
    if (!aircraft) problems.push('select a reference aircraft');
    if (!(ownership.totalAnnualFarmAcres > 0)) problems.push('enter annual farm acres');
    if (!(ownership.usefulLifeYears > 0)) problems.push('enter useful life');
    if (!(ownership.batteryCount > 0)) problems.push('set battery count');

    const ok = problems.length === 0;
    return {
      ok,
      detail:
        ok && aircraft
          ? `Owned ${aircraft.manufacturer} ${aircraft.model} · ${
              ownership.batteryCount
            } batteries · ${ownership.totalAnnualFarmAcres.toLocaleString('en-CA')} ac/yr`
          : `Ownership assumptions need attention: ${problems.join(', ')}.`,
    };
  }, [workspace.equipment, scenario, catalog]);

  const isMicronutrient = scenario?.plannerType === 'micronutrient';
  const canExportBundle = readiness.ready && equipmentCheck.ok && !busy;

  const checklist: ChecklistItem[] = [
    {
      id: 'field',
      label: 'Field selected',
      ok: Boolean(field),
      detail: field
        ? `${field.name} · ${field.province}${
            field.legalLandDesc ? ` · ${field.legalLandDesc}` : ''
          }`
        : 'Select a field below (or create one on the Field Map).',
    },
    {
      id: 'zones',
      label: 'Management zones drawn',
      ok: Boolean(field) && (field?.zones.length ?? 0) > 0,
      detail: !field
        ? 'No field selected.'
        : field.zones.length > 0
          ? `${field.zones.length} zone${field.zones.length === 1 ? '' : 's'} · ${formatArea(
              field.netTreatableAcres,
              workspace.units,
              1,
            )} net treatable`
          : 'Draw at least one management zone on the Field Map.',
    },
    {
      id: 'scenario',
      label: 'Scenario complete — Blue Book rates & water volumes filled',
      ok: Boolean(scenario) && Boolean(calc) && Boolean(calc?.isComplete),
      detail: !scenario
        ? 'Create and configure a scenario in Planners 1–4.'
        : calc?.isComplete
          ? `${scenario.name} · ${formatArea(
              calc.totalTreatedAcres,
              workspace.units,
              1,
            )} treated · product cost ${formatCurrency(calc.totalProductCostCad, 2)}`
          : 'Resolve every blocker listed below in the Planners tab.',
    },
    {
      id: 'equipment',
      label: 'Equipment configured',
      ok: equipmentCheck.ok,
      detail: equipmentCheck.detail,
    },
  ];

  const nonMicroWarnings = readiness.warnings.filter(
    (warning) => !(isMicronutrient && warning.includes('Micronutrient')),
  );

  const handleFieldChange = (nextFieldId: string): void => {
    setSelectedFieldId(nextFieldId);
    const nextField = workspace.fields.find((f) => f.id === nextFieldId) ?? null;
    const nextScenario =
      nextField?.scenarios.find((s) => s.id === workspace.activeScenarioId) ??
      nextField?.scenarios[0] ??
      null;
    setSelectedScenarioId(nextScenario?.id ?? '');
    setStatus(null);
  };

  const handleScenarioChange = (nextScenarioId: string): void => {
    setSelectedScenarioId(nextScenarioId);
    setStatus(null);
  };

  const handleDownloadBundle = async (): Promise<void> => {
    if (!field || !scenario || !calc) return;
    if (!canExportBundle) return;
    setBusy(true);
    setStatus(null);
    try {
      const filename = await downloadDjiExportBundle(
        field,
        scenario,
        calc,
        workspace.units,
      );
      setStatus({
        tone: 'success',
        title: 'DJI Agras bundle downloaded',
        message: `${filename} — includes prescription/rx_map.{shp,shx,dbf,prj}, boundaries/field_and_obstacles.kml and README_DJI_IMPORT.txt.`,
      });
    } catch (error) {
      setStatus({
        tone: 'danger',
        title: 'DJI bundle export failed',
        message:
          error instanceof Error
            ? error.message
            : 'Could not build the DJI export bundle. Check the scenario inputs and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadProject = (): void => {
    try {
      exportWorkspaceToJson(workspace);
      setStatus({
        tone: 'success',
        title: 'Project file downloaded',
        message: `PA300 project .json saved for D2L/Brightspace submission — includes all fields, scenarios, equipment assumptions and catalog overrides.`,
      });
    } catch (error) {
      setStatus({
        tone: 'danger',
        title: 'Project download failed',
        message:
          error instanceof Error ? error.message : 'Could not download the project .json file.',
      });
    }
  };

  const handlePrintReport = (): void => {
    window.print();
  };

  const selectedPlannerMeta = scenario ? PLANNER_META[scenario.plannerType] : null;

  const printButton = (
    <Button variant="primary" onClick={handlePrintReport} title="Print or save as PDF (Letter)">
      <Printer className="h-4 w-4" aria-hidden="true" />
      Print / Save as PDF Report
    </Button>
  );

  let selectorSummary: ReactNode;
  if (!field) {
    selectorSummary = (
      <p className="mt-3 text-xs text-slate-500">
        No field selected. Choose a field above once one exists in your workspace.
      </p>
    );
  } else if (!scenario) {
    selectorSummary = (
      <CalloutBanner tone="warning" className="mt-3" title="No scenario for this field">
        Create a scenario in Planners 1–4 for <strong>{field.name}</strong> to calculate rates,
        flight logistics and economics.
      </CalloutBanner>
    );
  } else {
    selectorSummary = (
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Field
          </div>
          <div className="mt-0.5 text-xs font-semibold text-slate-800">{field.name}</div>
          <div className="text-[11px] text-slate-500">
            {field.cropOrPastureType || 'Crop / pasture not set'} · Gross{' '}
            {formatArea(field.grossAreaAcres, workspace.units, 1)} · Net{' '}
            {formatArea(field.netTreatableAcres, workspace.units, 1)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Scenario
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-800">{scenario.name}</span>
            {selectedPlannerMeta && (
              <Badge tone={isMicronutrient ? 'amber' : 'emerald'}>
                Planner {selectedPlannerMeta.number}
              </Badge>
            )}
          </div>
          <div className="text-[11px] text-slate-500">
            {selectedPlannerMeta?.label ?? 'Unknown planner'} ·{' '}
            {workspace.units === 'metric' ? 'Metric units' : 'Imperial units'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Calculation snapshot
          </div>
          <div className="mt-0.5 text-xs font-semibold text-slate-800">
            {calc
              ? calc.isComplete
                ? `Ready · ${formatArea(calc.totalTreatedAcres, workspace.units, 1)} treated`
                : `${calc.missingReasons.length} input${
                    calc.missingReasons.length === 1 ? '' : 's'
                  } missing`
              : 'Awaiting zones & scenario inputs'}
          </div>
          <div className="text-[11px] text-slate-500">
            {calc
              ? `Product cost ${formatCurrency(calc.totalProductCostCad, 2)} · NPV ${formatCurrency(
                  calc.economicsOwned.npvCad,
                  0,
                )}`
              : 'Zones are required before a calculation can run.'}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ------------------------------------------------------------------ */}
      {/* Interactive controls (hidden in print)                             */}
      {/* ------------------------------------------------------------------ */}
      <div className="space-y-4 print:hidden">
        <Card
          title="Export Center"
          subtitle="Choose a field and scenario, confirm export readiness, then download the DJI Agras bundle, print the PA 300 report, or save the project .json for D2L."
          actions={
            <>
              <Badge tone="sky">SP09</Badge>
              <Badge tone="neutral">
                {workspace.units === 'metric' ? 'Metric (ha/kg/L)' : 'Imperial (ac/lb/GPA)'}
              </Badge>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">Field</span>
              <select
                aria-label="Select field to export"
                value={field?.id ?? ''}
                onChange={(event) => handleFieldChange(event.target.value)}
                className={SELECT_CLASS}
                disabled={workspace.fields.length === 0}
              >
                {workspace.fields.length === 0 ? (
                  <option value="">No fields yet</option>
                ) : (
                  <>
                    {!field && <option value="">Select a field…</option>}
                    {workspace.fields.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.province}) · {item.scenarios.length} scenario
                        {item.scenarios.length === 1 ? '' : 's'}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">Scenario</span>
              <select
                aria-label="Select scenario to export"
                value={scenario?.id ?? ''}
                onChange={(event) => handleScenarioChange(event.target.value)}
                className={SELECT_CLASS}
                disabled={!field || field.scenarios.length === 0}
              >
                {!field || field.scenarios.length === 0 ? (
                  <option value="">No scenarios for this field</option>
                ) : (
                  <>
                    {!scenario && <option value="">Select a scenario…</option>}
                    {field.scenarios.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} — {plannerLabel(item)}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </label>
          </div>

          {selectorSummary}

          {workspace.fields.length === 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setActiveTab('map')}>
                Open Field Map &amp; Data
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setActiveTab('planners')}>
                Open Planners (1–4)
              </Button>
            </div>
          )}

          {field && field.scenarios.length === 0 && (
            <div className="mt-3">
              <Button variant="secondary" size="sm" onClick={() => setActiveTab('planners')}>
                Open Planners (1–4)
              </Button>
            </div>
          )}

          <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span>
              Student name, student ID and farm name are taken from the workspace (Dashboard / Top
              Bar) and appear in the report header. Field, scenario and unit selections are local to
              this Export Center.
            </span>
          </div>
        </Card>

        {/* ---------------------------------------------------------------- */}
        {/* Readiness checklist                                              */}
        {/* ---------------------------------------------------------------- */}
        <Card
          title="Export Readiness Checklist"
          subtitle="The DJI bundle download unlocks only when every required item is complete."
          actions={
            readiness.ready && equipmentCheck.ok ? (
              <Badge tone="emerald">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Ready to export
              </Badge>
            ) : (
              <Badge tone="amber">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Not ready
              </Badge>
            )
          }
        >
          <ul className="space-y-2">
            {checklist.map((item) => (
              <li
                key={item.id}
                className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 ${
                  item.ok
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-rose-200 bg-rose-50/60'
                }`}
              >
                {item.ok ? (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-semibold ${
                      item.ok ? 'text-emerald-900' : 'text-rose-900'
                    }`}
                  >
                    {item.label}
                  </div>
                  <div
                    className={`mt-0.5 text-[11px] leading-snug ${
                      item.ok ? 'text-emerald-800/80' : 'text-rose-800/90'
                    }`}
                  >
                    {item.detail}
                  </div>
                </div>
                <span
                  className={`shrink-0 text-[10px] font-semibold uppercase tracking-wide ${
                    item.ok ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {item.ok ? 'Pass' : 'Blocked'}
                </span>
              </li>
            ))}
          </ul>

          {readiness.blockers.length > 0 && (
            <CalloutBanner
              tone="danger"
              title="Export blockers — fix these before downloading the DJI .zip"
              className="mt-3"
            >
              <ul className="list-disc space-y-0.5 pl-4">
                {readiness.blockers.map((blocker) => (
                  <li key={blocker}>{blocker}</li>
                ))}
              </ul>
            </CalloutBanner>
          )}

          {nonMicroWarnings.map((warning) => (
            <CalloutBanner key={warning} tone="warning" className="mt-3">
              {warning}
            </CalloutBanner>
          ))}

          {isMicronutrient && (
            <div className="mt-3 rounded-lg border-2 border-amber-400 bg-amber-50 px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="amber">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  Planner 2 — Micronutrients
                </Badge>
                <span className="text-xs font-bold text-amber-900">
                  Shapefile contains granular PRODUCT rate, not elemental Cu/B rate.
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-amber-900">
                RATE_KGHA and RATE_LBAC in <code className="font-mono">rx_map.dbf</code> store the
                ACTUAL GRANULAR PRODUCT weight (e.g., Ruffin Tuff Cu 5%: 1 lb Cu = 20 lb product;
                AMP Boron 10: 1 lb B = 10 lb product). Do not enter elemental Cu or B rates into your
                DJI spreader calibration. The printed report shows both elemental and granular
                product rates.
              </p>
            </div>
          )}
        </Card>

        {/* ---------------------------------------------------------------- */}
        {/* Downloads & print                                                */}
        {/* ---------------------------------------------------------------- */}
        <Card
          title="Downloads & Print"
          subtitle="One-click deliverables for DJI SmartFarm / RC Plus, D2L submission, and the PA 300 classroom report."
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              onClick={() => void handleDownloadBundle()}
              disabled={!canExportBundle}
              title={
                canExportBundle
                  ? 'Download the WGS84 shapefile + KML bundle (.zip)'
                  : 'Resolve every checklist blocker to enable the DJI bundle download'
              }
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {busy ? 'Building DJI bundle…' : 'Download DJI Bundle (.zip)'}
            </Button>

            {printButton}

            <Button
              variant="secondary"
              onClick={handleDownloadProject}
              title="Download the complete workspace as a .json project file"
            >
              <FileJson className="h-4 w-4" aria-hidden="true" />
              Download Project (.json)
            </Button>
          </div>

          {!canExportBundle && !busy && (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                DJI bundle export is locked until all readiness checks pass. The PDF report and
                project .json can still be downloaded at any time.
              </span>
            </p>
          )}

          {status && (
            <CalloutBanner
              tone={status.tone === 'success' ? 'success' : 'danger'}
              title={status.title}
              className="mt-3"
            >
              {status.message}
            </CalloutBanner>
          )}

          <div className="mt-4 grid grid-cols-1 gap-2 text-[11px] leading-snug text-slate-600 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                DJI Agras bundle (.zip)
              </div>
              <p className="mt-1">
                <code className="font-mono">prescription/rx_map.{'{shp,shx,dbf,prj}'}</code> (WGS84
                EPSG:4326), <code className="font-mono">boundaries/field_and_obstacles.kml</code>,
                and <code className="font-mono">README_DJI_IMPORT.txt</code> with the metric rate
                column to choose on the RC Plus / SmartFarm.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print / Save as PDF report
              </div>
              <p className="mt-1">
                Letter (8.5 × 11 in), 0.5 in margins, vector field map and tables. In the browser
                print dialog choose <strong>Save as PDF</strong>, paper size <strong>Letter</strong>,
                and enable <strong>Background graphics</strong> for colored zones. Use the preview
                below as a final check.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                Project file (.json)
              </div>
              <p className="mt-1">
                Complete <code className="font-mono">schemaVersion 1</code> workspace backup with
                every field, zone, scenario, equipment assumption and catalog override — submit it
                to D2L/Brightspace alongside the PDF report.
              </p>
            </div>
          </div>

          {isMicronutrient && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                <strong>Micronutrient export reminder:</strong> the DJI shapefile contains the
                granular PRODUCT rate (RATE_KGHA / RATE_LBAC), not the elemental Cu/B rate.
              </span>
            </div>
          )}
        </Card>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Printable report preview (this is the only thing that prints)      */}
      {/* ------------------------------------------------------------------ */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-800">
              PA 300 Classroom Report Preview
            </h2>
            <p className="text-[11px] text-slate-500">
              Letter size (8.5 × 11 in) · prints exactly as shown below without app navigation or
              buttons.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={handlePrintReport}>
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print / Save as PDF Report
          </Button>
        </div>

        <PrintableJobReport
          workspace={workspace}
          field={field}
          scenario={scenario}
          calc={calc}
          catalog={catalog}
        />
      </div>
    </div>
  );
}

export default ExportCenterView;
