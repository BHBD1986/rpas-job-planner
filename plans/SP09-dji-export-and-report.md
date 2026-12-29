# SP09 — DJI Agras Prescription Export Bundle & Print/PDF Classroom Report

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP09` |
| **Title** | DJI Agras Prescription Export Bundle & Print/PDF Classroom Report |
| **Recommended Executor** | **Split:** Antigravity (binary WGS84 Shapefile/KML/ZIP exporter) + **DeepSeek V4.1 via `opencode`** (Export View & `@media print` PA 300 PDF Report UI) |
| **Depends On** | `SP07`, `SP08` |
| **Blocks** | `SP10` |
| **Estimated Complexity** | High |

---

## 1. Objective & Scope

Deliver the complete classroom and field-ready output bundle for **all 4 planners**:
1. **DJI Agras Export Bundle (`.zip`)**:
   - **WGS84 Prescription Shapefile** (`.shp`, `.shx`, `.dbf`, `.prj`) with clean numeric rate attributes compatible with **DJI SmartFarm / Agras RC Plus**.
   - **KML Field Boundary & Obstacles** (`boundary_and_obstacles.kml`) for direct field boundary import.
   - **`README_DJI_IMPORT.txt`** step-by-step import guide noting active units (`kg/ha` / `L/ha` metric recommended for DJI controllers, plus Imperial reference) and reminding students that Micronutrient exports contain **granular PRODUCT rate** (not elemental Cu/B rate!).
2. **Formatted Print/PDF PA 300 Classroom Report** (`@media print` layout using browser **Print → Save as PDF**, zero paid PDF services or heavy server dependencies):
   - Lakeland College PA 300 header (Student Name, ID, Farm, Field, DLS/Province, Scenario, Date).
   - Equipment & Ownership Assumptions table (or Custom RPAS rate summary).
   - Embedded Field Map snapshot (showing boundary, obstacles, colored prescription zones, staging pin, scale/legend).
   - Zone Prescription Table (zone acres, product/species mix, elemental & product rates, water volume & efficacy %, cost/ac, total cost).
   - Flight Logistics Summary (loads, limiting factor, total product/water, flight hrs, ferry hrs, job hrs, effective ac/hr).
   - Multi-Year Economics, ROI/NPV/Payback & Alternative Comparison table + charts.
3. **One-click `.json` Project Export** for D2L/Brightspace submission alongside the PDF report.

### Out of Scope
- Do NOT write ISOXML export (only DJI Shapefile + KML + PDF + `.json`).
- Do NOT use external PDF generation servers.

---

## 2. Files to Create / Modify

**Antigravity:**
- `src/gis/exporters/djiShapefileWriter.ts` (pure TS binary IEEE-754 little/big-endian ESRI Polygon Shapefile writer — zero fragile Node polyfill issues!)
- `src/gis/exporters/kmlExporter.ts`
- `src/gis/exporters/djiBundleExporter.ts`
- `src/gis/__tests__/djiShapefileWriter.test.ts` (validates magic bytes `9994`, version `1000`, shape type `5`, DBF header & record byte length, PRJ string, and round-trip re-parse using `shpjs`!)

**DeepSeek V4.1 via `opencode`:**
- `src/components/report/ExportCenterView.tsx`
- `src/components/report/PrintableJobReport.tsx`
- `src/components/report/MapSnapshotSvg.tsx` (crisp vector SVG rendering of boundary + obstacles + zones + staging pin + legend — prints razor-sharp to PDF with ZERO CORS/canvas tainting issues from satellite tiles!)
- Print CSS additions in `src/index.css` (`@media print` page breaks, clean margins, hide app chrome).
- Minimal wiring into `src/components/layout/AppShell.tsx`.

---

## 3. Detailed Technical Specification

### 3.1 Pure TS WGS84 Shapefile Writer (`djiShapefileWriter.ts`)
Why write a focused pure TS Polygon `.shp/.shx/.dbf/.prj` writer (~220 lines) instead of relying on unmaintained `shp-write`? Because `shp-write` has legacy Browserify/Buffer bugs under Vite 5/6 and breaks strict TypeScript.
- **`.shp` (Main file):** Big-endian header (file code `9994`, total length in 16-bit words), little-endian version `1000`, shape type `5` (`Polygon`), exact 2D bounding box `[minX, minY, maxX, maxY]`. Polygon rings enforced as **clockwise outer rings** and **closed** (first vertex == last vertex). Supports `MultiPolygon` cleanly.
- **`.shx` (Index file):** 100-byte header + 8-byte big-endian `(offsetWords, contentLengthWords)` per record.
- **`.dbf` (dBASE III+):** Max 10-char ASCII field names, exact column schema for DJI compatibility:
  - `ZONE_NAME` (`C`, width 32)
  - `AREA_AC` (`N`, width 10, dec 2)
  - `AREA_HA` (`N`, width 10, dec 2)
  - `RATE_KGHA` (`N`, width 10, dec 2) *(for spreaders — **granular product** kg/ha!)*
  - `RATE_LBAC` (`N`, width 10, dec 2)
  - `WATER_LHA` (`N`, width 10, dec 2) *(for Planner 4 sprayer — L/ha)*
  - `WATER_GPA` (`N`, width 10, dec 2)
  - `PRODUCT` (`C`, width 32)
  - `PLANNER` (`C`, width 16)
- **`.prj` (WGS84 EPSG:4326):** Standard ESRI WKT string: `GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]`.
- **Verification:** Round-trip every generated `.zip` back through `shpjs` inside Vitest to *prove* external GIS software (QGIS & DJI SmartFarm) can parse every single byte cleanly!

### 3.2 `kmlExporter.ts` & `djiBundleExporter.ts`
- `kmlExporter.ts`: Exports `<Placemark>` for Field Boundary, each Obstacle (red semi-transparent style), each Management Zone (with rate description), and Staging Pin.
- `djiBundleExporter.ts`: Packages into `DJI_RX_<FieldName>_<ScenarioName>_<YYYY-MM-DD>.zip`:
  - `prescription/rx_map.{shp,shx,dbf,prj}`
  - `boundaries/field_and_obstacles.kml`
  - `README_DJI_IMPORT.txt` (includes active metric/imperial rate attribute name to select on DJI RC Plus / SmartFarm, warning to verify boundary accuracy in-field and follow Transport Canada/PMRA regulations).
- Blocks export (with friendly list of missing items) if field has no zones, or if Blue Book rates/water volumes are still blank in Planners 3/4.

### 3.3 `PrintableJobReport.tsx` & `MapSnapshotSvg.tsx`
- Renders a **crisp SVG field diagram** directly from GeoJSON coordinates (projected locally with equirectangular cosine correction) showing outer boundary, hatched obstacles, labeled colored zones, north arrow, scale bar, and staging pin — **never suffers from blank/CORS-blocked satellite tiles during PDF export!**
- Clean print layout (`@media print` hides sidebar/topbar/buttons, sets `@page { size: letter; margin: 0.5in; }`, avoids splitting tables/charts across page breaks with `break-inside: avoid`).
- Includes student sign-off block: *Course: PA 300 Precision Farming — Winter 2027 — Lakeland College*.

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1) — *Export & Print Report UI Phase*

> Run this **after** Antigravity has written `src/gis/exporters/*`.

```text
You are executing the UI phase of Subplan SP09 (Export Center & Print/PDF Classroom Report) for the PA 300 RPAS Job Planner.
Read plans/SP09-dji-export-and-report.md, src/gis/exporters/djiBundleExporter.ts, src/store/useWorkspaceStore.ts, src/store/projectIO.ts, and src/engine/plannerMath.ts.
Create ONLY these files:
- src/components/report/ExportCenterView.tsx
- src/components/report/PrintableJobReport.tsx
- src/components/report/MapSnapshotSvg.tsx
Add @media print rules to src/index.css and make a minimal edit to src/components/layout/AppShell.tsx to wire ExportCenterView into the 'export' tab.

Do NOT modify any files in src/gis/exporters/ or src/engine/.
Ensure:
- MapSnapshotSvg projects GeoJSON boundary, obstacles, zones, and staging pin to clean crisp SVG with north arrow, scale bar, and legend (zero external tile CORS risk).
- ExportCenterView clearly displays readiness checks (zones exist, Blue Book rates filled, equipment configured) before enabling DJI .zip download.
- Explicit reminder badge when exporting Planner 2 (Micronutrients): "Shapefile contains granular PRODUCT rate (not elemental Cu/B rate)."
- Button triggers window.print() with clean letter-size layout hiding app navigation.
- Include one-click "Download Project (.json)" button for D2L submission.

When done, run: npm run typecheck; npm run test; npm run build
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] `djiShapefileWriter.test.ts` round-trips generated `.zip` through `shpjs` cleanly and verifies `RATE_KGHA`, `RATE_LBAC`, `WATER_LHA`, `AREA_AC`, and `ZONE_NAME`.
- [ ] Opening the exported `rx_map.shp` in QGIS (or verifying with `shpjs`) places the polygons in exact WGS84 coordinates over the Alberta/SK/MB field.
- [ ] Clicking **Print / Save as PDF** in Chrome/Edge produces a clean multi-page Letter PDF with vector map, tables, charts, and zero overlapping text or hidden sidebar artifacts.
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
