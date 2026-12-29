# PA 300 Precision Farming — RPAS Job Planner: Master Grand Plan

> **Course Context:** Lakeland College — Winter 2027, PA 300 Precision Farming  
> **Target Users:** Up to 40+ students working simultaneously on their own field/pasture projects  
> **Hosting Cost:** **$0 / month** (pure client-side static web app, zero install, zero logins, zero runtime API costs)  
> **Source Ideas:** [RPAS Job Planner Initial Ideas.txt](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/RPAS%20Job%20Planner%20Initial%20Ideas.txt)

---

## 1. Executive Summary & Educational Goals

The **RPAS Job Planner** is a browser-based, Western Canadian precision-agriculture planning and economic analysis tool. It enables PA 300 students to model real fields and pastures across **Alberta, Saskatchewan, and Manitoba**, compare **owning an RPAS** against **custom RPAS applicators** and conventional alternatives (**helicopter**, **spin spreader**, **floater**, **Valmar**, or **do-nothing**), build multi-zone prescriptions, and export **DJI Agras-ready** application maps alongside a formatted **Print/PDF classroom report**.

### Pedagogical Design Principles
1. **Real-world machinery economics over back-of-the-envelope math:** Students see how fixed costs (airframe, batteries, generator, \$10,000 mixing system, depreciation, interest, insurance, licensing) dilute across *total annual farm acres*, plus how payload and water volume govern actual flight hours and variable costs.
2. **Guided Blue Book lookup (no spoon-feeding rates):** Product *prices* are pre-loaded and editable, while **application rates** (Planners 3 & 4) and **water volumes** (Planner 4) start **blank** so students must look them up in the Alberta *Blue Book* (Crop Protection Guide).
3. **Precision vs. Blanket comparison:** Localized spot/zone RPAS treatment is contrasted against whole-field broadcast ground applications (with optional mobilization fee and crop-trampling loss) so students discover *when* drones win economically and *when* ground rigs win.
4. **Elemental vs. Product weight awareness:** Micronutrients explicitly separate active elemental rates (e.g., lb actual Cu or B) from granular product weight (5% Cu = 20 lb product per 1 lb Cu; 10% B = 10 lb product per 1 lb B) so spreader payload physics stay honest.
5. **Zero IT friction:** Students open an `https://` link in Chrome or Edge — no downloads, no admin rights, no Windows SmartScreen warnings, no account creation.

---

## 2. Architecture Overview

### Why Pure Client-Side Static SPA?
- **40+ simultaneous users at \$0:** Static HTML/JS/CSS served from a global CDN (**GitHub Pages** primary, **Cloudflare Pages** backup) easily handles thousands of concurrent users with no server throttling, no database sleeping, and no free-tier quota cliff.
- **No installation or permissions:** Runs entirely in the browser tab.
- **Large spatial file resilience:** Browser **IndexedDB** (via `idb`) stores 50–100+ MB per browser cleanly (avoiding the 5 MB `localStorage` limit), which is essential for imported ISOXML yield logs, Shapefiles, and PNG/JPG field image overlays.
- **Lab-to-Laptop portability:** One-click **Save Project (`.json`)** and **Open Project (`.json`)** lets students move work between college lab computers and personal laptops, and submit their project file to D2L/Brightspace.

```mermaid
flowchart TD
    User["Student Browser (Chrome / Edge)"]
    CDN["GitHub Pages / Cloudflare Pages ($0 Static Hosting)"]
    App["React 18 + TypeScript (strict) + Vite + Tailwind CSS"]
    Store["Zustand Store + IndexedDB (idb) Auto-Save"]
    JsonIO["Save / Open .json Project File (Schema v1)"]
    Catalog["src/data/catalog.json (Editable Benchmarks & Prices)"]
    Map["Leaflet + Leaflet-Geoman + Esri World Imagery + Turf.js"]
    Importers["Client-Side Importers: ISOXML / SHP / GeoJSON / KML / CSV / PNG Overlay"]
    Engines["Pure TS Math Engines: Ownership / Flight Physics / Yield-Gap / ROI-NPV"]
    Exporters["Client-Side Exporters: DJI WGS84 SHP.zip + KML + Print/PDF Report"]

    CDN --> App
    User --> App
    App <--> Store
    App <--> JsonIO
    Catalog --> App
    App <--> Map
    Importers --> Map
    Map --> Engines
    Catalog --> Engines
    Engines --> App
    Engines --> Exporters
    Map --> Exporters
```

