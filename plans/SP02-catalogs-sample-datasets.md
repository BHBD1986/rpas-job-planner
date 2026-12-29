# SP02 — Curated Catalogs & Built-In Prairie Sample Datasets

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP02` |
| **Title** | Curated Catalogs & Built-In Prairie Sample Datasets |
| **Recommended Executor** | **DeepSeek V4.1 via `opencode`** |
| **Depends On** | `SP01` |
| **Blocks** | `SP06`, `SP07`, `SP08` |
| **Estimated Complexity** | Low |

---

## 1. Objective & Scope

Create the single instructor-editable product/equipment/benchmark catalog (`src/data/catalog.json`) with source URLs and `asOf` dates, helper utilities to merge student overrides over course defaults (`src/data/catalogHelpers.ts`), and **3 realistic Western Canadian sample fields** (`src/data/sampleDatasets.ts`) so PA 300 students without farm data can immediately test every map, yield-gap, and planner workflow.

### Out of Scope
- Do NOT modify `src/types/*`, `src/store/*`, or UI components (other than optional smoke test imports).
- Do NOT invent backend fetches or live price scraping. All catalog entries live statically in `src/data/catalog.json`.

---

## 2. Files to Create / Modify

- `src/data/catalog.json`
- `src/data/catalogHelpers.ts`
- `src/data/sampleDatasets.ts`
- `src/data/__tests__/catalogHelpers.test.ts`

---

## 3. Detailed Technical Specification

### 3.1 `src/data/catalog.json` Required Sections
Include `"catalogVersion": "2026-12"`, `"asOf": "2026-12-29"`, and `"disclaimer"` noting prices are educational CAD estimates students may verify and override.

1. **`aircraft`** (all prices CAD, editable, include `sourceUrl` + `asOf`):
   - `dji_t25`: DJI Agras T25 (20 kg spray / 25 kg spread, ~\$18,997 package reference)
   - `dji_t40`: DJI Agras T40 (40 kg spray / 50 kg spread, legacy Canadian baseline)
   - `dji_t50`: DJI Agras T50 (40 L spray / 50 kg spread / 75 L hopper, ~\$24,399 airframe / \$30k–\$37k package; battery DB1560 ~\$2,600–\$3,399; charger C10000 ~\$2,499; D14000iE generator ~\$4,250)
   - `dji_t100`: DJI Agras T100 (heavy-lift preset, editable placeholder flagged "Verify dealer quote")
   - `auav_a55`: AUAV A55 (Canadian-made, Calgary AB — `https://auav.ca/spraying/`, flagged "Enter current quote from auav.ca")
   - `auav_a70`: AUAV A70 (Canadian-made flagship, Calgary AB — `https://auav.ca/spraying/`, flagged "Enter current quote from auav.ca")
   - `custom_aircraft`: Blank/editable template for students to price any other model

2. **`pastureSeeds`** (UFA reference `https://ufa.com/myUFA/Animals/Animal-Nutrition/Range-and-Pasture/c/range-and-pasture` + SpeedyDrone seeding notes `https://www.speedydrone.ca/blogs/dji-agriculture-a-smarter-farm/pasture-overseeding-drone-canada`):
   - Individual species with `id`, `name`, `category` (`legume` | `grass`), `defaultPricePerLbCad`, `suggestedRateMinLbAc`, `suggestedRateMaxLbAc`, `bulkDensityKgPerL`, `broadcastEstablishmentNote`, `sourceUrl`:
     - Red Clover (3–7 lb/ac — easiest/most reliable for frost/broadcast seeding)
     - White Clover (2–3 lb/ac)
     - Birdsfoot Trefoil (3–6 lb/ac)
     - Alfalfa (coated/inoculated, note harder broadcast establishment)
     - Orchardgrass (3–4 lb/ac — harder to establish via broadcast)
     - Meadow Bromegrass
     - Smooth Bromegrass
     - Timothy
     - Sainfoin / Cicer Milkvetch (optional Prairie legume options)
   - Pre-built **Blend Templates** (editable CAD/lb): e.g., *Tame Legume Frost-Seed Mix*, *Dryland Pasture Rejuvenation Mix*, *Lowland/Wet Meadow Mix*.

3. **`micronutrients`** (EXACT prices from user notes — elemental basis!):
   - `ruffin_tuff_cu5`:
     - Name: `Ruffin Tuff Cu 5%`
     - Nutrient: `Cu`
     - `analysisFraction`: `0.05` (5% → **1 lb actual Cu = 20 lb granular product**)
     - `pricePerLbElementCad`: `16.53` (`$16.53 / lb-Cu`, equivalent `$0.8265 / lb product`)
     - `bulkDensityKgPerL`: `1.15` (editable typical granular density)
   - `amp_boron_10`:
     - Name: `AMP Boron 10`
     - Nutrient: `B`
     - `analysisFraction`: `0.10` (10% → **1 lb actual B = 10 lb granular product**)
     - `pricePerLbElementCad`: `12.00` (`$12.00 / lb-B`, equivalent `$1.20 / lb product`)
     - `bulkDensityKgPerL`: `0.95` (editable typical granular density)
   - `custom_micro`: Editable template

4. **`fallGranularHerbicides`** (crop land ahead of heavy harrows; rates intentionally NOT pre-filled in planner):
   - `avadex_microactiv` (Avadex MicroActiv — Wild oats / grassy weeds)
   - `edge_microactiv` (Edge MicroActiv — Cleavers, kochia, hemp-nettle, foxtail)
   - `fortress_microactiv` (Fortress MicroActiv — Wild oats + broadleaf)
   - `custom_fall_herb`: Editable template
   - Mark prices with `isPlaceholder: true` & note `"Confirm local retail price & look up rate in Alberta Blue Book"`.

5. **`pastureHerbicides`** (EXACT prices from user notes; rates & water volumes start BLANK in planner):
   - `reclaim_ii`: Name `Reclaim II`, target `woody` (woody brush control), `pricePerAcCad`: `58.35` (corrected from `58.353`), `blueBookHint`: `"Look up woody brush rate & aerial water volume in Alberta Blue Book"`
   - `restore_ii`: Name `Restore II`, target `invasive_weed` (non-woody invasive weeds in pasture), `pricePerAcCad`: `44.79`
   - `grazon_xc`: Name `Grazon XC`, target `woody` (woody brush control), `pricePerAcCad`: `65.38`
   - `custom_pasture_herb`: Editable template

6. **`benchmarkRates`** (editable CAD/ac defaults with source attribution):
   - Custom RPAS spraying (`$18/ac`), Custom RPAS spreading (`$16/ac`), Custom RPAS pasture seeding (`$16.50/ac`, note SpeedyDrone `$15–$18/ac` + `$500` min job)
   - Helicopter pasture application (`$45/ac` + `$750` mobilization)
   - Custom Ground Spin Spreader (`$9.50/ac` + `$250` mobilization)
   - Custom Ground Floater (`$11.00/ac` + `$300` mobilization)
   - Custom Valmar / Pneumatic Applicator (`$12.50/ac` + `$350` mobilization)
   - Commodity defaults: Hard Red Spring Wheat (`$/bu`), Canola (`$/bu`), Feed Barley (`$/bu`), Grass/Alfalfa Hay (`$/ton`), Grazing (`$/AUM`), discount rate (`5%`).

### 3.2 `src/data/catalogHelpers.ts`
Pure helper functions:
- `getEffectiveCatalog(overrides: CatalogOverrides): CatalogData` — merges student edits and custom added items over `catalog.json` cleanly without mutating the base import.
- `getAircraftById(catalog, id)`, `getSeedById(catalog, id)`, `getMicroById(catalog, id)`, `getFallHerbById(catalog, id)`, `getPastureHerbById(catalog, id)`.
- `hasOverrides(overrides): boolean`.

### 3.3 `src/data/sampleDatasets.ts`
Create **3 compact, realistic Prairie sample fields** (valid WGS84 GeoJSON polygons near real ag areas, small enough to load instantly):
1. **Vermilion AB — Quarter Section Crop (`NE-32-50-06-W4`)** (~155 gross ac, slough + powerline obstacles, 2 localized Cu/B deficiency zones, 1 wild-oat patch, plus synthetic yield point grid GeoJSON showing clear lower yield inside the zones vs. surrounding field so Yield-Gap auto-calc works out of the box).
2. **Lloydminster / SK Border — Rolling Tame Pasture (`SW-14-49-28-W3`)** (~140 gross ac, wet draw & bush clump obstacles, 3 zones: thin hilltops for frost-seeding clover, woody willow encroachment for Reclaim II/Grazon XC, invasive weed patch for Restore II).
3. **Brandon MB — Grain Rotation Field (`SE-20-10-19-W1`)** (~152 gross ac, shelterbelt & drainage setback, localized sandy ridge deficiency zone + weed patch, synthetic yield points).

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1)

```text
You are executing Subplan SP02 (Curated Catalogs & Sample Datasets) for the PA 300 RPAS Job Planner.
First read plans/SP02-catalogs-sample-datasets.md, src/types/catalog.ts, src/types/equipment.ts, src/types/workspace.ts, and src/types/layers.ts.
Create ONLY these files:
- src/data/catalog.json
- src/data/catalogHelpers.ts
- src/data/sampleDatasets.ts
- src/data/__tests__/catalogHelpers.test.ts

Do NOT modify any files in src/types/, src/store/, or src/components/.
Double-check exact values from the spec:
- Ruffin Tuff Cu 5%: analysisFraction 0.05, pricePerLbElementCad 16.53 (1 lb Cu = 20 lb product)
- AMP Boron 10: analysisFraction 0.10, pricePerLbElementCad 12.00 (1 lb B = 10 lb product)
- Reclaim II: 58.35/ac, Restore II: 44.79/ac, Grazon XC: 65.38/ac
- Mixing system default mentioned in comments/metadata: $10,000 CAD
- All GeoJSON polygons in sampleDatasets.ts must be closed valid WGS84 [lon, lat] rings around AB (W4), SK (W3), and MB (W1).

When done, run: npm run typecheck; npm run test; npm run build
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] `catalog.json` parses cleanly and validates every required field.
- [ ] Exact micronutrient and pasture herbicide prices match the spec.
- [ ] `catalogHelpers.test.ts` tests merging overrides, adding custom items, and resetting to defaults (zero mutation of base JSON).
- [ ] All 3 sample fields have closed GeoJSON rings with correct Prairie lon/lat coordinates (`lon` roughly `-111` to `-99`, `lat` roughly `49.8` to `53.4`).
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
