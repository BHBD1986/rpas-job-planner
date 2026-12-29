export type PlannerType =
  | 'pasture_seed'
  | 'micronutrient'
  | 'fall_herbicide'
  | 'pasture_herbicide';

export type AlternativeMode =
  | 'do_nothing'
  | 'helicopter'
  | 'custom_spin_spreader'
  | 'custom_floater'
  | 'custom_valmar';

export type CommodityUnit = 'bu' | 'ton' | 'AUM';

export type ForageUnit = 'ton' | 'AUM';

export interface MultiYearEconParams {
  horizonYears: number;
  discountRate: number;
  commodityName: string;
  commodityPricePerUnit: number;
  commodityUnit: CommodityUnit;
}

export interface AlternativeParams {
  selected: AlternativeMode;
  applyWholeField: boolean;
  customRatePerAc: number;
  mobilizationFeeCad: number;
  tramplingLossPct: number;
  cropValuePerAc: number;
}

export interface PastureSeedSpeciesRate {
  speciesId: string;
  lbPerAc: number;
  priceOverrideCad?: number | null;
}

export interface PastureSeedZoneConfig {
  zoneId: string;
  speciesMix: PastureSeedSpeciesRate[];
  expectedForageGainPerYr: number;
  forageUnit: ForageUnit;
}

export interface MicronutrientZoneConfig {
  zoneId: string;
  productId: string;
  elementalRateLbPerAc: number | null;
  soilTestPpm?: number | null;
  expectedYieldGainBuPerAc: number | null;
  yieldGainAutoCalculated: boolean;
}

export interface FallHerbicideZoneConfig {
  zoneId: string;
  productId: string;
  /** Intentionally starts null so students look up label rates in the Alberta Blue Book. */
  productRateLbPerAc: number | null;
  weedTargetNotes: string;
  expectedYieldGainBuPerAc: number | null;
  yieldGainAutoCalculated: boolean;
}

export interface PastureHerbicideZoneConfig {
  zoneId: string;
  productId: string;
  /** Intentionally starts null so students look up label rates in the Alberta Blue Book. */
  productRatePerAc: number | null;
  /** Intentionally starts null so students look up aerial water volume in the Alberta Blue Book. */
  waterVolumeGpa: number | null;
  manualEfficacyOverridePct: number | null;
  expectedForageGainPerYr: number;
  forageUnit: ForageUnit;
}

interface ScenarioBase {
  id: string;
  fieldId: string;
  name: string;
  econ: MultiYearEconParams;
  alternative: AlternativeParams;
  notes: string;
  updatedAt: string;
}

export interface PastureSeedScenario extends ScenarioBase {
  plannerType: 'pasture_seed';
  zonesConfig: PastureSeedZoneConfig[];
}

export interface MicronutrientScenario extends ScenarioBase {
  plannerType: 'micronutrient';
  zonesConfig: MicronutrientZoneConfig[];
}

export interface FallHerbicideScenario extends ScenarioBase {
  plannerType: 'fall_herbicide';
  zonesConfig: FallHerbicideZoneConfig[];
}

export interface PastureHerbicideScenario extends ScenarioBase {
  plannerType: 'pasture_herbicide';
  zonesConfig: PastureHerbicideZoneConfig[];
}

export type ScenarioRecord =
  | PastureSeedScenario
  | MicronutrientScenario
  | FallHerbicideScenario
  | PastureHerbicideScenario;
