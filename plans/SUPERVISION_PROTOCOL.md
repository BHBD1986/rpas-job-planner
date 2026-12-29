# Antigravity Supervision & DeepSeek (`opencode`) Review Protocol

> **Purpose:** Keep project development costs minimal by dispatching bounded subplans to **DeepSeek via `opencode`**, while **Antigravity** acts as Lead Architect, Orchestrator, and Code Reviewer to guarantee correctness, domain accuracy, and visual/architectural coherence across the entire RPAS Job Planner.

---

## 1. Operating Model

| Role | Agent | Responsibilities |
| --- | --- | --- |
| **Lead Architect & Reviewer** | **Antigravity** | Owns `src/types/*`, core math/GIS/binary engines, Git checkpoints, dispatching `opencode`, auditing every diff, running automated gates, resolving cross-module coherence issues, and signing off milestones. |
| **Bounded Implementation Engineer** | **DeepSeek via `opencode run`** | Implements well-specified, self-contained subplans (catalogs, sample datasets, Vitest suites, UI forms, Recharts charts, print report views, docs) strictly inside assigned file boundaries. |

### Verified Local `opencode` Models
- **Primary (authenticated DeepSeek):** `deepseek/deepseek-v4-pro`
- **Fast alternate:** `deepseek/deepseek-flash`

### Standard CLI Invocation Pattern (Windows PowerShell)
Always pipe `"" |` into `opencode run` in non-TTY subprocesses so stdin receives EOF immediately:
```powershell
"" | opencode run --model deepseek/deepseek-v4-pro --title "SP0X - <Name>" --auto -f plans/SP0X-*.md "<bounded prompt>"
```
For a targeted fix pass on the same session:
```powershell
"" | opencode run --session <session-id> --model deepseek/deepseek-v4-pro --auto "<specific audit fixes>"
```

---

## 2. The 5-Step Supervised Execution Loop (Every Subplan)

### Step 1 — Pre-Flight Checkpoint (Antigravity)
- Confirm the working tree is clean (`git status --short`).
- Verify prerequisite subplans are signed off and locked (`src/types/*`, `src/engine/*`, `src/gis/*`, `src/components/ui/*`).
- Create a safety checkpoint commit if any preparatory edits were made (`checkpoint: pre-SP0X`).

### Step 2 — Bounded Dispatch (`opencode run`)
- Invoke `opencode run` with `"" |` and `--model deepseek/deepseek-v4-pro` (or `--model deepseek/deepseek-flash` for lightweight tasks).
- Attach the exact subplan spec (`-f plans/SP0X-*.md`).
- Explicitly list **Allowed Files** and **Forbidden Files** in the prompt.

### Step 3 — Automated Gate (Antigravity)
- Check scope compliance first:
  ```powershell
  git status --short; git diff --stat
  ```
  Immediately revert or reject any unauthorized edits outside the subplan's allowed file list.
- Run the strict build & test gate:
  ```powershell
  npm run typecheck; npm run test; npm run build
  ```

### Step 4 — Deep Coherence & Domain Audit (Antigravity)
Read the complete diff against the **7 Coherence Invariants**:

1. **Contract Fidelity:** No `any`, no duplicate/shadow interfaces, strict compliance with `src/types/*` (`strict: true` and `noUncheckedIndexedAccess: true`).
2. **Zero Duplicated Math in UI:** All numeric calculations delegate to `src/engine/*` and `src/gis/*` — React components only format, render, and dispatch actions.
3. **PA 300 Domain Accuracy:**
   - **Ruffin Tuff Cu 5%:** `analysisFraction = 0.05`, `$16.53/lb-Cu` → **1 lb actual Cu = 20 lb granular product** (`$0.8265/lb product`); spreader flight physics and DJI export use **product weight**, never elemental weight.
   - **AMP Boron 10:** `analysisFraction = 0.10`, `$12.00/lb-B` → **1 lb actual B = 10 lb granular product** (`$1.20/lb product`).
   - **Pasture Herbicides:** **Reclaim II `$58.35/ac`**, **Restore II `$44.79/ac`**, **Grazon XC `$65.38/ac`**.
   - **Mixing System:** **`$10,000 CAD`** default; Truck/Trailer **`$0`** default (assumed already owned).
   - **Blue Book Inputs:** Planner 3 rate and Planner 4 rate + water volume start **`null` (blank)** and **never render `NaN`**.
   - **Regulatory Callouts:** Transport Canada `>25 kg` SFOC note and Health Canada PMRA label note remain intact.
4. **Unit System Consistency:** Global Imperial (`ac`, `lb/ac`, `bu/ac`, `GPA`, `CAD`) ↔ Metric (`ha`, `kg/ha`, `L/ha`) toggle honored across all labels and inputs; DJI Shapefile exports always carry metric `RATE_KGHA` / `WATER_LHA` alongside Imperial reference fields.
5. **Visual & UX Cohesion:** Uses shared primitives from `src/components/ui/*` and agreed Tailwind tokens (see Section 3) so every tab looks like one unified application.
6. **Store & Persistence Integrity:** All mutable user data flows through `useWorkspaceStore` so IndexedDB debounced auto-save and `.json` Save/Open round-trips stay 100% lossless.
7. **Runtime & Map Hygiene:** Leaflet layers/listeners clean up cleanly on unmount, large point layers (`>1,000` points) use `L.canvas()`, no memory leaks, and zero console errors.