### Technology Stack

| Layer | Technology | Purpose | Cost / Key Constraint |
| --- | --- | --- | --- |
| Build & UI | Vite + React 18 + TypeScript (`strict: true`) + Tailwind CSS | Fast SPA, strict contracts for DeepSeek V4.1 handoffs | Free, OSS |
| State & Storage | Zustand + `idb` (IndexedDB) | Unified Farm Workspace, 50–100+ MB offline persistence | Free, OSS |
| Mapping & GIS | Leaflet + `@geoman-io/leaflet-geoman-free` + `@turf/turf` | Satellite basemap, polygon drawing, obstacle subtraction, zone clipping, area/buffer math | Free (Esri World Imagery + OSM/Topo) |
| Charts | Recharts | Cost breakdown, Break-Even Acres curve, Water-Volume vs. Efficacy, ROI comparison | Free, OSS |
| Binary / Archive I/O | `jszip`, `shpjs`, `shp-write` (or custom WGS84 SHP writer), `fast-xml-parser`, `papaparse` | ISOXML (`TASKDATA.XML`/`.zip`), SHP `.zip`, KML/KMZ, CSV, DJI `.zip` export | Free, client-side only |
| Icons & Utilities | `lucide-react`, `zod` (project JSON validation) | Clean UI icons, safe `.json` project import validation | Free, OSS |
| Testing | Vitest + `@testing-library/react` | Strict automated gate for `opencode` / DeepSeek V4.1 | Free, OSS |
| Hosting & CI | GitHub Pages (GitHub Actions) / Cloudflare Pages | Automated deploy on push to `main` | \$0 / month |

> **Basemap Note:** Esri World Imagery tiles (`server.arcgisonline.com`) require no API key for educational/low-volume use, with OSM and OpenTopoMap toggles included as fallback. Ensure attribution text is always visible.

---

## 3. Directory & Module Map

