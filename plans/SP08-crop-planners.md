# SP08 — Crop Planners (Planner 2: Micronutrients & Planner 3: Fall Herbicide)

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP08` |
| **Title** | Crop Planners (Planner 2: Micronutrients & Planner 3: Fall Herbicide) |
| **Recommended Executor** | **DeepSeek V4.1 via `opencode`** |
| **Depends On** | `SP02`, `SP03`, `SP05`, `SP06`, `SP07` (reuses `shared/` planner components) |
| **Blocks** | `SP09` |
| **Estimated Complexity** | Medium |

---

## 1. Objective & Scope

Build the two **crop-rotation planners** (Wheat–Canola–Barley) reusing `src/components/planners/shared/*` from `SP07`:
- **Planner 2 — Soil Micronutrient Application (Spreader):** Localized deficiency zones tied to yield maps, NDVI, and soil tests. Explicit **elemental → granular product auto-conversion** (**Ruffin Tuff Cu 5%:** `1 lb Cu = 20 lb product`, `$16.53/lb-Cu`; **AMP Boron 10:** `1 lb B = 10 lb product`, `$12.00/lb-B`). Auto-populates **Yield Gap** from loaded quantitative yield layers (with manual override).
- **Planner 3 — Fall Applied Granular Herbicide (Spreader ahead of heavy harrows):** Annual weed patch zones from yield/NDVI. Pre-loaded granular herbicides with editable placeholder prices, **application rates intentionally BLANK** for Alberta *Blue Book* lookup. Auto-populates **Yield Gap** from loaded yield layers (with manual override).
- **Smart Precision Comparison Panel (shared across Planners 2 & 3):** Compare Owned RPAS vs. Custom RPAS vs. **Custom Spin Spreader / Floater / (Valmar for Planner 3)** with a **Spot-Zone vs. Whole-Field Broadcast toggle**, mobilization fee, and optional **trampling loss %**!

### Out of Scope
- Do NOT modify `src/engine/*`, `src/gis/*`, or `src/components/planners/Pasture*.tsx`.

---

## 2. Files to Create / Modify

- `src/components/planners/shared/YieldGapBadge.tsx` (displays auto-calc in-zone vs. reference-ring yield, confidence warning, and `Apply Auto-Gap` / `Manual Override` toggle)
- `src/components/planners/shared/GroundComparisonControls.tsx` (Alternative dropdown: Spin Spreader / Floater / Valmar; Spot-Zone vs. Whole-Field Broadcast toggle; mobilization fee; trampling loss % & crop value $/ac)
- `src/components/planners/MicronutrientPlanner.tsx` (Planner 2)
- `src/components/planners/FallHerbicidePlanner.tsx` (Planner 3)
- Minimal edit to `src/components/planners/PlannersView.tsx` to plug Planners 2 & 3 into their tabs.

---

## 3. Detailed Technical Specification

### 3.1 Planner 2 — Soil Micronutrient Application (`MicronutrientPlanner.tsx`)
- Empty state CTA: *"Load the Vermilion AB Crop Sample Field (with yield & deficiency zones) or draw zones in Field Map & Data."*
- Per-zone prescription table:
  - Zone name, color swatch, Net Acres (auto-clipped from map).
  - Optional Soil Test input (`ppm`) & notes (pulled from `zone.soilNotes`).
  - Product selector: **Ruffin Tuff Cu 5%**, **AMP Boron 10**, or Custom (editable `analysisPct` & `$/lb element`).
  - **Elemental Rate input** (`lb actual Cu/ac` or `lb actual B/ac`).
  - **Read-only Auto-Calculated Product Rate badge** right beside it:
    - Example: `2.0 lb Cu/ac → 40.0 lb product/ac (5% analysis)`
    - Example: `1.0 lb B/ac → 10.0 lb product/ac (10% analysis)`
    - Shows explicit `$ / lb element`, `$ / lb product`, and `$ / ac` so students immediately grasp the math!
  - **YieldGapBadge:** Calls `computeZoneYieldGap(...)` if the active field has a `role === 'yield'` vector layer; lets student click **Use Auto-Gap** or type a manual expected yield gain (`bu/ac`).
- **Spreader Flight Physics Note:** Clearly state `"Flight loads calculated using ACTUAL GRANULAR PRODUCT WEIGHT (not elemental rate)."`
- **Multi-year residual horizon:** Micronutrients (especially Cu) often last 3–5+ years — default horizon `5 years` (editable 1–10 yrs) so payback & NPV illustrate multi-year benefit cleanly.
- **Alternative Comparison:** Custom Spin Spreader or Floater + `GroundComparisonControls` (**Spot-Zone** vs. **Whole-Field Broadcast** toggle, mobilization fee, optional trampling loss %).

### 3.2 Planner 3 — Fall Applied Granular Herbicide (`FallHerbicidePlanner.tsx`)
- Context banner: *"Dry granular herbicide applied ahead of heavy harrows on Wheat–Canola–Barley crop land. Look up label rates in the Alberta Blue Book."*
- Per-zone prescription table:
  - Zone name, color swatch, Net Acres, Weed Target notes (e.g., wild oats, cleavers, kochia).
  - Product selector: Avadex MicroActiv, Edge MicroActiv, Fortress MicroActiv, or Custom (editable `$/lb` placeholder price with `"Verify local retail quote"` tooltip).
  - **Granular Product Rate (`lb/ac` or `kg/ha`) — MUST start BLANK (`null`)** on new scenarios; shows amber badge `"Look up rate in Alberta Blue Book"`. No `NaN` when blank!
  - **YieldGapBadge:** Same auto-calc from yield map + manual override.
- **Alternative Comparison:** Custom Spin Spreader, Floater, or **Valmar / Pneumatic Applicator** + `GroundComparisonControls` (Spot-Zone vs. Whole-Field Broadcast toggle + mobilization fee). Highlight clearly in the comparison callout when spot-zone RPAS saves product dollars vs. broadcasting the entire quarter section!

### 3.3 `GroundComparisonControls.tsx`
- Toggle pill: **Spot-Zone Only (same acres as RPAS)** vs. **Whole-Field Broadcast (full net field acres)**.
- Show computed savings/penalty summary sentence dynamically, e.g.:
  - *"Applying only to 28.4 zoned acres out of 148.0 net field acres saves **\$3,965** in product vs. whole-field broadcast (before application & mobilization fees)."*

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1)

```text
You are executing Subplan SP08 (Crop Planners 2 & 3) for the PA 300 RPAS Job Planner.
Read plans/SP08-crop-planners.md, src/types/planners.ts, src/types/results.ts, src/engine/plannerMath.ts, src/gis/yieldGap.ts, src/components/planners/shared/*, and src/components/planners/PlannersView.tsx.
Create ONLY these files:
- src/components/planners/shared/YieldGapBadge.tsx
- src/components/planners/shared/GroundComparisonControls.tsx
- src/components/planners/MicronutrientPlanner.tsx
- src/components/planners/FallHerbicidePlanner.tsx
Make a minimal edit to src/components/planners/PlannersView.tsx to wire Planners 2 & 3 into their tabs.

Do NOT modify any files in src/engine/, src/gis/, src/data/catalog.json, or Pasture*.tsx.
Ensure:
- Micronutrient planner clearly shows Elemental Rate -> Granular Product Rate (Cu 5%: 1 lb Cu = 20 lb product; B 10%: 1 lb B = 10 lb product) and passes PRODUCT weight to flight physics.
- Fall herbicide rate starts as null (blank) for Alberta Blue Book lookup — zero NaN values when blank.
- Both planners integrate YieldGapBadge (using computeZoneYieldGap when a yield layer is loaded) and GroundComparisonControls (Spot-Zone vs. Whole-Field toggle + mobilization fee + trampling loss %).
- Reuse shared ScenarioHeader, FlightLogisticsCard, EconomicsSummaryPanel, and ComparisonTable from SP07.

When done, run: npm run typecheck; npm run test; npm run build
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] Entering `2 lb Cu/ac` (Ruffin Tuff Cu 5%) displays `40 lb product/ac`, `$33.06/ac`, and drives spreader loads using `40 lb/ac`.
- [ ] Entering `1 lb B/ac` (AMP Boron 10) displays `10 lb product/ac`, `$12.00/ac`, and drives spreader loads using `10 lb/ac`.
- [ ] On the Vermilion AB sample field, `YieldGapBadge` auto-computes a positive yield gap from the built-in yield points and applies it on click.
- [ ] Toggling Spot-Zone ↔ Whole-Field Broadcast dramatically shifts ground alternative total product cost and updates the comparison chart.
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
