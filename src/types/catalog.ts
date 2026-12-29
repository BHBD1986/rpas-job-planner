import type { AircraftSpec } from './equipment';

export type SeedCategory = 'legume' | 'grass';

export interface PastureSeedSpec {
  id: string;
  name: string;
  category: SeedCategory;
  defaultPricePerLbCad: number;
  suggestedRateMinLbAc: number;
  suggestedRateMaxLbAc: number;
  bulkDensityKgPerL: number;
  broadcastEstablishmentNote: string;
  sourceUrl: string;
}

export interface PastureBlendSpecies {
  speciesId: string;
  lbPerAc: number;
}

export interface PastureBlendTemplate {
  id: string;
  name: string;
  description: string;
  species: PastureBlendSpecies[];
}

export type MicronutrientElement = 'Cu' | 'B' | 'Zn' | 'Mn' | 'Other';

export interface MicronutrientSpec {
  id: string;
  name: string;
  nutrient: MicronutrientElement;
  /** Fraction of active elemental nutrient in granular product (e.g. 0.05 for 5% Cu). */
  analysisFraction: number;
  /** Price per lb of ACTUAL elemental nutrient (e.g. $16.53/lb Cu). */
  pricePerLbElementCad: number;
  bulkDensityKgPerL: number;
  notes?: string;
}

export interface FallHerbicideSpec {
  id: string;
  name: string;
  targetWeeds: string;
  defaultPricePerLbCad: number;
  bulkDensityKgPerL: number;
  isPlaceholderPrice: boolean;
  blueBookHint: string;
}

export type PastureHerbicideTarget = 'woody' | 'invasive_weed' | 'broad_spectrum';

export interface PastureHerbicideSpec {
  id: string;
  name: string;
  targetType: PastureHerbicideTarget;
  pricePerAcCad: number;
  blueBookHint: string;
}

export interface CommodityPriceDefaults {
  wheatPerBu: number;
  canolaPerBu: number;
  barleyPerBu: number;
  hayPerTon: number;
  grazingPerAum: number;
}

export interface BenchmarkRates {
  customRpasSprayPerAc: number;
  customRpasSpreadPerAc: number;
  customRpasSeedPerAc: number;
  customRpasMinJobCad: number;
  customRpasMobFeeCad: number;
  helicopterPerAc: number;
  helicopterMobFeeCad: number;
  spinSpreaderPerAc: number;
  spinSpreaderMobFeeCad: number;
  floaterPerAc: number;
  floaterMobFeeCad: number;
  valmarPerAc: number;
  valmarMobFeeCad: number;
  commodityPrices: CommodityPriceDefaults;
  defaultDiscountRate: number;
}

export interface CatalogReferenceLinks {
  auav: string;
  ufaPastureSeed: string;
  speedyDroneOverseeding: string;
  albertaBlueBook: string;
}

export interface CatalogData {
  catalogVersion: string;
  asOf: string;
  disclaimer: string;
  referenceLinks: CatalogReferenceLinks;
  aircraft: AircraftSpec[];
  pastureSeeds: PastureSeedSpec[];
  pastureBlends: PastureBlendTemplate[];
  micronutrients: MicronutrientSpec[];
  fallGranularHerbicides: FallHerbicideSpec[];
  pastureHerbicides: PastureHerbicideSpec[];
  benchmarkRates: BenchmarkRates;
}

export interface CatalogOverrides {
  aircraftPrices?: Record<string, Partial<AircraftSpec>>;
  customAircraft?: AircraftSpec[];
  seedPrices?: Record<string, number>;
  customSeeds?: PastureSeedSpec[];
  micronutrientOverrides?: Record<
    string,
    Partial<Pick<MicronutrientSpec, 'pricePerLbElementCad' | 'analysisFraction' | 'bulkDensityKgPerL'>>
  >;
  customMicronutrients?: MicronutrientSpec[];
  fallHerbicidePrices?: Record<string, number>;
  customFallHerbicides?: FallHerbicideSpec[];
  pastureHerbicidePrices?: Record<string, number>;
  customPastureHerbicides?: PastureHerbicideSpec[];
  benchmarkRates?: Partial<Omit<BenchmarkRates, 'commodityPrices'>> & {
    commodityPrices?: Partial<CommodityPriceDefaults>;
  };
}
