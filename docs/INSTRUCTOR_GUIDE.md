# PA 300 RPAS Job Planner — Instructor Guide

**Course:** Lakeland College — PA 300 Precision Farming (Winter 2027)
**Live app:** https://bhbd1986.github.io/rpas-job-planner/
**Repository:** https://github.com/BHBD1986/rpas-job-planner

This guide covers the three tasks an instructor needs each semester:

1. Updating the price/spec catalog in `src/data/catalog.json`
2. Deploying to free static hosting (GitHub Pages primary, Cloudflare Pages backup)
3. Running a smooth 40-student lab with the Alberta Blue Book

---

## 1. Updating `src/data/catalog.json` Each Semester

`src/data/catalog.json` is the single source of truth for every default price, product, and benchmark in the app. Students can override prices in the **Price Catalog** modal, but those overrides live only in their browser workspace — the JSON file is the course-wide default.

### 1.1 Top-Level Fields

| Key | What to update each semester |
| --- | --- |
| `catalogVersion` | Short version label, e.g. `"2027-01"` |
| `asOf` | Date of the price review, e.g. `"2027-01-06"` |
| `disclaimer` | Keep the educational / verify-current-price wording (update term if desired) |
| `referenceLinks` | URLs for AUAV, UFA pasture seed, SpeedyDrone overseeding, Alberta Blue Book |
| `aircraft` | Aircraft presets and CAD prices |
| `pastureSeeds` | Seed species and `defaultPricePerLbCad` |
| `pastureBlends` | Seed mix templates (species ids and lb/ac) |
| `micronutrients` | Product analysis, price per lb of **elemental** nutrient |
| `fallGranularHerbicides` | Fall granular products and price per lb |
| `pastureHerbicides` | Pasture products and price per acre |
| `benchmarkRates` | Custom applicator / helicopter / ground rig rates and commodity prices |

### 1.2 Section-by-Section Notes

- **`aircraft`** — Each entry needs `id`, `manufacturer`, `model`, `maxPayloadKg`, `sprayTankL`, `spreaderHopperL`, payload/swath/speed fields, `mtoWeightKg`, `baseAirframeCad`, kits, battery/charger/generator values, `recommendedBatteries`, `sourceUrl`, `asOf`, and optional `quoteNote`. Keep `mtoWeightKg` accurate: values **over 25 kg** trigger the Transport Canada SFOC/advanced-operations callout. Current presets: `dji_t25`, `dji_t40`, `dji_t50`, `dji_t100`, `auav_a55`, `auav_a70`, `custom_aircraft`.
- **`pastureSeeds`** — Update `defaultPricePerLbCad`, `suggestedRateMinLbAc`, `suggestedRateMaxLbAc`, and `sourceUrl` (UFA or local dealer). Keep `id`s stable — `pastureBlends` and `sampleDatasets.ts` reference them.
- **`pastureBlends`** — Template blends reference seed ids in `species` with `lbPerAc`. Verify every `speciesId` still exists in `pastureSeeds`.
- **`micronutrients`** — `analysisFraction` is a **decimal fraction**, not a percent: Cu 5% = `0.05`, B 10% = `0.10`. `pricePerLbElementCad` is the price per lb of **actual elemental nutrient**, not per lb of product. The app converts elemental rate → product weight (e.g. 1 lb Cu = 20 lb Cu 5% product; 1 lb B = 10 lb B 10% product) for spreader flight physics and DJI export. Course defaults: Ruffin Tuff Cu 5% and AMP Boron 10.
- **`fallGranularHerbicides`** — Product names, `defaultPricePerLbCad`, and `blueBookHint`. Do **not** add default application rates here: Planner 3 intentionally starts with a blank rate so students look it up in the Blue Book. Set `isPlaceholderPrice` to `true` only for unverified placeholder prices.
- **`pastureHerbicides`** — `pricePerAcCad` and `blueBookHint`. Course defaults: Reclaim II ($58.35/ac), Restore II ($44.79/ac), Grazon XC ($65.38/ac). Planner 4 rate and water volume start blank on purpose.
- **`benchmarkRates`** — Update `customRpas*`, `helicopter*`, `spinSpreader*`, `floater*`, `valmar*`, and `commodityPrices` (`wheatPerBu`, `canolaPerBu`, `barleyPerBu`, `hayPerTon`, `grazingPerAum`) plus `defaultDiscountRate`. Also keep `customRpasMobFeeCad`/`minJobCad` consistent with the equipment defaults.
- **`referenceLinks`** — Refresh the Alberta Blue Book link if the URL changes (`https://www.alberta.ca/crop-protection-guide`).