```text
rpas-job-planner/
├── .github/workflows/deploy.yml      # GitHub Pages CI/CD build & deploy
├── index.html
├── package.json
├── tsconfig.json                     # strict: true, noUncheckedIndexedAccess: true
├── vite.config.ts                    # base: './' or '/<repo-name>/' for GH Pages
├── plans/                            # Subplan specs (SP01–SP10)
├── public/
│   └── samples/                      # Optional large sample assets if split out
└── src/
    ├── main.tsx
    ├── App.tsx                       # App shell, navigation, autosave indicator
    ├── types/
    │   ├── workspace.ts              # FarmWorkspace, Field, Zone, Obstacle, Scenario
    │   ├── equipment.ts              # EquipmentProfile, OwnershipParams, CustomRates
    │   ├── catalog.ts                # Catalog types (Aircraft, Seed, Micro, Herbicide)
    │   ├── planners.ts               # Planner 1–4 specific configs & Blue Book fields
    │   ├── layers.ts                 # Imported GIS/ISOXML/ImageOverlay layers
    │   └── results.ts                # FlightResults, OwnershipCostResult, EconomicsResult
    ├── data/
    │   ├── catalog.json              # Single instructor-editable catalog + source URLs + asOf
    │   ├── catalogHelpers.ts         # Merge user overrides over base catalog
    │   └── sampleDatasets.ts         # 3 built-in Prairie sample fields (AB/SK/MB)
    ├── store/
    │   ├── useWorkspaceStore.ts      # Zustand state + actions
    │   ├── persistence.ts            # IndexedDB (idb) debounced autosave + recovery
    │   └── projectIO.ts              # Export/Import versioned .json with Zod validation
    ├── engine/                       # Pure TypeScript — ZERO React/DOM imports
    │   ├── units.ts                  # Imperial <-> Metric conversions
    │   ├── ownershipEngine.ts        # Fixed/Variable $/ac & Break-Even curve
    │   ├── flightPhysicsEngine.ts    # Dual mass/volume limit, ferry, turnaround, ac/hr
    │   ├── economicsEngine.ts        # Multi-year cash flow, Simple Payback, ROI, BCR, NPV
    │   ├── efficacyModel.ts          # Water-volume (GPA) vs. coverage/efficacy curve
    │   ├── plannerMath.ts            # Planner 1–4 rate, cost, product weight & comparison math
    │   └── __tests__/                # Vitest unit tests (100% math coverage target)
    ├── gis/
    │   ├── dlsConverter.ts           # Zero-cost AB/SK/MB ATS/DLS (W1–W6) <-> Lat/Lon
    │   ├── geometryOps.ts            # Obstacle subtraction, zone clipping, acres/ha math
    │   ├── yieldGap.ts               # Spatial yield-gap auto-calc (zone vs. healthy buffer)
    │   ├── importers/
    │   │   ├── isoxmlParser.ts       # TASKDATA.XML / .zip (PFD, PLN, GRD, TLG)
    │   │   ├── shapefileImporter.ts  # .zip SHP -> GeoJSON
    │   │   ├── kmlImporter.ts        # KML / KMZ -> GeoJSON
    │   │   ├── geojsonImporter.ts    # GeoJSON validation & normalization
    │   │   ├── csvImporter.ts        # Lat/Lon yield or soil points -> GeoJSON
    │   │   └── imageOverlayHelper.ts # PNG/JPG bounds, scale, rotate, opacity state
    │   └── exporters/
    │       ├── djiShapefileWriter.ts # Pure TS WGS84 .shp/.shx/.dbf/.prj writer
    │       ├── kmlExporter.ts        # Field boundary & obstacle KML
    │       └── djiBundleExporter.ts  # .zip package + README_DJI_IMPORT.txt
    └── components/
        ├── ui/                       # Shared Card, Button, Badge, NumberInput, CalloutBanner
        ├── layout/                   # Header, Sidebar, Project Toolbar, Unit Toggle, Save Badge
        ├── equipment/                # Ownership vs. Custom Workbench + Recharts
        ├── map/                      # FieldMap, DlsSearchBar, DrawingToolbar, LayerPanel, ImageAligner
        ├── import/                   # ImportWizard modal (ISOXML/SHP/GeoJSON/KML/CSV/PNG)
        ├── planners/
        │   ├── shared/               # ZoneTable, EconomicsPanel, ComparisonBar, YieldGapBadge
        │   ├── PastureSeedPlanner.tsx      # Planner 1
        │   ├── MicronutrientPlanner.tsx    # Planner 2
        │   ├── FallHerbicidePlanner.tsx    # Planner 3
        │   └── PastureHerbicidePlanner.tsx # Planner 4
        ├── report/                   # Print/PDF Job Plan & Economic Report (@media print)
        └── catalog/                  # Price Editor modal & "Reset to Course Defaults"
```

---

## 4. Hybrid Development Workflow (`Antigravity` Supervising `DeepSeek via opencode`)

There is **NO DeepSeek integration inside the running student app**. Instead, **DeepSeek via `opencode run`** is used solely during *development* to keep coding costs minimal while **Antigravity actively supervises, dispatches, audits, and reviews every subplan** using the 5-step Git-checkpoint + diff audit + automated test gate workflow documented in [SUPERVISION_PROTOCOL.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SUPERVISION_PROTOCOL.md).

