# SP04 — Prairie Map, ATS/DLS Legal Land Locator & Drawing Tools

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP04` |
| **Title** | Prairie Map, ATS/DLS Legal Land Locator & Drawing Tools |
| **Recommended Executor** | **Split:** Antigravity (GIS core: `dlsConverter.ts`, `geometryOps.ts`) + **DeepSeek V4.1 via `opencode`** (UI: `DlsSearchBar`, `DrawingToolbar`, `FieldSummaryPanel`) |
| **Depends On** | `SP01` |
| **Blocks** | `SP05`, `SP07`, `SP08` |
| **Estimated Complexity** | High |

---

## 1. Objective & Scope

Provide the interactive satellite mapping workspace covering **Alberta, Saskatchewan, and Manitoba**: free **Esri World Imagery** (+ OSM/Topo toggle), zero-cost client-side **ATS/DLS Legal Land Description search** (`QTR/LSD-SEC-TWP-RGE-MER`, W1–W6), **Nominatim town search / Lat-Lon jump**, and **Leaflet-Geoman drawing tools** for outer Field Boundaries, Impassable Areas/Obstacles, Management Zones, and Truck/Staging Launch Pin — with live **Turf.js** net-treatable acreage and average ferry distance calculations.

### Out of Scope
- Do NOT implement file importers (ISOXML/SHP/KML/CSV/PNG overlay) — that is `SP05`.
- Do NOT implement DJI Shapefile export — that is `SP09`.
- Do NOT require any paid Mapbox, Google Maps, or commercial DLS API key.

---

## 2. Files to Create / Modify

**Antigravity:**
- `src/gis/dlsConverter.ts`
- `src/gis/geometryOps.ts`
- `src/gis/__tests__/dlsConverter.test.ts`
- `src/gis/__tests__/geometryOps.test.ts`

**DeepSeek V4.1 via `opencode`:**
- `src/components/map/FieldMap.tsx`
- `src/components/map/DlsSearchBar.tsx`
- `src/components/map/DrawingToolbar.tsx`
- `src/components/map/FieldSummaryPanel.tsx`
- `src/components/map/MapView.tsx` (container combining panels + FieldMap)

---

## 3. Detailed Technical Specification

### 3.1 `src/gis/dlsConverter.ts` (Zero-Cost Client-Side AB/SK/MB Converter)
- Supports standard Dominion Land Survey / Alberta Township System strings (case-insensitive, flexible separators):
  - Quarter sections: `NE-32-50-06-W4`, `SW 14 49 28 W3`, `SE-20-10-19-W1`
  - LSDs: `16-32-50-6-W4`, `LSD 04-12-51-07-W4`
  - Full sections: `32-50-06-W4`
- Uses standard DLS meridian longitudes (W1: `-97.45788°`, W2: `-102°`, W3: `-106°`, W4: `-110°`, W5: `-114°`, W6: `-118°`), 49°N baseline latitude, 6-mile township height (`~9.656 km`), meridian convergence cosine scaling for 6-mile range widths, standard serpentine section numbering (Sec 1 = SE corner, Sec 6 = SW, Sec 7 = SW+1, ..., Sec 36 = NE corner), and LSD 4×4 serpentine grid.
- **Honest Accuracy Disclaimer:** Display a subtle badge `"Approx. DLS grid center (~100–300m survey tolerance) — verify field lines on satellite imagery."` (Since true corner monuments include correction lines and road allowances that aren't bundled as a 500 MB database in a free static app.)
- Returns `{ ok: true, lat, lon, bbox, provinceGuess: 'AB' | 'SK' | 'MB', normalized } | { ok: false, error }`.
- Also include `searchTownNominatim(query)` (free OpenStreetMap Nominatim endpoint, debounced, restricted to Canada `countrycodes=ca`, with graceful offline error handling).

### 3.2 `src/gis/geometryOps.ts` (Turf.js Spatial Math)
- `calcAreaAcres(geom): number` using `turf.area` / `4046.8564224`.
- `recalculateFieldGeometry(field)`:
  1. Computes `grossAreaAcres` from `field.boundary`.
  2. Subtracts every `obstacle.geometry` from `field.boundary` using `turf.difference` → yields `netTreatableGeometry` & `netTreatableAcres`.
  3. Clips every `zone.geometry` to `netTreatableGeometry` using `turf.intersect` → updates `zone.netAreaAcres` accurately (so overlapping sloughs/powerlines inside a drawn zone are never billed or prescribed!).
  4. Handles invalid self-intersecting polygons safely via `turf.buffer(geom, 0)` fallback or `turf.cleanCoords` + try/catch warning.
- `calcAverageFerryDistanceM(stagingPoint, targetGeoms): number` — computes mean distance (meters) from staging pin to polygon centroids (or nearest vertex fallback for complex rings).
- `findPolygonCenter(geom): [number, number]`.

### 3.3 Map Workspace UI (`src/components/map/*`)
- **Basemaps:** Esri World Imagery (default), OpenStreetMap Street, OpenTopoMap (helpful for topography/low spots!). Attribution always shown.
- **Drawing Modes (Leaflet-Geoman):**
  - `Select / Edit` (drag vertices, edit shapes)
  - `Draw Field Boundary` (green outline, single outer polygon — warns before replacing existing boundary)
  - `Draw Impassable Obstacle` (red hatched polygon, prompts name & kind: slough/bush/powerline/yard/setback/other)
  - `Draw Management Zone` (distinct color palette, prompts zone name & optional soil notes)
  - `Place Staging / Truck Pin` (truck/drone launch icon; immediately updates avg ferry distance!)
  - `Delete Shape`
- **Field Summary Panel:** Shows Gross Acres, Obstacle Acres, Net Treatable Acres, Total Zoned Acres (plus Unzoned remainder), Avg Ferry Distance (m / ft), quick buttons to **Load Sample Field** (`Vermilion Crop AB`, `Lloydminster Pasture SK`, `Brandon Crop MB`), and **Add / Switch / Rename / Delete Field**.

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1) — *Map UI Phase*

> Run this **after** Antigravity has written `src/gis/dlsConverter.ts` and `src/gis/geometryOps.ts`.

```text
You are executing the UI phase of Subplan SP04 (Prairie Map & Drawing Tools) for the PA 300 RPAS Job Planner.
Read plans/SP04-prairie-map-drawing.md, src/gis/dlsConverter.ts, src/gis/geometryOps.ts, src/data/sampleDatasets.ts, and src/store/useWorkspaceStore.ts.
Create ONLY these files:
- src/components/map/FieldMap.tsx
- src/components/map/DlsSearchBar.tsx
- src/components/map/DrawingToolbar.tsx
- src/components/map/FieldSummaryPanel.tsx
- src/components/map/MapView.tsx
Wire MapView into the 'map' tab of AppShell.tsx (minimal 1-line import/render change only).

Do NOT modify src/gis/dlsConverter.ts, src/gis/geometryOps.ts, or src/engine/.
Ensure:
- Leaflet CSS and Geoman CSS are properly imported.
- Esri World Imagery is the default basemap with OSM and OpenTopoMap switcher + visible attribution.
- Drawing/editing boundaries, obstacles, zones, and staging pin immediately calls recalculateFieldGeometry and updates the Zustand store.
- Include the DLS accuracy note in DlsSearchBar when jumping to a legal land description.
- Respect the global Imperial/Metric unit toggle from the store.

When done, run: npm run typecheck; npm run test; npm run build
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] `dlsConverter.test.ts` checks known AB (`W4`, `W5`), SK (`W2`, `W3`), and MB (`W1`) quarter sections & LSDs land within expected Prairie coordinates (~1 km of known reference centers).
- [ ] `geometryOps.test.ts` confirms a 10 ac obstacle inside a 100 ac field gives 90 ac net treatable, and a zone overlapping the obstacle deducts the overlap cleanly.
- [ ] Drawing on the map updates store & persists through browser refresh via IndexedDB.
- [ ] Sample field buttons zoom directly to AB, SK, and MB imagery.
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