### Step 5 — Remediate or Sign Off (Antigravity)
- Fix tiny coherence nits directly (e.g., an inconsistent label or Tailwind spacing tweak).
- For substantive bugs or missed invariants, dispatch a focused fix pass via `opencode run --session <id>` (**max 2 retries**; after 2 failed retries, Antigravity fixes the issue directly to avoid wasting time or tokens).
- Once all checks pass, commit cleanly:
  ```powershell
  git add -A; git commit -m "SP0X: <summary> (reviewed by Antigravity)"
  ```
- Record the outcome in the **Milestone Review Log** (Section 4 below).

---

## 3. Shared Visual & Tailwind Conventions

All UI subplans (`SP04`–`SP10`) must reuse the primitives built in `SP01` (`src/components/ui/`):
- `Card.tsx` — consistent white/slate surface, border, padding, optional header/actions
- `Button.tsx` — `primary`, `secondary`, `ghost`, `danger` variants with focus rings and disabled states
- `Badge.tsx` — `neutral`, `emerald`, `amber`, `rose`, `sky` status pills
- `NumberInput.tsx` — safe nullable numeric input (`value: number | null`, `onChange(v: number | null)`, optional unit suffix, zero `NaN` leakage)
- `CalloutBanner.tsx` — standardized info/warning/regulatory callouts

**Color Tokens (Tailwind):**
- **Primary / Active / Positive ROI:** `emerald-600` / `emerald-700` (clean agricultural theme)
- **Neutral Surfaces & Text:** `slate-50` canvas, `white` cards, `slate-200` borders, `slate-800` headings, `slate-600` body
- **Blue Book Prompts & Regulatory Notes:** `amber-50` background, `amber-200` border, `amber-800` text
- **Obstacles / Errors / Unprofitable Warnings:** `rose-600` / `rose-50` background
- **Info / Secondary Data Layers:** `sky-600` / `sky-50` background

---

## 4. Milestone Review Log

| Subplan | Status | Executor / Model | Automated Gate | Audit Notes | Commit |
| --- | --- | --- | --- | --- | --- |
| `SP01` | Done | Antigravity | `typecheck` ok, `7/7` tests, `build` ok (237.9 kB) | Strict TS contracts, IndexedDB+Zod, 5 UI primitives, App Shell, GH Pages CI | `a5bcce7` |
| `SP02` | Done | `deepseek/deepseek-flash` | `typecheck` ok, `27/27` tests, `build` ok | 4 files in `src/data/` only; exact Cu/B & herbicide prices; 3 valid Prairie samples; test cleanup in `ae5e372` | `0a487ac` |
| `SP03` | Done | Antigravity (`ae5e372`) + `deepseek/deepseek-flash` (`--standalone`) | `typecheck` ok, `64/64` tests, `build` ok (237.9 kB) | 7 pure TS engines (zero DOM/React) + 48 strict numeric Vitest assertions; zero unauthorized edits | `SP03 commit` |
| `SP04` | Done | Antigravity (`4020d66`) + `deepseek/deepseek-flash` (`--standalone`) | `typecheck` ok, `72/72` tests, `build` ok | DLS W1–W6, Turf v7 clipping/ferry, Esri imagery, `L.divIcon`, Geoman draw/edit, zero `: any` | `7218d13` |
| `SP05` | Done | Antigravity (`9c7186b`) + `deepseek/deepseek-flash` (`--standalone`) | `typecheck` ok, `75/75` tests, `build` ok | ISOXML/SHP/KML/GeoJSON/CSV/PNG importers, Turf yield-gap, `L.canvas()` renderer, rotatable overlay, zero `: any` | `7c04220` |
| `SP06` | Done | `deepseek/deepseek-flash` (`--standalone`) | `typecheck` ok, `75/75` tests, `build` ok | Ownership vs. Custom, Recharts Break-Even, TC >25 kg SFOC, 6-tab Catalog Editor, zero `: any` | `8092218` |
| `SP07` | Done | `deepseek/deepseek-flash` (`--standalone`) | `typecheck` ok, `75/75` tests, `build` ok | Shared planner UI, Planner 1 (UFA/SpeedyDrone), Planner 4 (blank Blue Book + Water-Efficacy + PMRA), zero `: any` | `7831236` |
| `SP08` | Done | `deepseek/deepseek-flash` (`--standalone`) | `typecheck` ok, `75/75` tests, `build` ok | Planners 2 & 3 (Cu 5%=20x, B 10%=10x, blank Blue Book, YieldGapBadge, Spot vs Whole-Field), zero `: any` | `528c07a` |
| `SP09` | Done | Antigravity (`493a35d`) + `deepseek/deepseek-flash` (`--standalone`) | `typecheck` ok, `77/77` tests, `build` ok | Pure TS WGS84 SHP/DBF/PRJ + KML + ZIP (shpjs round-trip verified), SVG MapSnapshot, `@media print` PDF report | `272a98a` |
| `SP10` | Done | `deepseek/deepseek-flash` (`--standalone`) + Antigravity QA | `typecheck` ok, `78/78` tests, `build` ok (app chunk 465 kB) | Dashboard, ErrorBoundary, README/Instructor/Student guides, E2E QA test, Vite manualChunks | `SP10 commit` |