### 1.3 Safe Update Procedure

1. **Keep `id` values stable.** Changing an `id` breaks saved student `.json` files, sample-dataset suggestions, and catalog tests. Add new products with new ids instead of renaming existing ones.
2. Edit `src/data/catalog.json` in a text editor or IDE. Watch JSON commas and quotes — no trailing commas, no comments.
3. Update the `catalogVersion` and `asOf` fields.
4. Run the quality gate locally:

   ```powershell
   npm run typecheck
   npm run test
   npm run build
   ```

   Tests in `src/data/__tests__/catalogHelpers.test.ts`, `src/engine/__tests__/`, and `src/store/__tests__/` verify the catalog loads, merges with student overrides, and that PA 300 reference numbers (Cu/B conversions, pasture herbicide prices, etc.) remain correct. If a deliberate price change breaks a test expecting the old value, update that expectation in the same commit.
5. Preview with `npm run dev`, open **Equipment & Ownership** and each planner, and confirm prices display as intended.
6. Commit and push to `main`:

   ```powershell
   git add src/data/catalog.json
   git commit -m "Update price catalog for <term>"
   git push
   ```

   GitHub Actions rebuilds and deploys the new catalog automatically (see Section 2).

> **Tip:** Test the whole app once as a student after a catalog update — load each sample field, open each planner, and confirm no console errors or `NaN` values appear.

---

## 2. Free Hosting for 40 Concurrent Students

The app is a static site: one small HTML/JS/CSS bundle served from a CDN, with all student data stored locally in each browser's IndexedDB. There is no server, database, login, or per-user backend cost, so 40 students opening the link at the same minute is well within free-tier limits on either host.

### 2.1 GitHub Pages (Primary)

The repo already includes `.github/workflows/deploy.yml`, which runs typecheck → tests → build → deploy on every push to `main`.

**One-time setup:**

1. Open https://github.com/BHBD1986/rpas-job-planner → **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions** (not "Deploy from a branch").
3. Push any commit to `main`, or open **Actions → Deploy to GitHub Pages → Run workflow**.
4. Wait for the green check, then confirm the site loads at:
   **https://bhbd1986.github.io/rpas-job-planner/**

**Notes:**

- `vite.config.ts` uses `base: './'`, so assets load correctly from the `/rpas-job-planner/` subpath with no extra configuration.
- The workflow requires **Settings → Actions → General → Workflow permissions** to allow reading/writing Pages (the workflow itself declares `pages: write` and `id-token: write`).
- Custom domain is optional; HTTPS is provided automatically by GitHub Pages.
- If a deploy fails, check the Actions log first — a failing test or typecheck blocks deployment.

### 2.2 Cloudflare Pages (Free Backup)

Use Cloudflare Pages if GitHub Pages is ever slow or unavailable from campus Wi-Fi.

1. Sign in at https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git**.
2. Authorize GitHub and select the **`BHBD1986/rpas-job-planner`** repository.
3. Configure the build:
   - **Framework preset:** None / Vite (either works)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variable (optional but recommended):** `NODE_VERSION` = `20`
4. Click **Save and Deploy**. The first build takes ~1–2 minutes and gives a free `https://<project>.pages.dev` URL.
5. Every push to `main` redeploys automatically; pull requests get preview URLs.

**Why it works for 40 students:** unlimited static requests and bandwidth on the free plan, global CDN, no cold starts, and no server-side state to overload. Each student's browser holds their own workspace, so concurrent use adds zero backend load.

### 2.3 40-Student Classroom Checklist (Pre-Class)

- [ ] Live GitHub Pages URL opens in Chrome and Edge with a padlock (HTTPS) and no security prompt.
- [ ] Hard-refresh (`Ctrl+F5`) once to confirm the latest deployment is live.
- [ ] Click **Load Sample Field** for all three samples; each populates the map with zones, obstacles, and yield points.
- [ ] Open **Equipment**, toggle DJI T25 / T50 and confirm the >25 kg SFOC callout appears for the T50.
- [ ] Open each of the four planners and confirm there are no console errors and no `NaN` values (Planner 3 rate and Planner 4 rate/water volume should start blank).
- [ ] Test **Save .json → New → Open .json** and confirm fields, overlays, overrides, and scenarios return.
- [ ] Share the link with students (D2L/Brightspace announcement or QR code); tell them to use **Chrome or Edge**, not Internet Explorer or an in-app browser.
- [ ] Remind students: auto-save is per lab PC. **Save .json to OneDrive before leaving.**
- [ ] Optional: test with a student account on a lab PC to confirm OneDrive downloads/uploads are not blocked by policy.

