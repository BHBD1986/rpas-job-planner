# SP10 — Classroom QA, Polish, Docs & Free Hosting Deployment

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP10` |
| **Title** | Classroom QA, Polish, Docs & Free Hosting Deployment |
| **Recommended Executor** | **Split:** **DeepSeek V4.1 via `opencode`** (dashboard/empty states, responsive polish, `README.md`, Instructor Guide) + Antigravity (end-to-end QA across all 4 planners, GIS/export smoke test, live deploy check) |
| **Depends On** | `SP09` |
| **Blocks** | Production Launch for PA 300 Winter 2027 |
| **Estimated Complexity** | Medium |

---

## 1. Objective & Scope

Harden the completed app for **40 simultaneous PA 300 students** on college lab PCs and personal laptops, verify every end-to-end workflow (zero console errors, zero `NaN` states, smooth IndexedDB auto-save, clean `.json` round-trips), write clear **Instructor Maintenance** and **Student Quick-Start** docs, and execute final free deployment to **GitHub Pages** (plus documented **Cloudflare Pages** backup).

### Out of Scope
- Do NOT introduce new major features or backend services.

---

## 2. Files to Create / Modify

**DeepSeek V4.1 via `opencode`:**
- `src/components/dashboard/DashboardView.tsx` (welcoming PA 300 start screen: Quick Start cards for 3 sample fields, Student Name/ID card, Equipment status, Planner launch tiles, Save/Open `.json` guide)
- `src/components/layout/ErrorBoundary.tsx` (catches unexpected runtime errors with "Download Backup `.json`" + "Reset Browser Storage" recovery buttons)
- `README.md` (Project overview, local dev commands, `opencode`/DeepSeek dev note, deployment links)
- `docs/INSTRUCTOR_GUIDE.md` (How to update `src/data/catalog.json` each semester, GitHub Pages & Cloudflare Pages free setup, classroom Blue Book lab tips, 40-student checklist)
- `docs/STUDENT_QUICKSTART.md` (1-page printable guide for students: no install, Chrome/Edge, Save `.json` to OneDrive before leaving lab PCs, how to import into DJI SmartFarm)

**Antigravity:**
- End-to-end QA pass across all 4 planners + unit tests + production build check.
- Performance & bundle audit (`vite build` chunk splitting if bundle > 1.5 MB).

---

## 3. Detailed QA Checklist (Classroom Readiness)

### 3.1 Functional End-to-End Matrix
1. **Fresh Browser / Zero Data:** Opens cleanly to `DashboardView`; no errors in console; clicking "Load Sample Field" populates AB/SK/MB field immediately.
2. **Equipment Ownership:**
   - Switch aircraft: DJI T25 (<25 kg? verify callout) vs. T50 (>25 kg → SFOC callout shown) vs. AUAV A70.
   - Verify Mixing System = `$10,000 CAD` default, Truck/Trailer = `$0` default.
   - Change annual acres `400 → 3,000` → Break-Even chart updates.
3. **Field Map & Importers:**
   - Jump via DLS (`NE-32-50-06-W4`, `SW-14-49-28-W3`, `SE-20-10-19-W1`).
   - Draw field boundary, slough obstacle (verifies net treatable acres drops), management zone (verifies overlap clipped), staging pin (verifies ferry distance updates).
   - Import CSV yield points, GeoJSON, ISOXML `TASKDATA.XML`, and a PNG screenshot overlay (align + rotate + opacity).
4. **Planner 1 (Pasture Overseeding):** Multi-species mix, UFA & SpeedyDrone links, `$/ton` and `$/AUM`, Helicopter vs. Do-Nothing.
5. **Planner 2 (Micronutrients):** `2 lb Cu/ac` → `40 lb product/ac` (`$33.06/ac`); `1 lb B/ac` → `10 lb product/ac` (`$12.00/ac`); Yield-Gap auto-calc works on Vermilion sample; Spot-Zone vs. Whole-Field broadcast toggle updates comparison + trampling loss.
6. **Planner 3 (Fall Granular Herbicide):** Rate starts BLANK (no `NaN`); entering Blue Book rate unlocks flight & economics; Valmar/Floater/Spin Spreader Spot-Zone vs. Whole-Field toggle works.
7. **Planner 4 (Pasture Herbicide):** Reclaim II (`$58.35/ac`), Restore II (`$44.79/ac`), Grazon XC (`$65.38/ac`); Rate AND Water Volume start BLANK (no `NaN`); changing GPA `3 → 8` shifts loads, flight hours, efficacy %, and ROI; manual override works; PMRA callout visible.
8. **Exports:**
   - DJI `.zip` downloads cleanly for each planner; Micronutrient Shapefile holds `product` kg/ha, not elemental kg/ha.
   - Print/PDF shows crisp SVG map, tables, and charts with zero clipping.
   - Save `.json` → clear IndexedDB → Open `.json` restores 100% of fields, overlays, overrides, and scenarios.

### 3.2 Free Hosting & 40-Student Verification
- **GitHub Pages:** Verify `.github/workflows/deploy.yml` succeeds, relative asset paths load without 404s, HTTPS lock icon valid, zero Windows security/install prompts.
- **Cloudflare Pages (Backup):** Document 3-minute connect-repo steps (`npm run build`, output `dist`) — zero cold starts, unlimited bandwidth.
- **Bundle Check:** Ensure initial JS loads fast on campus Wi-Fi when 40 students open the link at the same minute (enable lazy `import()` for heavy modals/recharts/shpjs if needed).

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1)

```text
You are executing the polish & documentation phase of Subplan SP10 for the PA 300 RPAS Job Planner.
Read plans/SP10-qa-polish-deployment.md, src/components/layout/AppShell.tsx, and src/store/useWorkspaceStore.ts.
Create ONLY these files:
- src/components/dashboard/DashboardView.tsx
- src/components/layout/ErrorBoundary.tsx
- README.md
- docs/INSTRUCTOR_GUIDE.md
- docs/STUDENT_QUICKSTART.md
Make minimal edits to src/App.tsx / src/components/layout/AppShell.tsx to wrap the app in ErrorBoundary and wire DashboardView as the default tab.

Do NOT modify any calculation engines in src/engine/, parsers in src/gis/, or catalog values in src/data/catalog.json.
Make sure ErrorBoundary offers "Download Backup .json" and "Reset Local Storage" recovery buttons so a student never loses work.
Keep docs clear, concise, and practical for non-developer ag instructors and college students.

When done, run: npm run typecheck; npm run test; npm run build
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] Full 8-section QA matrix passes with zero console errors or `NaN` values.
- [ ] Production build deploys cleanly via GitHub Actions to GitHub Pages (HTTPS).
- [ ] `README.md`, `docs/INSTRUCTOR_GUIDE.md`, and `docs/STUDENT_QUICKSTART.md` are complete and accurate.
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