### Verified Local `opencode` Models & Invocation
- **Primary (authenticated DeepSeek):** `deepseek/deepseek-v4-pro`
- **Fast alternate:** `deepseek/deepseek-flash`
- **Standard command pattern (PowerShell — pipe `"" |` for stdin EOF):**
  ```powershell
  "" | opencode run --model deepseek/deepseek-v4-pro --title "SP0X - <Name>" --auto -f plans/SP0X-*.md "<bounded prompt>"
  ```

### Delegation Matrix

| Category | Assigned To | Why |
| --- | --- | --- |
| Project scaffold, `git init`, strict TS interfaces, shared `src/components/ui/*` primitives, Zustand/IndexedDB design | **Antigravity** | Sets locked contracts & cohesive visual system for every later subplan |
| Binary/spec-sensitive parsers & writers (ISOXML `TLG`/`GRD`, WGS84 `.shp`/`.dbf`, ATS/DLS math, Turf clipping & yield-gap spatial queries) | **Antigravity** | Small coordinate/byte-order bugs silently break DJI controllers |
| Catalog JSON, sample datasets, Vitest test suites | **DeepSeek (`opencode`)** supervised by **Antigravity** | Well-specified, deterministic, verified immediately by `npm run test` + diff audit |
| Equipment Workbench, Recharts charts, Planners 1–4 UIs, Import Wizard UI, Layer Panel, Print/PDF Report views | **DeepSeek (`opencode`)** supervised by **Antigravity** | Clear props/types/UI primitives already exist; fast and free/low-cost in `opencode` |
| Cross-module diff audits, 7 Coherence Invariants check, final classroom QA, deployment | **Antigravity** | Catches contract drift, duplicated math, domain bugs, and unit inconsistencies |

### Supervised Execution Loop (Summary)
1. **Pre-Flight Checkpoint (Antigravity):** Confirm clean `git status`, verify prerequisite contracts are locked.
2. **Bounded Dispatch (`opencode run`):** Run `"" | opencode run --model deepseek/deepseek-v4-pro --auto -f plans/SP0X-*.md ...` with explicit allowed/forbidden file lists.
3. **Automated Gate (Antigravity):** Check `git status --short; git diff --stat` (reject unauthorized edits) and run `npm run typecheck; npm run test; npm run build`.
4. **Coherence & Domain Audit (Antigravity):** Review the full diff against the 7 Coherence Invariants in [SUPERVISION_PROTOCOL.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SUPERVISION_PROTOCOL.md) (contract fidelity, zero duplicated math in UI, PA 300 domain math, unit toggle, shared UI primitives, store/persistence, map hygiene).
5. **Remediate or Sign Off (Antigravity):** Minor nits fixed directly; substantive issues sent back via `opencode run --session <id>` (max 2 retries before Antigravity takes over). Commit cleanly and log in `SUPERVISION_PROTOCOL.md`.

---

## 5. Subplan Dependency Graph & Schedule

```mermaid
flowchart LR
    SP01["SP01: Foundation & Store (AGY)"]
    SP02["SP02: Catalogs & Samples (DS)"]
    SP03["SP03: Calc Engines & Tests (AGY+DS)"]
    SP04["SP04: Prairie Map & DLS (AGY+DS)"]
    SP05["SP05: Data Importers & Yield-Gap (AGY+DS)"]
    SP06["SP06: Equipment Workbench (DS)"]
    SP07["SP07: Pasture Planners 1 & 4 (DS)"]
    SP08["SP08: Crop Planners 2 & 3 (DS)"]
    SP09["SP09: DJI Export & PDF Report (AGY+DS)"]
    SP10["SP10: QA, Polish & Deploy (AGY+DS)"]

    SP01 --> SP02
    SP01 --> SP03
    SP01 --> SP04
    SP02 --> SP06
    SP03 --> SP06
    SP04 --> SP05
    SP02 --> SP07
    SP03 --> SP07
    SP04 --> SP07
    SP02 --> SP08
    SP03 --> SP08
    SP05 --> SP08
    SP06 --> SP07
    SP06 --> SP08
    SP07 --> SP09
    SP08 --> SP09
    SP09 --> SP10
```