---

## 3. Alberta Blue Book Classroom Tips

The planners are designed so students **must look up rates** rather than accept spoon-fed numbers.

### Why inputs start blank

- **Planner 3 (Fall Granular Herbicide):** product rate starts blank.
- **Planner 4 (Pasture Herbicide):** product rate **and** water volume start blank.

Blank fields show amber Blue Book lookup prompts and never display `NaN`. Flight logistics, costs, and economics stay gated until a valid rate is entered. This mirrors real consulting practice: the label and current Blue Book govern the rate.

### Suggested Lab Flow

1. **Open the Blue Book first.** Have students open the current Alberta Blue Book (Crop Protection Guide) at https://www.alberta.ca/crop-protection-guide alongside the planner.
2. **Find the product section.** For Planner 3, look up Avadex / Edge / Fortress MicroActiv fall granular rates for the target weed and soil texture. For Planner 4, look up Reclaim II (woody), Restore II (non-woody invasive), or Grazon XC rates and the recommended water volume per acre.
3. **Enter rate + water volume, then read the callouts.** For Planner 4, have students vary GPA from 3 to 8 and observe how flight loads, hours, efficacy %, and ROI shift. The **PMRA label callout** and the manual efficacy override are discussion points: chemistry, water volume, and droplet coverage all matter.
4. **Compare spot-zone vs. whole-field.** Toggle the ground comparison (helicopter, spin spreader, floater, Valmar) and discuss mobilization fees, trampling loss, and when owning an RPAS breaks even.
5. **Emphasize label compliance.** Remind students that the Blue Book, product labels, buffer zones, grazing restrictions, and re-entry intervals are the legal standard. The app is a planning and teaching tool — always verify before application.
6. **Check bush/pasture herbicide math.** Course reference prices: Reclaim II `$58.35/ac`, Restore II `$44.79/ac`, Grazon XC `$65.38/ac`. If a student sees a different number, check whether they changed the Price Catalog override.
7. **Micronutrient trap to discuss.** Elemental vs. product weight: `2 lb Cu/ac` = `40 lb product/ac` (Cu 5%), and `1 lb B/ac` = `10 lb product/ac` (B 10%). The exported Shapefile stores product weight (`RATE_KGHA`), not elemental weight — a great calibration-safety teaching point.
8. **Wrap up with export + save.** Have students export the DJI `.zip`, print/preview the PDF report, then click **Save .json** and upload it to OneDrive/D2L before leaving the lab.

### Regulatory Reminders to Reinforce

- **Transport Canada:** Aircraft over 25 kg MTOW (e.g. DJI T40/T50/T100, AUAV A55/A70) trigger advanced operations / SFOC (or applicable Level 1 Complex) considerations and pilot credential requirements. The app shows an amber callout in Equipment and on the Dashboard.
- **Health Canada PMRA:** Pasture herbicide planning must follow label rates, water volumes, grazing/withdrawal restrictions, and setbacks. The PMRA callout stays visible in Planner 4.
- **Verify everything:** Prices and specs in `catalog.json` are educational estimates. Confirm current Canadian dealer quotes and current Blue Book rates every semester.

---

## 4. Troubleshooting & Support

| Symptom | Fix |
| --- | --- |
| Student's fields disappeared | They likely switched lab PCs or cleared browser data. Use **Open .json** with their saved backup. Auto-save is per-browser only. |
| App shows "Something went wrong" | Click **Download Backup .json** first, save it to OneDrive, then click **Reset Local Storage** and reopen the backup. |
| GitHub Pages shows old version | Check the **Actions** tab for a failed workflow, then hard-refresh (`Ctrl+F5`). |
| Planner economics stay blank | Enter the Blue Book rate (and water volume in Planner 4) — blank inputs are intentional. |
| Browser storage warning | Ask the student to **Save .json**, then remove large imported image overlays or yield files from old fields. |
| Need to change prices for one class only | Use the in-app **Price Catalog** modal (student overrides) rather than editing `catalog.json`. |
