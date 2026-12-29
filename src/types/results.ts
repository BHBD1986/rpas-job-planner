import type { AircraftSpec, ApplicationMode } from './equipment';

export interface CapExBreakdown {
  airframe: number;
  payloadKits: number;
  batteries: number;
  charger: number;
  generator: number;
  mixingSystem: number;
  truckTrailer: number;
  totalCapEx: number;
}

export interface AnnualFixedBreakdown {
  depreciation: number;
  interest: number;
  insurance: number;
  repairsFixed: number;
  licensingSfoc: number;
  storage: number;
  totalAnnualFixed: number;
}

export interface VariableHourlyBreakdown {
  operatorWage: number;
  generatorFuel: number;
  batteryCycleReserve: number;
  variableMaint: number;
  totalVariablePerHr: number;
}

export type BreakEvenStatus = 'ok' | 'never';

export interface OwnershipCostResult {
  capEx: CapExBreakdown;
  annualFixed: AnnualFixedBreakdown;
  variableHourly: VariableHourlyBreakdown;
  salvageValueCad: number;
  annualAcres: number;
  effectiveWorkRateAcPerHr: number;
  fixedCostPerAc: number;
  variableCostPerAc: number;
  totalCostPerAc: number;
  breakEvenAcres: number | null;
  breakEvenStatus: BreakEvenStatus;
  breakEvenReason?: string;
}

export interface BreakEvenPoint {
  acres: number;
  ownedTotalPerAc: number;
  ownedVariablePerAc: number;
  customPerAc: number;
}

export interface FlightInput {
  mode: ApplicationMode;
  aircraft: AircraftSpec;
  treatedAcres: number;
  /** Product application rate in lb/ac for spreader mode (NOT elemental nutrient rate). */
  productRateLbPerAc?: number | null;
  /** Liquid spray carrier volume in US gal/ac (GPA) for sprayer mode. */
  waterVolumeGpa?: number | null;
  /** Bulk density in kg/L (granular product or liquid ~1.0 kg/L). */
  materialDensityKgPerL: number;
  avgFerryDistM: number;
  turnaroundMin: number;
}

export type LimitingFactor = 'mass' | 'volume';

export interface FlightResult {
  isValid: boolean;
  missingReason?: string;
  limitingFactor: LimitingFactor;
  effectivePayloadKg: number;
  acresPerLoad: number;
  loadsRequired: number;
  /** Total granular product (lb) for spreader or total spray water (US gal) for sprayer. */
  totalProductOrWater: number;
  totalProductOrWaterUnit: 'lb' | 'gal';
  totalFlightHours: number;
  totalFerryHours: number;
  totalTurnaroundHours: number;
  totalJobHours: number;
  effectiveAcPerHr: number;
}

export interface EfficacyCurveParams {
  minEfficacy: number;
  maxEfficacy: number;
  refMinGpa: number;
  k: number;
}

export interface EfficacyPoint {
  gpa: number;
  efficacyPct: number;
}

export interface CashFlowYear {
  year: number;
  annualCost: number;
  annualBenefit: number;
  netCashFlow: number;
  cumulativeNominal: number;
  discountedNetCashFlow: number;
  cumulativeDiscounted: number;
}

export interface MultiYearEconResult {
  horizonYears: number;
  discountRate: number;
  initialTotalCostCad: number;
  annualBenefitCad: number;
  totalNominalBenefitCad: number;
  pvBenefitsCad: number;
  npvCad: number;
  netGainNominalCad: number;
  roiPct: number | null;
  bcr: number | null;
  simplePaybackYears: number | null;
  cashFlowByYear: CashFlowYear[];
}

export interface ComparisonRow {
  id: string;
  label: string;
  treatedAcres: number;
  productCostCad: number;
  applicationCostCad: number;
  mobilizationCostCad: number;
  tramplingLossCad: number;
  totalCostCad: number;
  costPerTreatedAc: number;
  annualBenefitCad: number;
  npvCad: number;
  roiPct: number | null;
  simplePaybackYears: number | null;
  isIncomplete?: boolean;
  note?: string;
}

export interface ZonePlanResult {
  zoneId: string;
  zoneName: string;
  netAreaAcres: number;
  productName: string;
  /** Applied rate used for flight physics and DJI export (product lb/ac for spreaders, rate/ac for sprayers). */
  appliedProductRatePerAc: number | null;
  elementalRateLbPerAc?: number | null;
  analysisFraction?: number | null;
  pricePerLbElementCad?: number | null;
  pricePerLbProductCad?: number | null;
  waterVolumeGpa?: number | null;
  efficacyFactor?: number | null;
  efficacySource?: 'model' | 'override' | null;
  productCostPerAc: number;
  totalProductCostCad: number;
  totalProductQty: number;
  expectedAnnualBenefitCad: number;
  isIncomplete: boolean;
  missingReason?: string;
}

export interface ScenarioCalculationResult {
  isComplete: boolean;
  missingReasons: string[];
  totalTreatedAcres: number;
  totalProductCostCad: number;
  weightedProductRateLbPerAc: number | null;
  weightedWaterVolumeGpa: number | null;
  flight: FlightResult;
  ownership: OwnershipCostResult;
  customRpasApplicationCostCad: number;
  ownedApplicationCostCad: number;
  totalOwnedJobCostCad: number;
  totalCustomJobCostCad: number;
  totalAnnualBenefitCad: number;
  economicsOwned: MultiYearEconResult;
  economicsCustom: MultiYearEconResult;
  zones: ZonePlanResult[];
  comparisonRows: ComparisonRow[];
  spotVsWholeFieldProductSavingsCad?: number;
}
