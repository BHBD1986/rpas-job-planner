# SP03 — Pure Calculation Engines & Vitest Unit Test Suite

| Field | Value |
| --- | --- |
| **Subplan ID** | `SP03` |
| **Title** | Pure Calculation Engines & Vitest Unit Test Suite |
| **Recommended Executor** | **Split:** Antigravity (core engines `src/engine/*.ts`) + **DeepSeek V4.1 via `opencode`** (comprehensive Vitest suite `src/engine/__tests__/*.test.ts`) |
| **Depends On** | `SP01` (and consumes `CatalogData` shape from `SP02`) |
| **Blocks** | `SP06`, `SP07`, `SP08`, `SP09` |
| **Estimated Complexity** | High |

---

## 1. Objective & Scope

Build the **100% pure TypeScript, zero-DOM/zero-React** math layer powering every cost, flight-time, efficacy, yield-gap, and ROI calculation in the app, backed by a strict Vitest unit test suite covering edge cases (zero acres, blank Blue Book inputs, partial final loads, negative break-even, Imperial↔Metric round-trips).

### Out of Scope
- Do NOT import React, Leaflet, Zustand, or browser APIs inside `src/engine/`.
- Do NOT build UI components or map geometry parsers here.

---

## 2. Files to Create / Modify

**Antigravity:**
- `src/engine/index.ts`
- `src/engine/units.ts`
- `src/engine/ownershipEngine.ts`
- `src/engine/flightPhysicsEngine.ts`
- `src/engine/efficacyModel.ts`
- `src/engine/economicsEngine.ts`
- `src/engine/plannerMath.ts`

**DeepSeek V4.1 via `opencode`:**
- `src/engine/__tests__/units.test.ts`
- `src/engine/__tests__/ownershipEngine.test.ts`
- `src/engine/__tests__/flightPhysicsEngine.test.ts`
- `src/engine/__tests__/efficacyModel.test.ts`
- `src/engine/__tests__/economicsEngine.test.ts`
- `src/engine/__tests__/plannerMath.test.ts`

---

## 3. Detailed Technical Specification

### 3.1 `src/engine/units.ts`
Exact constants & bidirectional converters:
- `ACRES_TO_HA = 0.40468564224`
- `LB_TO_KG = 0.45359237`
- `LB_AC_TO_KG_HA = 1.120851156`
- `US_GAL_TO_L = 3.785411784`
- `GPA_TO_L_HA = 9.353956`
- `FT_TO_M = 0.3048`
- `MI_TO_M = 1609.344`
- `SHORT_TON_TO_TONNE = 0.90718474`
- Formatting helpers (`formatArea`, `formatRate`, `formatCurrency`, `formatHours`, `formatVolume`) respecting `UnitSystem`.

### 3.2 `src/engine/ownershipEngine.ts`
- `computeOwnershipCosts(params: OwnershipParams, aircraft: AircraftSpec, effectiveWorkRateAcPerHr: number, customRatePerAc: number): OwnershipCostResult`
  - Computes itemized CapEx: `airframe`, `payloadKits`, `batteries`, `charger`, `generator`, `mixingSystem`, `truckTrailer`, `totalCapEx`.
  - Computes itemized Annual Fixed Costs: `depreciation`, `interest`, `insurance`, `repairsFixed`, `licensingSfoc`, `storage`, `totalAnnualFixed`.
  - `fixedCostPerAc = totalAnnualFixed / max(totalAnnualFarmAcres, 1)`.
  - Computes Variable Hourly Costs: `operatorWage`, `generatorFuel`, `batteryCycleReserve`, `variableMaint`, `totalVariablePerHr`.
  - `variableCostPerAc = effectiveWorkRateAcPerHr > 0 ? totalVariablePerHr / effectiveWorkRateAcPerHr : 0`.
  - `totalCostPerAc = fixedCostPerAc + variableCostPerAc`.
  - `breakEvenAcres`: `null` (with `breakEvenStatus: 'never'`) if `customRatePerAc <= variableCostPerAc`, else `totalAnnualFixed / (customRatePerAc - variableCostPerAc)`.
- `generateBreakEvenSeries(result: OwnershipCostResult, customRatePerAc: number, maxAcres?: number): BreakEvenPoint[]` — generates 25–40 chart points from 100 ac up to `max(2.5 * breakEvenAcres, 2500)` ac.

### 3.3 `src/engine/flightPhysicsEngine.ts`
- `computeFlightMetrics(input: FlightInput): FlightResult`
  - Handles both `mode: 'sprayer'` (liquid: `waterVolumeGpa`, density `~1.0 kg/L` water + slight product weight if desired) and `mode: 'spreader'` (dry granular: `productRateLbPerAc` — **never elemental rate!** — and `materialDensityKgPerL`).
  - Dual limit:
    - `massLimitKg = aircraft.maxPayloadKg`
    - `volLimitL = mode === 'sprayer' ? aircraft.sprayTankL : aircraft.spreaderHopperL`
    - `effectiveProductKg = Math.min(massLimitKg, volLimitL * materialDensityKgPerL)`
    - Report `limitingFactor: 'mass' | 'volume'`.
  - Exact partial final load handling:
    - `fullLoads = Math.floor(treatedAcres / acresPerLoad)`
    - `remainderAcres = treatedAcres - fullLoads * acresPerLoad`
    - Total `loadsRequired = Math.ceil(treatedAcres / acresPerLoad)` (0 if `treatedAcres <= 0` or `rate <= 0`).
    - Sum spray/spread flight time strictly over `treatedAcres` (not over-rounded full loads), ferry time over `loadsRequired` round-trips, turnaround over `max(loadsRequired - 1, 0)` refills (plus optional initial load setup).
  - Returns `{ isValid, missingReason?, limitingFactor, acresPerLoad, loadsRequired, totalProductOrWater, totalFlightHours, totalFerryHours, totalTurnaroundHours, totalJobHours, effectiveAcPerHr }`.
  - Gracefully returns `{ isValid: false, missingReason: 'Enter application rate / water volume from Alberta Blue Book' }` when rate or water volume is `null` or `<= 0`.

