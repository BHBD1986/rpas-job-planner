# PA 300 RPAS Job Planner

A browser-based precision agriculture planning and economic analysis tool built for **Lakeland College PA 300 Precision Farming** (Winter 2027). Students model real Alberta, Saskatchewan, and Manitoba fields and pastures, compare owning an RPAS against custom applicators and conventional alternatives, build zone prescriptions, and export **DJI Agras-ready** prescription maps plus a print/PDF classroom report.

- **Live app (GitHub Pages):** https://bhbd1986.github.io/rpas-job-planner/
- **Source repository:** https://github.com/BHBD1986/rpas-job-planner
- **Cost to run:** $0/month — pure client-side static site, no install, no login, no backend
- **Requirements:** a modern desktop browser (Chrome or Edge recommended)

---

## What Students Can Do

| Area | Capabilities |
| --- | --- |
| **Dashboard** | Student name/ID/farm card, live equipment summary, 3 Prairie sample fields (Vermilion AB Crop, Lloydminster SK Pasture, Brandon MB Grain), planner launch tiles, and lab-computer save tips |
| **Field Map & Data** | Search AB/SK/MB legal land descriptions (DLS/ATS, W1–W6), draw boundaries, obstacles (sloughs, bush, powerlines, setbacks), management zones and staging pins, import ISOXML `TASKDATA.XML`, Shapefile `.zip`, GeoJSON, KML, CSV yield points, and PNG/JPG screenshot overlays (align, rotate, opacity) |
| **Equipment & Ownership** | Canadian RPAS presets (DJI Agras T25/T40/T50/T100, AUAV A55/A70, custom), battery/charger/generator, **$10,000 CAD** mixing system, **$0** truck/trailer defaults, custom applicator comparison, and Break-Even Annual Acres charts |
| **Planner 1 — Pasture Overseeding** | Multi-species blends, UFA & SpeedyDrone references, `$/ton` and `$/AUM` forage valuation, helicopter vs. do-nothing comparison |
| **Planner 2 — Soil Micronutrients** | Cu 5% (`1 lb Cu = 20 lb product`) and B 10% (`1 lb B = 10 lb product`) elemental-to-product conversion, yield-gap auto-calc, spot-zone vs. whole-field comparison |
| **Planner 3 — Fall Granular Herbicide** | Blank Blue Book rate inputs (no `NaN`), Avadex / Edge / Fortress MicroActiv presets, Valmar / floater / spin spreader comparisons |
| **Planner 4 — Pasture Herbicide** | Reclaim II, Restore II, Grazon XC presets; blank rate and water-volume inputs; GPA vs. efficacy model; PMRA label callout; manual efficacy override |
| **Export & Report** | DJI SmartFarm `.zip` bundle (WGS84 Shapefile + KML + `README_DJI_IMPORT.txt`) and a print-clean Letter PDF report with SVG map, tables, and charts |
| **Persistence** | IndexedDB auto-save per browser, versioned `Save .json` / `Open .json` project files (Zod-validated), and an `ErrorBoundary` with **Download Backup .json** / **Reset Local Storage** recovery |

> **Important:** Browser auto-save lives on one computer only. Students should click **Save .json** and store the file in OneDrive before leaving a lab PC.

---

## Tech Stack

- **React 18 + TypeScript (strict) + Vite + Tailwind CSS**
- **Zustand** state store with **IndexedDB (`idb`)** debounced auto-save
- **Leaflet + Leaflet-Geoman + Turf.js + Esri World Imagery** mapping
- **Recharts** charts, **Zod** project-file validation, **JSZip** export bundles
- **Vitest** unit tests, **GitHub Actions → GitHub Pages** deployment

All calculations run client-side in pure TypeScript modules under `src/engine/` and `src/gis/`. The app fits comfortably on a static CDN for **40+ concurrent students** at no cost.

---

## Local Development

Prerequisites: **Node.js 20+** and npm.

```powershell
# 1. Clone the repository
git clone https://github.com/BHBD1986/rpas-job-planner.git
cd rpas-job-planner

# 2. Install dependencies
npm ci

# 3. Start the dev server (http://localhost:5173)
npm run dev
```

### Quality Gate Commands

```powershell
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm run test        # Vitest unit test suite
npm run build       # Production build into dist/
npm run preview     # Preview the production build locally
```

The production build uses relative asset paths (`base: './'` in `vite.config.ts`), so `dist/` works from GitHub Pages, Cloudflare Pages, or any static file host.

---

## Project Structure

