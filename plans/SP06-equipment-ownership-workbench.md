# SP06 — Equipment & Ownership vs. Custom Applicator Workbench

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP06` |
| **Title** | Equipment & Ownership vs. Custom Applicator Workbench |
| **Recommended Executor** | **DeepSeek V4.1 via `opencode`** |
| **Depends On** | `SP02`, `SP03` |
| **Blocks** | `SP07`, `SP08` |
| **Estimated Complexity** | Medium |

---

## 1. Objective & Scope

Build the **Equipment & Ownership Workbench** where students decide between **buying/owning an RPAS system** vs. **hiring a custom applicator**, configure Canadian aircraft presets (`DJI Agras T25/T40/T50/T100`, `AUAV A55/A70` from `auav.ca`, or Custom), batteries, charger, generator, **\$10,000 CAD mixing system** (editable), truck/trailer assumption (`$0` default, editable), and full ag machinery economics — visualized with **Recharts** cost-breakdown and **Break-Even Annual Acres** charts. Also include the reusable **Price Catalog Editor Modal** so students can edit any product/equipment price or add custom items.

### Out of Scope
- Do NOT modify `src/engine/*` math formulas or `src/gis/*`.
- Do NOT implement the 4 application planners (`SP07` and `SP08`).

---

## 2. Files to Create / Modify

- `src/components/equipment/EquipmentWorkbench.tsx` (main tab view)
- `src/components/equipment/OwnershipForm.tsx` (aircraft, batteries, generator, mixing, fixed/variable params)
- `src/components/equipment/CustomApplicatorForm.tsx` (simple custom RPAS $/ac & min-job inputs)
- `src/components/equipment/OwnershipCharts.tsx` (Recharts CapEx/Annual Cost pie/bar + Break-Even Annual Acres line chart)
- `src/components/catalog/CatalogEditorModal.tsx` (editable prices + source links + `asOf` date + "Reset to Course Defaults")
- Minimal wiring in `src/components/layout/AppShell.tsx` and `TopBar.tsx` to mount the Equipment tab and Catalog modal.

---

## 3. Detailed Technical Specification

### 3.1 Top Decision Banner
- Segmented toggle: **Evaluate Ownership (Own RPAS)** vs. **Use Custom RPAS Applicator**.
- KPI Cards (computed live via `ownershipEngine.ts` using a benchmark effective work rate or active field rate, editable):
  - Total System CapEx (CAD)
  - Annual Fixed Cost (CAD/yr) & Fixed Cost per Acre (`$/ac`)
  - Variable Operating Cost (`$/ac`)
  - **Total Owned Cost (`$/ac`)** vs. **Custom Rate (`$/ac`)**
  - **Break-Even Annual Acres** (clearly shows `"Never breaks even"` warning if Variable Cost ≥ Custom Rate!)

### 3.2 `OwnershipForm.tsx`
Grouped collapsible cards with sensible defaults and inline tooltips explaining every ag machinery term:
1. **Aircraft & Kits (Canada):** Dropdown of catalog aircraft (`DJI Agras T25/T40/T50/T100`, `AUAV A55/A70`, `Custom`). Clicking an aircraft displays source URL link (`auav.ca` / dealer ref) + `asOf` date and lets student override prices, payload, tank/hopper, swath width, or speeds. Checkboxes for **Spray Kit** and **Spreader Kit**.
2. **Power & Tender Infrastructure:** Battery count (`N`), unit battery price, battery rated cycle life, charger price, generator price (sized to keep up with turnaround), **Mixing / Tender System** (`$10,000 CAD` default), and **Truck & Trailer** (`$0 — Assumed already owned`, editable toggle if student wants to allocate trailer cost).
3. **Annual Utilization & Fixed Costs:** **Total Annual Farm Acres** (slider + numeric input, `100` to `10,000 ac`), Useful Life (years), Salvage Value (%), Interest/Opportunity Cost Rate (%), Insurance/yr, Fixed Repairs/yr, Transport Canada RPAS/SFOC Licensing & Compliance/yr, Storage/yr.
4. **Variable Operating Costs:** Operator Wage (`$/hr`), Generator Fuel (`L/hr` × `$/L`), Variable Maintenance (`$/hr`), Flight Cycles/hr (feeds battery cycle reserve), Turnaround/Refill+Swap Time (`min/load`).

### 3.3 Transport Canada Regulatory Callout
When the selected aircraft has `mtoWeightKg > 25` (e.g., T40, T50, T100, A55, A70), display an amber educational info card:
> **Transport Canada Note:** Aircraft over 25 kg MTOW require advanced/SFOC (or applicable Level 1 Complex) authorization and compliant pilot credentials in Canada. Factor annual licensing, insurance, and compliance time into your ownership fixed costs.

### 3.4 `OwnershipCharts.tsx` (Recharts)
1. **Break-Even Annual Acres Curve:** Line chart comparing `Owned Total $/ac` (curve falling with scale) vs. `Custom Rate $/ac` (flat dashed reference line) vs. `Owned Variable Floor $/ac` (dotted line). Mark the student's current **Total Annual Farm Acres** and the **Break-Even Intersection** with labeled `ReferenceDot` / `ReferenceLine`.
2. **Annual Fixed + Variable Cost Breakdown:** Horizontal bar chart showing Depreciation, Interest, Insurance, Repairs, Licensing/SFOC, Operator Labor, Generator Fuel, and Battery Cycle Reserve.

### 3.5 `CustomApplicatorForm.tsx`
Simple setup (as requested in Initial Ideas): Custom Spray Rate (`$/ac`), Custom Spread Rate (`$/ac`), Custom Pasture Seeding Rate (`$/ac`), Mobilization/Travel Fee (`$`), and Minimum Job Fee (`$`), with SpeedyDrone / Canadian benchmark notes.

### 3.6 `CatalogEditorModal.tsx`
Tabbed modal (`Aircraft`, `Pasture Seeds`, `Micronutrients`, `Fall Herbicides`, `Pasture Herbicides`, `Custom & Benchmarks`) showing source link, `asOf` date, editable price cells, "+ Add Custom Item", and **"Reset All to Course Defaults"** button (with confirmation).

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1)

```text
You are executing Subplan SP06 (Equipment & Ownership Workbench + Price Catalog Editor) for the PA 300 RPAS Job Planner.
Read plans/SP06-equipment-ownership-workbench.md, src/types/equipment.ts, src/types/catalog.ts, src/types/results.ts, src/engine/ownershipEngine.ts, src/data/catalogHelpers.ts, and src/store/useWorkspaceStore.ts.
Create ONLY these files:
- src/components/equipment/EquipmentWorkbench.tsx
- src/components/equipment/OwnershipForm.tsx
- src/components/equipment/CustomApplicatorForm.tsx
- src/components/equipment/OwnershipCharts.tsx
- src/components/catalog/CatalogEditorModal.tsx
Make minimal edits to src/components/layout/AppShell.tsx and src/components/layout/TopBar.tsx to wire the Equipment tab and Catalog Editor button.

Do NOT modify any files in src/engine/, src/gis/, or src/data/catalog.json.
Ensure:
- All calculations come from src/engine/ownershipEngine.ts (zero duplicated math in React components).
- Mixing system defaults to $10,000 CAD and Truck/Trailer defaults to $0 (assumed already owned).
- Show the Transport Canada >25 kg SFOC educational callout whenever mtoWeightKg > 25.
- Recharts Break-Even chart cleanly handles the case where breakEvenAcres === null.
- Responsive Tailwind layout usable on 1280px college lab monitors and laptops.

When done, run: npm run typecheck; npm run test; npm run build
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] Switching between aircraft presets updates CapEx, MTOW callout, and Break-Even Acres immediately.
- [ ] Changing Total Annual Farm Acres from `500` to `2,500` visibly shifts the dot along the Break-Even curve and updates `$/ac`.
- [ ] Editing a price in `CatalogEditorModal` updates the live workbench and persists after page refresh; Reset restores defaults.
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