| ID | Subplan File | Executor | Depends On | Key Deliverables | Complexity |
| --- | --- | --- | --- | --- | --- |
| **SP01** | [SP01-foundation-schema-storage.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP01-foundation-schema-storage.md) | Antigravity | — | Vite+React+TS+Tailwind scaffold, `src/types/*`, Zustand + IndexedDB, `.json` Save/Open, App Shell, GH Pages workflow | Medium |
| **SP02** | [SP02-catalogs-sample-datasets.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP02-catalogs-sample-datasets.md) | DeepSeek V4.1 | SP01 | `catalog.json` (drones, seeds, micros, herbicides, benchmarks + sources), 3 sample fields, override helpers | Low |
| **SP03** | [SP03-calculation-engines.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP03-calculation-engines.md) | Antigravity (core) + DeepSeek (tests) | SP01 | Pure TS `units`, `ownershipEngine`, `flightPhysicsEngine`, `economicsEngine`, `efficacyModel`, `plannerMath` + full Vitest suite | High |
| **SP04** | [SP04-prairie-map-drawing.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP04-prairie-map-drawing.md) | Antigravity (GIS/DLS) + DeepSeek (UI) | SP01 | Leaflet + Geoman, Esri imagery, AB/SK/MB ATS/DLS converter, Nominatim search, boundary/obstacle/zone/staging drawing | High |
| **SP05** | [SP05-precision-ag-importers.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP05-precision-ag-importers.md) | Antigravity (parsers) + DeepSeek (UI) | SP04 | ISOXML (`TASKDATA.XML`/`.zip`), SHP `.zip`, GeoJSON, KML/KMZ, CSV, PNG/JPG overlay aligner, Turf.js yield-gap auto-calc | High |
| **SP06** | [SP06-equipment-ownership-workbench.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP06-equipment-ownership-workbench.md) | DeepSeek V4.1 | SP02, SP03 | Ownership vs. Custom UI, drone/battery/generator/\$10k mixing builder, Recharts breakdown & Break-Even Acres curve | Medium |
| **SP07** | [SP07-pasture-planners.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP07-pasture-planners.md) | DeepSeek V4.1 | SP02, SP03, SP04, SP06 | Planner 1 (Pasture Overseeding) & Planner 4 (Pasture Herbicide + blank Blue Book + Water-Volume Efficacy curve) | Medium |
| **SP08** | [SP08-crop-planners.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP08-crop-planners.md) | DeepSeek V4.1 | SP02, SP03, SP05, SP06 | Planner 2 (Micronutrients w/ elemental→product math) & Planner 3 (Fall Granular Herbicide w/ blank Blue Book + Spot vs. Whole-Field) | Medium |
| **SP09** | [SP09-dji-export-and-report.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP09-dji-export-and-report.md) | Antigravity (SHP/KML) + DeepSeek (Print UI) | SP07, SP08 | DJI WGS84 Rx Shapefile `.zip` + KML + `README_DJI_IMPORT.txt` for all 4 planners; `@media print` PA 300 PDF Report | High |
| **SP10** | [SP10-qa-polish-deployment.md](file:///c:/Users/kwkip/OneDrive%20-%20Lakeland%20College/Lakeland%20College/Teaching/BAT/Courses/Winter/W2027/PA%20300%20Precision%20Farming/RPAS%20Job%20Planner/plans/SP10-qa-polish-deployment.md) | Antigravity + DeepSeek V4.1 | SP09 | E2E QA across all 4 planners, IndexedDB resilience, mobile/laptop layout polish, GH Pages & Cloudflare Pages deploy docs | Medium |

> **Parallelism Tip:** After `SP01` completes, you can run `SP02` in `opencode` (DeepSeek V4.1) while Antigravity builds `SP03` or `SP04` in parallel. Similarly, `SP07` and `SP08` touch separate planner components and can run back-to-back or in separate branches.

---

## 6. Core Domain Math & Pitfalls Reference

Every subplan must stay 100% consistent with these canonical formulas:

### 6.1 Micronutrient Elemental-to-Product Conversion (Planner 2)
Both seeded micronutrients are quoted on an **actual elemental nutrient** basis:
- **Ruffin Tuff Cu 5%:** `analysisPct = 0.05`, `pricePerLbElement = $16.53 / lb Cu`
  - **1 lb actual Cu = 1 / 0.05 = 20 lb granular product**
  - Equivalent product price = `$16.53 * 0.05 = $0.8265 / lb product`
- **AMP Boron 10:** `analysisPct = 0.10`, `pricePerLbElement = $12.00 / lb B`
  - **1 lb actual B = 1 / 0.10 = 10 lb granular product**
  - Equivalent product price = `$12.00 * 0.10 = $1.20 / lb product`

General formulas:
```text
productRate_lbAc   = elementalRate_lbAc / analysisFraction
productCost_perAc  = elementalRate_lbAc * pricePerLbElement
                   = productRate_lbAc * (pricePerLbElement * analysisFraction)
```
**Critical Pitfall:** Always feed `productRate_lbAc` (NOT `elementalRate_lbAc`) into the **Flight Physics Engine** and **DJI Spreader Prescription Shapefile**!

### 6.2 Pasture Herbicide Default Prices (Planner 4)
- **Reclaim II** (woody brush control): **$58.35 / ac** (note: initial notes had typo `$58.353`)
- **Restore II** (non-woody invasive weeds): **$44.79 / ac**
- **Grazon XC** (woody brush control): **$65.38 / ac**
- Application rate and water volume (GPA or L/ha) start **blank (`null`)** until the student enters values from the Alberta Blue Book.

### 6.3 Full Ag Machinery Ownership Economics
Let `TotalCapEx = Airframe + PayloadKit + (BatteryCount * BatteryPrice) + Charger + Generator + MixingSystem ($10,000 default) + TruckTrailerOverride ($0 default)`.
```text
AnnualDepreciation  = (TotalCapEx - SalvageValue) / UsefulLifeYears
AnnualInterest      = ((TotalCapEx + SalvageValue) / 2) * InterestRate
AnnualFixedTotal    = AnnualDepreciation + AnnualInterest + AnnualInsurance
                    + AnnualRepairsFixed + AnnualRpasLicensingSfoc + AnnualStorage
FixedCost_perAc     = AnnualFixedTotal / TotalAnnualFarmAcres

BatteryCycleReserve_perHr = (BatteryPrice * FlightCyclesPerHr) / BatteryRatedCycles
VariableCost_perHr        = OperatorWage_perHr + (GenFuel_LPerHr * FuelPrice_perL)
                          + BatteryCycleReserve_perHr + VariableMaint_perHr
VariableCost_perAc        = VariableCost_perHr / EffectiveWorkRate_acPerHr

TotalOwned_perAc    = FixedCost_perAc + VariableCost_perAc
BreakEvenAcres      = AnnualFixedTotal / (CustomRate_perAc - VariableCost_perAc)
```
*(If `CustomRate_perAc <= VariableCost_perAc`, Break-Even is flagged as "Never breaks even — variable cost exceeds custom rate".)*

### 6.4 Flight Physics (Dual Mass & Volume Limit)
Liquid (GPA / L/ha) or dry granular (lb/ac / kg/ha) load sizing uses the *tighter* of payload mass and tank/hopper volume:
```text
massLimit_kg        = Aircraft.maxPayload_kg
volLimit_L          = TankOrHopperCapacity_L
effectiveProduct_kg = min(massLimit_kg, volLimit_L * materialDensity_kgPerL)

acresPerLoad        = effectiveProduct_kg / appliedRate_kgPerAc
loadsRequired       = ceil(treatedAcres / acresPerLoad)
sprayTimePerLoad_hr = (acresPerLoad * (4046.856 / swathWidth_m)) / (flightSpeed_mPerS * 3600)
ferryTimePerLoad_hr = (2 * avgFerryDist_m) / (ferrySpeed_mPerS * 3600)
turnaround_hr       = refillAndBatterySwap_min / 60
cycleTime_hr        = sprayTimePerLoad_hr + ferryTimePerLoad_hr + turnaround_hr
effectiveAcPerHr    = acresPerLoad / cycleTime_hr
```
*(For the final partial load, scale `sprayTime` proportionally so total job hours match actual treated acres.)*

### 6.5 Water-Volume vs. Efficacy Curve (Planner 4)
```text
efficacyFactor(gpa) = minEfficacy + (maxEfficacy - minEfficacy) * (1 - exp(-k * (gpa - refMinGpa)))
```
Clamped to `[0, 1]` (or overridden directly when the student checks **Manual Efficacy % Override**). Effective yield gain = `potentialYieldGain * efficacyFactor`.

### 6.6 Multi-Year Economics (1–10 Years)
```text
AnnualBenefit_t     = ZoneYieldGain_t * CommodityPrice   // or ForageGain * $/ton or $/AUM
NPV                 = -InitialTotalCost + Σ (AnnualBenefit_t / (1 + discountRate)^t)  for t = 1..H
ROI_pct             = ((Σ AnnualBenefit_t - InitialTotalCost) / InitialTotalCost) * 100
BCR                 = (PV of Benefits) / InitialTotalCost
SimplePayback_yrs   = InitialTotalCost / AvgAnnualBenefit  (or interpolated cumulative cash flow)
```

### 6.7 Canadian Regulatory Context Callouts (Educational Only)
- **Transport Canada:** RPAS with max takeoff weight > 25 kg (e.g., DJI Agras T40/T50/T100, AUAV A55/A70) generally require a **Special Flight Operations Certificate (SFOC)** or current Level 1 Complex / approved operational framework plus certified pilot credentials.
- **Health Canada PMRA:** Aerial/RPAS pesticide application in Canada requires checking product label compliance (many agricultural herbicides do not yet explicitly list RPAS application on the label — students must verify current PMRA registrations and provincial pesticide applicator licensing).

### 6.8 Canonical Unit Conversions (`src/engine/units.ts`)
- `1 ac = 0.40468564224 ha`
- `1 lb = 0.45359237 kg`
- `1 lb/ac = 1.120851156 kg/ha`
- `1 US gal = 3.785411784 L`
- `1 US GPA (gal/ac) = 9.353956 L/ha`
- `1 ft = 0.3048 m`, `1 mi = 1609.344 m`
- `1 short ton = 2000 lb = 0.90718474 metric tonne`

---

## 7. Instructor Semester Maintenance & Free Hosting

- **Updating Prices Each Winter Semester:** Edit a single file — `src/data/catalog.json` — commit, and push to `main`. GitHub Actions rebuilds and republishes in ~60 seconds.
- **Hosting Options (Both \$0):**
  1. **GitHub Pages (Primary):** Public repo (or GitHub Education Pro private repo) → Settings → Pages → GitHub Actions. URL: `https://<username>.github.io/rpas-job-planner/`.
  2. **Cloudflare Pages (Backup):** Connect GitHub repo, build command `npm run build`, output directory `dist`. Unlimited bandwidth on free tier.
- **Classroom Lab Tip:** Remind students on shared lab computers to click **Save Project (`.json`)** to their OneDrive before logging off so they can reopen it on another PC or submit it for grading.
