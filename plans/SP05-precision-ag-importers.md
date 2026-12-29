# SP05 — Precision Ag Data Importers & Yield-Gap Auto-Calculator

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP05` |
| **Title** | Precision Ag Data Importers & Yield-Gap Auto-Calculator |
| **Recommended Executor** | **Split:** Antigravity (ISOXML/SHP/KML/CSV parsers & `yieldGap.ts`) + **DeepSeek V4.1 via `opencode`** (Import Wizard, Layer Panel & PNG/JPG Image Aligner UI) |
| **Depends On** | `SP04` |
| **Blocks** | `SP08` (yield-gap auto-calc used in Planners 2 & 3; overlays useful in all 4) |
| **Estimated Complexity** | High |

---

## 1. Objective & Scope

Enable students to bring their **own real field data** into the browser with zero server uploads:
- **ISOXML (`TASKDATA.XML` or `.zip` containing `TASKDATA/`)**: `PFD` (fields), `PLN` (polygons/boundaries/obstacles), `GRD` (grid prescriptions + binary grid if present), `TLG` (time-log yield/rate points from binary `.bin` + `.xml` descriptor).
- **Shapefile (`.zip`)** via `shpjs`.
- **GeoJSON (`.geojson`/`.json`)**.
- **KML / KMZ** (via `jszip` + `fast-xml-parser`).
- **CSV** (lat/lon yield or soil-test points via `papaparse` with column picker).
- **PNG / JPG Image Overlay** (FieldView / John Deere Ops Center / QGIS screenshot with drag/scale/rotate/opacity calibration — stored as compressed data URL in IndexedDB).
- **Spatial Yield-Gap Auto-Calculator** (`yieldGap.ts`): given a quantitative yield point/polygon layer and a drawn management zone, automatically computes **avg yield inside zone** vs. **avg yield in a surrounding healthy reference ring** (e.g., 30 m–120 m buffer clipped to field boundary, excluding other zones/obstacles) and exposes the resulting yield gap (`bu/ac` or `t/ac`).

### Out of Scope
- Do NOT implement server-side parsing or cloud uploads.
- Do NOT export ISOXML (only DJI Shapefile + KML export in `SP09`).

---

## 2. Files to Create / Modify

**Antigravity:**
- `src/gis/importers/isoxmlParser.ts`
- `src/gis/importers/shapefileImporter.ts`
- `src/gis/importers/kmlImporter.ts`
- `src/gis/importers/geojsonImporter.ts`
- `src/gis/importers/csvImporter.ts`
- `src/gis/importers/imageOverlayHelper.ts`
- `src/gis/yieldGap.ts`
- `src/gis/__tests__/isoxmlParser.test.ts`
- `src/gis/__tests__/yieldGap.test.ts`

**DeepSeek V4.1 via `opencode`:**
- `src/components/import/ImportWizardModal.tsx`
- `src/components/map/LayerPanel.tsx`
- `src/components/map/ImageOverlayAligner.tsx`
- `src/components/map/OverlayCanvasLayer.tsx` (renders vector heat-colored points, polygons & rotatable image overlays on Leaflet)

---

## 3. Detailed Technical Specification

### 3.1 ISOXML Parser (`isoxmlParser.ts`) — ISO 11783-10
Accepts either a standalone `TASKDATA.XML` or a `.zip` archive (case-insensitive search for `TASKDATA.XML` inside `TASKDATA/` or root).
- **`PFD` (Partfield) & `PLN` (Polygon) / `LSG` (LineString) / `PNT` (Point):**
  - Extract WGS84 `[lon, lat]` coordinates (`PNT/@D` = latitude, `PNT/@C` = longitude).
  - Map `PLN/@A` types: `1` = Outer boundary, `2` = Interior/obstacle, `3..6` = Headland/guidance/treatment zone.
  - Attach `PFD/@C` name and `PFD/@D` area (`m²` → acres).
- **`GRD` (Grid Prescription):**
  - Parse origin (`A`, `B`), cell size (`C`, `D` lat/lon deg), cols/rows (`E`, `F`), grid type (`I`: `1` = single uint32/cell, `2` = process data vars). If corresponding `GRDxxxxx.BIN` exists in `.zip`, decode little-endian values into GeoJSON grid centroids/cells (downsample safely if >10,000 cells so Leaflet stays snappy!).
- **`TLG` (Time Log Yield / Rate Points):**
  - Read `TLGxxxxx.XML` descriptor to find position (`A`=lat, `B`=lon, scaled `1e-7`), plus any `DLV` entries with DDI codes (e.g., yield mass/area `004C`/`0050`/`0056`, moisture `0063`, rate `0001`/`0006`).
  - Read paired `TLGxxxxx.BIN` little-endian records per descriptor byte lengths; auto-downsample cleanly if >15,000 points for smooth browser rendering (while keeping full sample for yield-gap math up to 50,000 points).
- Return a structured summary `{ layers: ImportedLayer[], boundaryCandidates: GeoPolygon[], obstacleCandidates: GeoPolygon[], warnings: string[] }`.

### 3.2 Other Importers
- **`shapefileImporter.ts`:** Wraps `shpjs(arrayBuffer)`. Warns if `.prj` appears to be non-WGS84 or missing (note `shpjs` reprojects common UTM/NAD83 projections automatically when `.prj` is included!). Returns attribute property names so the student chooses which column holds Yield / NDVI / Soil ppm.
- **`kmlImporter.ts`:** Handles `.kml` text or `.kmz` zip (extracting `doc.kml`). Parses `<Polygon>` and `<Point>` coordinates.
- **`geojsonImporter.ts`:** Validates GeoJSON, flattens `GeometryCollection` if needed, filters invalid coordinates.
- **`csvImporter.ts`:** Uses `papaparse`, auto-detects lat/lon headers (`lat`/`latitude`/`y`, `lon`/`lng`/`longitude`/`x`), exposes column list for value mapping (yield, NDVI, Cu ppm, B ppm, etc.).
- **`imageOverlayHelper.ts`:** Resizes oversized PNG/JPG uploads (>1600 px wide) via offscreen `<canvas>` to keep IndexedDB lean (~200–500 KB per screenshot); initializes placement centered on the active field boundary.

### 3.3 Yield-Gap Auto-Calculator (`yieldGap.ts`)
- `computeZoneYieldGap(zone, boundary, otherZones, yieldLayer, bufferInnerM = 15, bufferOuterM = 90)`:
  - Collects numeric values from `yieldLayer.geojson` points inside `zone.geometry` → `inZoneMean`, `inZoneCount`.
  - Builds reference ring: `turf.difference(turf.buffer(zone, bufferOuterM), turf.buffer(zone, bufferInnerM))`, clipped to `boundary` and subtracting `otherZones`.
  - Collects numeric values inside reference ring → `referenceMean`, `referenceCount`.
  - `yieldGap = Math.max(0, referenceMean - inZoneMean)` (also returns signed delta so user sees if zone actually out-yielded surroundings).
  - Returns confidence flag (`low` if `<5` points in either set).

### 3.4 UI Components (DeepSeek)
- **`ImportWizardModal.tsx`:** Drag-and-drop file picker accepting `.zip`, `.xml`, `.geojson`, `.json`, `.kml`, `.kmz`, `.csv`, `.png`, `.jpg`, `.jpeg`. Step 1: Parse & preview detected format/feature count/warnings. Step 2: Assign layer role (`yield` / `ndvi` / `soil` / `boundary` / `prescription` / `reference`), pick attribute column (for vector/CSV), or optionally import ISOXML/SHP polygons directly as Field Boundary or Obstacles.
- **`LayerPanel.tsx`:** Collapsible right/left drawer listing imported layers with visibility toggle, opacity slider, color-ramp legend (Red-Yellow-Green for Yield/NDVI, Blue-Orange for Soil), delete button, and "Re-align Image" button for image overlays.
- **`ImageOverlayAligner.tsx`:** Sliders for Center N/S & E/W nudge (meters), Width/Height scale (m), Rotation (°), Opacity (%), and Lock Position toggle.

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1) — *Import UI Phase*

> Run this **after** Antigravity has written `src/gis/importers/*` and `src/gis/yieldGap.ts`.

```text
You are executing the UI phase of Subplan SP05 (Import Wizard, Layer Panel & Image Overlay Aligner) for the PA 300 RPAS Job Planner.
Read plans/SP05-precision-ag-importers.md, src/types/layers.ts, src/gis/importers/*, src/gis/yieldGap.ts, and src/components/map/MapView.tsx.
Create ONLY these files:
- src/components/import/ImportWizardModal.tsx
- src/components/map/LayerPanel.tsx
- src/components/map/ImageOverlayAligner.tsx
- src/components/map/OverlayCanvasLayer.tsx
Make minimal edits to MapView.tsx and FieldMap.tsx to mount the Import button, LayerPanel, ImageOverlayAligner, and OverlayCanvasLayer.

Do NOT modify any parser files in src/gis/importers/ or src/gis/yieldGap.ts.
Ensure:
- Clear progress/error feedback for malformed or unsupported files.
- Color-ramp legend (Red -> Yellow -> Green) rendered for numeric yield/NDVI layers.
- Performance: render large point layers (>1000 points) using Leaflet L.canvas() renderer (preferCanvas / circleMarker) so the map stays 60fps.
- Image overlay supports live opacity, scale, rotation, and nudge controls persisted to IndexedDB.

When done, run: npm run typecheck; npm run test; npm run build
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] `isoxmlParser.test.ts` parses a minimal fixture `TASKDATA.XML` containing `PFD` + `PLN` boundary + obstacle and extracts valid WGS84 polygons.
- [ ] `yieldGap.test.ts` computes exact expected gap between low-yield zone points and surrounding healthy buffer points.
- [ ] Importing CSV yield points, GeoJSON polygons, and a PNG screenshot all render cleanly on top of the active field and survive page reload.
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