```text
src/
├── components/
│   ├── ui/            # Shared Card, Button, Badge, NumberInput, CalloutBanner primitives
│   ├── layout/        # AppShell, TopBar, Sidebar, SaveStatusBadge, ErrorBoundary
│   ├── dashboard/     # DashboardView (PA 300 welcome & quick-start screen)
│   ├── equipment/     # Ownership vs. custom applicator workbench + charts
│   ├── map/           # Leaflet field map, DLS search, drawing tools, layer panel
│   ├── import/        # Import wizard (ISOXML, SHP, GeoJSON, KML, CSV, PNG overlay)
│   ├── planners/      # Planners 1–4 + shared planner components
│   ├── report/        # Export center, SVG map snapshot, printable job report
│   └── catalog/       # Price catalog editor modal
├── data/              # catalog.json (instructor-editable) + sampleDatasets.ts
├── engine/            # Pure TS math: units, ownership, flight physics, economics, efficacy
├── gis/               # DLS converter, geometry ops, yield-gap, importers & exporters
├── store/             # Zustand store, IndexedDB persistence, .json project I/O
└── types/             # Strict shared TypeScript contracts
docs/
├── INSTRUCTOR_GUIDE.md
└── STUDENT_QUICKSTART.md
plans/                 # Subplan specifications (SP01–SP10) & supervision protocol
```

---

## Documentation

- **[Instructor Guide](docs/INSTRUCTOR_GUIDE.md)** — updating `src/data/catalog.json` each semester, GitHub Pages & Cloudflare Pages hosting, 40-student classroom checklist, and Alberta Blue Book lab tips.
- **[Student Quick-Start](docs/STUDENT_QUICKSTART.md)** — printable one-page guide: zero install, saving `.json` to OneDrive, and DJI SmartFarm import tips.
- **[Supervision Protocol](plans/SUPERVISION_PROTOCOL.md)** — development workflow and review checklist.

---

## Supervised DeepSeek (`opencode`) Development Workflow

There is **no AI integration inside the running student app**. AI is used only during development to keep coding costs low while a lead reviewer keeps math, GIS, and architecture correct.

- **Lead Architect & Reviewer:** Antigravity (or the instructor/developer) owns shared contracts (`src/types/*`, `src/engine/*`, `src/gis/*`, `src/components/ui/*`), dispatches bounded subplans, audits every diff, and runs the automated gate.
- **Bounded Implementation Engineer:** DeepSeek via `opencode run` implements well-specified, self-contained subplans (sample datasets, UI forms, charts, docs) strictly inside assigned file boundaries.
- **Models:** `deepseek/deepseek-v4-pro` (primary) or `deepseek/deepseek-flash` (fast/lightweight tasks).

Each subplan follows a 5-step loop documented in [`plans/SUPERVISION_PROTOCOL.md`](plans/SUPERVISION_PROTOCOL.md):

1. **Pre-flight checkpoint** — confirm a clean `git status` and locked prerequisite contracts.
2. **Bounded dispatch** — attach the subplan spec and explicit allowed/forbidden file lists, e.g.:

   ```powershell
   "" | opencode run --model deepseek/deepseek-v4-pro --title "SP0X - <Name>" --auto -f plans/SP0X-*.md "<bounded prompt>"
   ```

3. **Automated gate** — reject unauthorized edits (`git diff --stat`) and run:

   ```powershell
   npm run typecheck; npm run test; npm run build
   ```

4. **Coherence & domain audit** — check the diff against the 7 Coherence Invariants (strict contracts, no duplicated math in UI, PA 300 domain accuracy, unit-toggle consistency, shared UI primitives, store/persistence integrity, map/runtime hygiene).
5. **Remediate or sign off** — fix small nits directly, send substantive issues back to the same session (`--session <id>`, max 2 retries), then commit and log the result in the Milestone Review Log.

---

## Deployment

Pushes to `main` automatically run typecheck, tests, build, and deploy to GitHub Pages via `.github/workflows/deploy.yml`. See the [Instructor Guide](docs/INSTRUCTOR_GUIDE.md) for GitHub Pages settings, a Cloudflare Pages backup setup, and the 40-student pre-class checklist.

---

## Disclaimer

This is an educational planning tool for Lakeland College PA 300. Prices, specifications, label rates, and application rules change frequently. Always verify every rate, water volume, setback, and buffer in the current Alberta Blue Book (or provincial crop protection guide), obtain current dealer quotes, and confirm Transport Canada RPAS/SFOC and Health Canada PMRA label compliance before any real-world application.
