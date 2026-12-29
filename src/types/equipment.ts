export type EquipmentMode = 'own' | 'custom_rpas';

export type ApplicationMode = 'spreader' | 'sprayer';

export interface AircraftSpec {
  id: string;
  manufacturer: string;
  model: string;
  country: string;
  maxPayloadKg: number;
  sprayTankL: number;
  spreaderHopperL: number;
  spraySwathM: number;
  spreadSwathM: number;
  spraySpeedMS: number;
  spreadSpeedMS: number;
  ferrySpeedMS: number;
  mtoWeightKg: number;
  baseAirframeCad: number;
  sprayKitCad: number;
  spreaderKitCad: number;
  batteryModel: string;
  batteryPriceCad: number;
  recommendedBatteries: number;
  batteryRatedCycles: number;
  chargerPriceCad: number;
  recommendedGeneratorCad: number;
  sourceUrl: string;
  asOf: string;
  quoteNote?: string;
}

export interface OwnershipParams {
  aircraftId: string;
  customAircraftOverride?: Partial<AircraftSpec>;
  includeSprayKit: boolean;
  includeSpreaderKit: boolean;
  batteryCount: number;
  batteryPriceOverrideCad?: number | null;
  chargerPriceCad: number;
  generatorPriceCad: number;
  mixingSystemCad: number;
  truckTrailerOverrideCad: number;
  totalAnnualFarmAcres: number;
  usefulLifeYears: number;
  salvageValuePct: number;
  interestRate: number;
  annualInsuranceCad: number;
  annualRepairsFixedCad: number;
  annualLicensingSfocCad: number;
  annualStorageCad: number;
  operatorWagePerHr: number;
  genFuelLPerHr: number;
  fuelPricePerL: number;
  variableMaintPerHr: number;
  flightCyclesPerHr: number;
  turnaroundMin: number;
}

export interface CustomRpasParams {
  sprayRatePerAc: number;
  spreadRatePerAc: number;
  seedingRatePerAc: number;
  mobilizationFeeCad: number;
  minimumJobCad: number;
}

export interface EquipmentProfile {
  mode: EquipmentMode;
  ownership: OwnershipParams;
  customRpas: CustomRpasParams;
}
