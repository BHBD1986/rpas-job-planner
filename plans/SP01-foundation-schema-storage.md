# SP01 — Foundation, TypeScript Schema, IndexedDB Storage & App Shell

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP01` |
| **Title** | Foundation, TypeScript Schema, IndexedDB Storage & App Shell |
| **Recommended Executor** | **Antigravity** (defines locked contracts for all later DeepSeek subplans) |
| **Depends On** | None |
| **Blocks** | `SP02`, `SP03`, `SP04`, `SP05`, `SP06`, `SP07`, `SP08`, `SP09`, `SP10` |
| **Estimated Complexity** | Medium |

---

## 1. Objective & Scope

Scaffold the Vite + React 18 + TypeScript (strict) + Tailwind CSS project inside `rpas-job-planner/`, initialize the **Git repository** with `.gitignore` and baseline commit checkpoint (so every subsequent DeepSeek subplan can be cleanly diff-audited), define **every core TypeScript interface** used across the app (`src/types/*`), implement the **Zustand Unified Farm Workspace store** with **IndexedDB (`idb`) debounced auto-save**, implement **Save/Open `.json` project files** validated with Zod, create the **shared UI primitives** (`src/components/ui/*`), build the clean **App Shell** (navigation, field switcher, unit toggle, save badge, project toolbar), and configure **GitHub Pages CI/CD**.

### Out of Scope
- Do NOT implement real math formulas (`SP03`), real catalog data (`SP02`), Leaflet drawing logic (`SP04`), file importers (`SP05`), planner UIs (`SP07`/`SP08`), or exporters (`SP09`). Stub pages with clean placeholders are sufficient.
- Do NOT add any backend, authentication, login, database server, or AI API integration.

---

## 2. Files to Create / Modify

- `.gitignore` (node_modules, dist, .env, coverage, editor clutter) + `git init` + baseline commit checkpoint
- `package.json`, `tsconfig.json`, `vite.config.ts`, `tailwind.config.js`, `postcss.config.js`, `index.html`
- `.github/workflows/deploy.yml`
- `src/main.tsx`, `src/index.css`, `src/App.tsx`
- `src/types/index.ts` (barrel export)
- `src/types/workspace.ts`
- `src/types/equipment.ts`
- `src/types/catalog.ts`
- `src/types/planners.ts`
- `src/types/layers.ts`
- `src/types/results.ts`
- `src/store/persistence.ts`
- `src/store/projectIO.ts`
- `src/store/useWorkspaceStore.ts`
- `src/components/ui/index.ts`
- `src/components/ui/Card.tsx`
- `src/components/ui/Button.tsx`
- `src/components/ui/Badge.tsx`
- `src/components/ui/NumberInput.tsx`
- `src/components/ui/CalloutBanner.tsx`
- `src/components/layout/AppShell.tsx`
- `src/components/layout/TopBar.tsx`
- `src/components/layout/Sidebar.tsx`
- `src/components/layout/SaveStatusBadge.tsx`

---

## 3. Detailed Technical Specification

### 3.1 `package.json` Dependencies & Scripts
Install:
- **Runtime:** `react`, `react-dom`, `zustand`, `idb`, `zod`, `lucide-react`, `leaflet`, `@geoman-io/leaflet-geoman-free`, `@turf/turf`, `recharts`, `jszip`, `shpjs`, `fast-xml-parser`, `papaparse`
- **Dev:** `typescript`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `postcss`, `autoprefixer`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `@types/react`, `@types/react-dom`, `@types/leaflet`, `@types/papaparse`

Required scripts:
```json
{
  "dev": "vite",
  "build": "vite build",
  "preview": "vite preview",
  "typecheck": "tsc --noEmit",
  "test": "vitest run",
  "test:watch": "vitest"
}
```

### 3.2 `tsconfig.json` & `vite.config.ts`
- Enable `"strict": true`, `"noUncheckedIndexedAccess": true`, `"resolveJsonModule": true`, `"moduleResolution": "bundler"`.
- In `vite.config.ts`, set `base: './'` so the built SPA works on GitHub Pages subpaths (`/<repo>/`), Cloudflare Pages root (`/`), and preview servers without path errors.

### 3.3 Core TypeScript Contracts (`src/types/*`)

1. **`workspace.ts`**
   - `UnitSystem = 'imperial' | 'metric'` (default `'imperial'`).
   - `PlannerType = 'pasture_seed' | 'micronutrient' | 'fall_herbicide' | 'pasture_herbicide'`.
   - `ProvinceCode = 'AB' | 'SK' | 'MB'`.
   - `GeoPolygon = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>`.
   - `Obstacle`: `{ id, name, kind: 'slough' | 'bush' | 'powerline' | 'yard' | 'setback' | 'other', geometry: GeoPolygon, areaAcres: number }`.
   - `ManagementZone`: `{ id, name, color: string, geometry: GeoPolygon, netAreaAcres: number, soilNotes?: string, observedYieldInZone?: number | null, referenceYield?: number | null }`.
   - `StagingPoint`: `{ lat: number, lon: number, label: string }`.
   - `FieldRecord`: `{ id, name, province: ProvinceCode, legalLandDesc?: string, cropOrPastureType: string, boundary: GeoPolygon | null, grossAreaAcres: number, netTreatableAcres: number, obstacles: Obstacle[], zones: ManagementZone[], stagingPoint: StagingPoint | null, layers: ImportedLayer[], scenarios: ScenarioRecord[], createdAt, updatedAt }`.
   - `FarmWorkspace`: `{ schemaVersion: 1, id, farmName, studentName, studentId, termLabel: 'Winter 2027', units: UnitSystem, equipment: EquipmentProfile, catalogOverrides: CatalogOverrides, fields: FieldRecord[], activeFieldId: string | null, activeScenarioId: string | null, updatedAt }`.

2. **`equipment.ts`**
   - `EquipmentMode = 'own' | 'custom_rpas'`.
   - `ApplicationMode = 'spreader' | 'sprayer'`.
   - `AircraftSpec`: `{ id, manufacturer, model, country: string, maxPayloadKg, sprayTankL, spreaderHopperL, spraySwathM, spreadSwathM, spraySpeedMS, spreadSpeedMS, ferrySpeedMS, mtoWeightKg, baseAirframeCad, sprayKitCad, spreaderKitCad, batteryModel, batteryPriceCad, recommendedBatteries, batteryRatedCycles, chargerPriceCad, recommendedGeneratorCad, sourceUrl, asOf }`.
   - `OwnershipParams`: `{ aircraftId, customAircraftOverride?: Partial<AircraftSpec>, includeSprayKit, includeSpreaderKit, batteryCount, batteryPriceOverrideCad?, chargerPriceCad, generatorPriceCad, mixingSystemCad (default 10000), truckTrailerOverrideCad (default 0), totalAnnualFarmAcres (default 1000), usefulLifeYears (default 5), salvageValuePct (default 0.25), interestRate (default 0.07), annualInsuranceCad, annualRepairsFixedCad, annualLicensingSfocCad, annualStorageCad, operatorWagePerHr, genFuelLPerHr, fuelPricePerL, variableMaintPerHr, flightCyclesPerHr, turnaroundMin }`.
   - `CustomRpasParams`: `{ sprayRatePerAc, spreadRatePerAc, seedingRatePerAc, mobilizationFeeCad, minimumJobCad }`.
   - `EquipmentProfile`: `{ mode: EquipmentMode, ownership: OwnershipParams, customRpas: CustomRpasParams }`.

3. **`planners.ts`**
   - `MultiYearEconParams`: `{ horizonYears: number (1–10), discountRate: number (default 0.05), commodityName: string, commodityPricePerUnit: number, commodityUnit: 'bu' | 'ton' | 'AUM' }`.
   - `AlternativeMode = 'do_nothing' | 'helicopter' | 'custom_spin_spreader' | 'custom_floater' | 'custom_valmar'`.
   - `AlternativeParams`: `{ selected: AlternativeMode, applyWholeField: boolean, customRatePerAc: number, mobilizationFeeCad: number, tramplingLossPct: number, cropValuePerAc?: number }`.
   - `PastureSeedZoneConfig`: `{ zoneId, speciesMix: Array<{ speciesId: string, lbPerAc: number }>, expectedForageGainPerYr: number, forageUnit: 'ton' | 'AUM' }`.
   - `MicronutrientZoneConfig`: `{ zoneId, productId: string, elementalRateLbPerAc: number | null, soilTestPpm?: number | null, expectedYieldGainBuPerAc: number | null, yieldGainAutoCalculated: boolean }`.
   - `FallHerbicideZoneConfig`: `{ zoneId, productId: string, productRateLbPerAc: number | null /* starts null for Blue Book lookup */, weedTargetNotes: string, expectedYieldGainBuPerAc: number | null, yieldGainAutoCalculated: boolean }`.
   - `PastureHerbicideZoneConfig`: `{ zoneId, productId: string, productRatePerAc: number | null /* starts null for Blue Book lookup */, waterVolumeGpa: number | null /* starts null for Blue Book lookup */, manualEfficacyOverridePct: number | null, expectedForageGainPerYr: number, forageUnit: 'ton' | 'AUM' }`.
   - `ScenarioRecord`: discriminated union keyed by `plannerType: PlannerType` containing `{ id, fieldId, name, plannerType, econ: MultiYearEconParams, alternative: AlternativeParams, zonesConfig: [...], notes: string, updatedAt }`.

4. **`layers.ts`**
   - `LayerFormat = 'isoxml' | 'shapefile' | 'geojson' | 'kml' | 'csv' | 'image_overlay'`.
   - `LayerRole = 'yield' | 'ndvi' | 'soil' | 'boundary' | 'prescription' | 'reference'`.
   - `ImageOverlayPlacement`: `{ dataUrl: string, centerLat: number, centerLon: number, widthM: number, heightM: number, rotationDeg: number, opacity: number }`.
   - `ImportedLayer`: `{ id, name, format, role, visible, opacity, colorScale?, valueProperty?, valueUnit?, geojson?: GeoJSON.FeatureCollection, imageOverlay?: ImageOverlayPlacement, stats?: { min, max, mean, count }, importedAt }`.

5. **`catalog.ts`** & **`results.ts`**
   - Define structured interfaces for `CatalogData`, `CatalogOverrides`, `OwnershipCostResult`, `BreakEvenPoint`, `FlightResult`, `MultiYearEconResult`, `ComparisonRow`.

### 3.4 Persistence & Project File I/O
- **`persistence.ts`:** Use `idb` (`openDB('rpas-job-planner', 1)`) with object store `'workspaces'`. Debounce saves by **600 ms** on state mutation. Expose `loadLatestWorkspace()`, `saveWorkspace(ws)`, `clearWorkspace()`. Catch `QuotaExceededError` gracefully and surface a warning banner.
- **`projectIO.ts`:** Validate imported `.json` files via **Zod** schema. Support `exportWorkspaceToJson(ws)` (triggers browser download `PA300_<FarmName>_<YYYY-MM-DD>.json`) and `importWorkspaceFromJson(file)` (returns typed `{ ok: true, workspace } | { ok: false, error }`).

### 3.5 Shared UI Primitives (`src/components/ui/*`)
Build 5 tiny, well-typed primitives matching the Tailwind palette in [SUPERVISION_PROTOCOL.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SUPERVISION_PROTOCOL.md) so every downstream DeepSeek UI subplan (`SP04`–`SP10`) shares identical styling and safe input handling:
- **`Card.tsx`:** Clean white surface, `border-slate-200`, consistent padding, optional title/subtitle/right action slot.
- **`Button.tsx`:** `primary` (`emerald-600`), `secondary`, `ghost`, `danger` variants with focus rings and disabled states.
- **`Badge.tsx`:** `neutral`, `emerald`, `amber`, `rose`, `sky` status pills.
- **`NumberInput.tsx`:** Safe nullable numeric input (`value: number | null`, `onChange: (value: number | null) => void`, optional `unit` suffix, `min`/`max`/`step`, empty-string maps cleanly to `null` with zero `NaN` leakage — critical for Blue Book inputs!).
- **`CalloutBanner.tsx`:** Standardized `info` (`sky`), `warning` (`amber` — Blue Book/TC/PMRA notes), `danger` (`rose`), and `success` (`emerald`) banners.

### 3.6 App Shell & Navigation
Routes/views controlled by clean state tabs (no server routing issues on GitHub Pages):
1. `Dashboard / Overview` (active farm summary, quick-start CTA, field cards)
2. `Equipment & Ownership` (`SP06`)
3. `Field Map & Data` (`SP04` + `SP05`)
4. `Planners` (tabs for Planners 1, 2, 3, 4 — `SP07` + `SP08`)
5. `Export & Report` (`SP09`)

TopBar includes: App title (`PA 300 RPAS Job Planner`), Field switcher dropdown, Unit toggle (`Imperial ac/lb/GPA` ↔ `Metric ha/kg/L`), **Save `.json`**, **Open `.json`**, **New Project**, **Price Catalog** button, and live **Saved to Browser** badge.

### 3.7 GitHub Pages Workflow (`.github/workflows/deploy.yml`)
- Trigger on push to `main` (and `workflow_dispatch`).
- Node 20 → `npm ci` → `npm run typecheck` → `npm run test` → `npm run build` → upload `dist/` → `actions/deploy-pages@v4`.

### 3.8 Git Baseline Checkpoint
- Run `git init`, ensure `.gitignore` excludes `node_modules/`, `dist/`, `.env*`, and commit `SP01: foundation, schemas, store, shared UI primitives (Antigravity)` so every subsequent `opencode`/DeepSeek subplan can be cleanly diff-audited via `git status` and `git diff`.

---

## 4. Verification & Acceptance Criteria
- [ ] `git status` is clean on a baseline `SP01` commit.
- [ ] Shared primitives in `src/components/ui/*` export cleanly with zero `any`.
- [ ] `npm run typecheck` exits 0 with `strict: true` and `noUncheckedIndexedAccess: true`.
- [ ] `npm run test` exits 0 (includes Zod round-trip tests for `projectIO.ts`).
- [ ] `npm run build` produces `dist/` cleanly with relative `./` asset paths.
- [ ] Editing Farm Name or switching Unit System persists across full page refresh via IndexedDB.
- [ ] Save `.json` → Clear storage / refresh → Open `.json` restores workspace identically.
- [ ] Opening an invalid `.json` shows a clear user-facing error instead of crashing.