### 3.4 `src/engine/efficacyModel.ts`
- Default curve calibrated for Prairie brush/pasture herbicide spraying:
  - `minEfficacy = 0.45`, `maxEfficacy = 0.96`, `refMinGpa = 1.0`, `k = 0.42` (editable curve params).
  - `gpa = 2` → ~`62.5%`, `gpa = 3` → ~`74.0%`, `gpa = 5` → ~`86.5%`, `gpa = 8` → ~`93.3%`, `gpa = 10` → ~`94.8%`.
- `computeEfficacyFactor(waterVolumeGpa, manualOverridePct?, curveParams?): { factor: number, source: 'model' | 'override' }`.
- `generateEfficacyCurveSeries(maxGpa = 12): EfficacyPoint[]` for Recharts visualization.

### 3.5 `src/engine/economicsEngine.ts`
- `computeMultiYearEconomics(initialTotalCostCad: number, annualBenefitCad: number, params: MultiYearEconParams): MultiYearEconResult`
  - Returns `cashFlowByYear` (year 0..H cumulative nominal & discounted), `totalNominalBenefit`, `pvBenefits`, `npv`, `netGainNominal`, `roiPct`, `bcr`, `simplePaybackYears` (`null` if `annualBenefitCad <= 0`).
  - Handles `initialTotalCostCad === 0` safely (no `NaN` or `Infinity`).

### 3.6 `src/engine/plannerMath.ts`
Unified calculators returning both **per-zone breakdown** and **whole-field summary + comparison rows**:
1. `convertElementalToProduct(elementalRateLbPerAc, analysisFraction, pricePerLbElementCad)`:
   - For Cu 5% at 2 lb Cu/ac → `40 lb product/ac`, `$33.06/ac`, `$0.8265/lb product`.
   - For B 10% at 1 lb B/ac → `10 lb product/ac`, `$12.00/ac`, `$1.20/lb product`.
2. `computePastureSeedScenario(...)`: sums multi-species lb/ac and $/ac per zone; computes weighted average spreader rate for flight physics; compares Owned RPAS vs. Custom RPAS vs. Helicopter vs. Do-Nothing.
3. `computeMicronutrientScenario(...)`: converts elemental → product per zone; passes **product** weight into flight physics; supports Spot-Zone vs. Whole-Field broadcast toggle for Custom Spin Spreader / Floater + mobilization fee + trampling loss % (`grossFieldAcres * cropValuePerAc * tramplingLossPct`).
4. `computeFallHerbicideScenario(...)`: flags zones with `productRateLbPerAc === null` as incomplete (Blue Book lookup needed); supports Spot-Zone vs. Whole-Field comparison vs. Custom Spin Spreader / Floater / Valmar + mobilization fee.
5. `computePastureHerbicideScenario(...)`: flags zones with `productRatePerAc === null` or `waterVolumeGpa === null` as incomplete; applies `efficacyModel` (or manual override) to forage gain; compares Owned RPAS vs. Custom RPAS vs. Helicopter vs. Do-Nothing.

---

## 4. Copy-Paste Prompt Block for `opencode` (DeepSeek V4.1) — *Unit Test Suite Phase*

> Run this **after** Antigravity has written `src/engine/*.ts`.

```text
You are executing the Vitest unit-test phase of Subplan SP03 for the PA 300 RPAS Job Planner.
Read plans/SP03-calculation-engines.md and all files in src/engine/.
Create comprehensive Vitest unit tests ONLY in src/engine/__tests__/:
- units.test.ts
- ownershipEngine.test.ts
- flightPhysicsEngine.test.ts
- efficacyModel.test.ts
- economicsEngine.test.ts
- plannerMath.test.ts

Do NOT modify any production files in src/engine/ unless you discover a genuine bug — if you do, STOP and report the exact failing formula instead of silently changing the math.
Must explicitly verify:
- Ruffin Tuff Cu 5%: 1 lb actual Cu = 20 lb product, $16.53/lb Cu = $0.8265/lb product
- AMP Boron 10: 1 lb actual B = 10 lb product, $12.00/lb B = $1.20/lb product
- Both mass-limited and volume-limited aircraft load cases
- Partial final load time scaling
- Null Blue Book inputs returning isValid: false cleanly
- Break-even returning null when customRate <= variableCostPerAc
- NPV/ROI/BCR/Payback with 0 cost, 0 benefit, and 5-year / 10-year horizons
- Spot-zone vs Whole-field comparison including mobilization fee and trampling loss

When done, run: npm run typecheck; npm run test
and report the output.
```

---

## 5. Verification & Acceptance Criteria
- [ ] Zero React, Leaflet, or browser imports anywhere in `src/engine/`.
- [ ] All 6 Vitest test files pass with zero skipped tests.
- [ ] Hand-checked spot verification matches spreadsheet formulas to within `0.01`.
- [ ] `npm run typecheck; npm run test; npm run build` all pass.
