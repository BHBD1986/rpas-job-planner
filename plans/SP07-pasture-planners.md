# SP07 — Pasture Planners (Planner 1: Overseeding & Planner 4: Herbicide)

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP07` |
| **Title** | Pasture Planners (Planner 1: Overseeding & Planner 4: Herbicide) |
| **Recommended Executor** | **DeepSeek V4.1 via `opencode`** |
| **Depends On** | `SP02`, `SP03`, `SP04`, `SP06` |
| **Blocks** | `SP09` |
| **Estimated Complexity** | Medium |

---

## 1. Objective & Scope

Build the two **tame pasture planners** plus the **shared planner UI components** (also reused by `SP08`):
- **Planner 1 — Tame Pasture Overseeding (Spreader):** Multi-zone species mix builder using UFA-style Prairie species (`ufa.com` reference) and SpeedyDrone broadcast seeding guidance (`speedydrone.ca` link), forage yield improvement valued in **`$/ton` hay** or **`$/AUM` grazing**, multi-year ROI/NPV/Payback, compared against **Owned RPAS vs. Custom RPAS vs. Helicopter vs. Do-Nothing**.
- **Planner 4 — Tame Pasture Herbicide Application (Sprayer):** Pre-loaded editable prices (**Reclaim II `$58.35/ac`**, **Restore II `$44.79/ac`**, **Grazon XC `$65.38/ac`**) separated by target type (woody brush vs. invasive non-woody weeds). **Application rate AND water volume start BLANK** so students look them up in the Alberta *Blue Book*. Water volume drives flight loads/hours/cost AND feeds the **Water-Volume vs. Efficacy Sensitivity Curve** (with manual efficacy % override). Includes PMRA RPAS label educational callout. Compared against **Owned RPAS vs. Custom RPAS vs. Helicopter vs. Do-Nothing**.

### Out of Scope
- Do NOT implement Planners 2 & 3 (`SP08`).
- Do NOT modify `src/engine/*` or `src/gis/*`.

---

## 2. Files to Create / Modify

**Shared Planner Components (reused by `SP08`):**
- `src/components/planners/shared/ScenarioHeader.tsx` (create/switch/duplicate/delete scenarios per field)
- `src/components/planners/shared/FlightLogisticsCard.tsx` (loads, limiting factor mass/vol, water/product totals, flight/ferry/turnaround hrs, effective ac/hr)
- `src/components/planners/shared/EconomicsSummaryPanel.tsx` (1–10 yr horizon slider, discount rate, commodity price & unit, KPI cards: Total Cost, NPV, ROI %, BCR, Simple Payback, Recharts cumulative cash flow chart)
- `src/components/planners/shared/ComparisonTable.tsx` (side-by-side table & Recharts bar chart comparing Owned RPAS, Custom RPAS, Alternative, Do-Nothing)

**Pasture Planner Components:**
- `src/components/planners/PastureSeedPlanner.tsx` (Planner 1)
- `src/components/planners/PastureHerbicidePlanner.tsx` (Planner 4)
- `src/components/planners/WaterEfficacyChart.tsx` (Recharts curve plotting GPA vs. Efficacy % + Net Return $/ac overlay!)
- `src/components/planners/PlannersView.tsx` (tab container hosting Planners 1–4)

---

## 3. Detailed Technical Specification

### 3.1 Planner 1 — Tame Pasture Overseeding (`PastureSeedPlanner.tsx`)
- For each management zone drawn on the active field (shows `"Draw zones in Field Map & Data first"` empty state + quick button to load the **Lloydminster SK Sample Pasture** if none exist):
  - **Quick Apply Blend Template** dropdown (e.g., *Tame Legume Frost-Seed Mix*) or custom **Add Species** button.
  - Multi-species mix table per zone: Species dropdown, Price (`$/lb`, editable override), Rate (`lb/ac`), line cost (`$/ac`), establishment tooltip (from SpeedyDrone data: e.g., Red Clover 3–7 lb/ac easiest; Orchardgrass harder to establish).
  - Auto-sums Zone Total Seed Rate (`lb/ac` or `kg/ha`), Zone Seed Cost (`$/ac` and `$ total`), and feeds **Spreader** flight physics.
  - Expected Forage Yield Improvement per year + toggle **`ton/ac` (hay)** vs. **`AUM/ac` (grazing)** → values automatically via `MultiYearEconParams`.
- **Assumption Banner:** *"Rough pasture terrain assumed inaccessible to ground rigs — compared against Doing Nothing and Helicopter application."*
- Reference links card: UFA Range & Pasture Seed (`ufa.com`) and SpeedyDrone Canada Overseeding Guide (`speedydrone.ca`).

### 3.2 Planner 4 — Tame Pasture Herbicide (`PastureHerbicidePlanner.tsx`)
- **Product selector per zone:** Groups options cleanly:
  - *Woody Brush Control:* **Reclaim II (`$58.35/ac`)**, **Grazon XC (`$65.38/ac`)**
  - *Non-Woody Invasive Weeds:* **Restore II (`$44.79/ac`)**
  - *Custom Product*
- **Blue Book Lookup Inputs (MUST start BLANK / `null` on new scenario):**
  - Product Rate (`L/ac` or `oz/ac` or `label unit/ac`) — displays amber badge `"Look up in Alberta Blue Book"` when blank.
  - Water Volume (`US GPA` or `L/ha` depending on unit toggle) — displays amber badge `"Required for flight time & efficacy"` when blank.
  - Flight/Economics cards show graceful incomplete banner until both rate and water volume are entered (never show `NaN`!).
- **Water Volume vs. Coverage/Efficacy Interactive Panel (`WaterEfficacyChart.tsx`):**
  - Recharts dual-axis chart showing **Estimated Efficacy %** rising with Water Volume (2 → 10 GPA) alongside **Total Application Cost (`$/ac`)** rising as loads increase — highlighting the student's current GPA!
  - Checkbox: **Override Efficacy % Manually** (0–100%) to test custom assumptions.
  - Live "What-If" mini comparison showing estimated ROI at `3 GPA`, `5 GPA`, and `8 GPA` using the student's entered product & forage gain.
- **Health Canada PMRA Educational Callout:**
  > **PMRA & Label Compliance Notice:** Always verify current Health Canada PMRA product registration and aerial/RPAS label eligibility before spraying any herbicide by drone in Canada. Provincial pesticide applicator certification may also apply.
- **Assumption Banner:** *"Rough pasture terrain — compared against Doing Nothing and Helicopter application."*

### 3.3 Shared Components Design
- Keep all shared components clean and prop-driven so `SP08` (`MicronutrientPlanner` & `FallHerbicidePlanner`) plugs straight into them without copy-pasting.

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1)

```text
You are executing Subplan SP07 (Pasture Planners 1 & 4 + Shared Planner UI Components) for the PA 300 RPAS Job Planner.
Read plans/SP07-pasture-planners.md, src/types/planners.ts, src/types/results.ts, src/engine/plannerMath.ts, src/engine/efficacyModel.ts, src/engine/economicsEngine.ts, src/engine/flightPhysicsEngine.ts, src/data/catalogHelpers.ts, and src/store/useWorkspaceStore.ts.
Create ONLY these files:
- src/components/planners/shared/ScenarioHeader.tsx
- src/components/planners/shared/FlightLogisticsCard.tsx
- src/components/planners/shared/EconomicsSummaryPanel.tsx
- src/components/planners/shared/ComparisonTable.tsx
- src/components/planners/PastureSeedPlanner.tsx
- src/components/planners/PastureHerbicidePlanner.tsx
- src/components/planners/WaterEfficacyChart.tsx
- src/components/planners/PlannersView.tsx
Wire PlannersView into the 'planners' tab of src/components/layout/AppShell.tsx (minimal edit only). Leave clean placeholder tabs for Planners 2 & 3 so SP08 plugs in effortlessly.

Do NOT modify any files in src/engine/, src/gis/, or src/data/catalog.json.
Ensure:
- Planner 4 rate AND water volume start as null (blank) for Alberta Blue Book lookup — show clear amber prompts and NEVER display NaN when blank.
- Planner 4 shows Reclaim II ($58.35/ac), Restore II ($44.79/ac), Grazon XC ($65.38/ac) grouped by woody vs. non-woody weeds.
- Include the PMRA regulatory callout and SpeedyDrone / UFA reference links.
- Support both $/ton hay and $/AUM grazing valuation in both pasture planners.
- All math calls go through src/engine/ — zero duplicated formulas in React.

When done, run: npm run typecheck; npm run test; npm run build
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] Planner 1 supports adding/removing multiple species per zone and computes accurate seed cost + spreader flight loads.
- [ ] Planner 4 starts with blank rate & water volume (no `NaN` anywhere) and immediately updates flight time, efficacy %, and ROI once filled.
- [ ] Toggling **Manual Efficacy Override** visibly overrides the curve model in both KPIs and charts.
- [ ] Switching `$/ton` ↔ `$/AUM` and Imperial ↔ Metric updates labels and calculations consistently.
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
