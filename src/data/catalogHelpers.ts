import baseCatalogJson from './catalog.json';
import type {
  BenchmarkRates,
  CatalogData,
  CatalogOverrides,
  FallHerbicideSpec,
  MicronutrientSpec,
  PastureHerbicideSpec,
  PastureSeedSpec,
} from '../types/catalog';
import type { AircraftSpec } from '../types/equipment';

/**
 * Course-default catalog exactly as shipped in `catalog.json`.
 * Treat this object as read-only: every helper below returns fresh clones.
 */
export const BASE_CATALOG: CatalogData = baseCatalogJson as CatalogData;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

type Identified = { id: string };

/** Copy base items and merge additions by id: matching ids are replaced in place, new ids are appended. */
function mergeById<T extends Identified>(base: readonly T[], additions?: readonly T[]): T[] {
  const result = base.map((item) => clone(item));
  if (!additions?.length) return result;
  for (const raw of additions) {
    const addition = clone(raw);
    const index = result.findIndex((existing) => existing.id === addition.id);
    if (index >= 0) {
      result[index] = addition;
    } else {
      result.push(addition);
    }
  }
  return result;
}

/** Drop keys whose value is `undefined` so spreads never clobber defaults. */
function definedEntries<T extends object>(obj: T | undefined): Partial<T> {
  const out: Partial<T> = {};
  if (!obj) return out;
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

function applyPatches<T extends Identified>(items: T[], patches?: Record<string, Partial<T>>): T[] {
  if (!patches) return items;
  return items.map((item) => {
    const patch = patches[item.id];
    if (!patch) return item;
    return { ...item, ...clone(definedEntries(patch)), id: item.id };
  });
}

function applyNumericOverrides<T extends Identified>(
  items: T[],
  overrides: Record<string, number> | undefined,
  key: keyof T,
): T[] {
  if (!overrides) return items;
  return items.map((item) => {
    const value = overrides[item.id];
    if (typeof value !== 'number' || !Number.isFinite(value)) return item;
    return { ...item, [key]: value } as T;
  });
}

/**
 * Merge student edits and custom added items over the shipped `catalog.json` defaults.
 * Pure: neither `BASE_CATALOG` nor the `overrides` argument is mutated, and the returned
 * catalog is a fresh deep copy (passing `{}` resets cleanly to defaults).
 */
export function getEffectiveCatalog(overrides: CatalogOverrides = {}): CatalogData {
  const base = clone(BASE_CATALOG);
  const o: CatalogOverrides = overrides ?? {};

  const aircraft = applyPatches<AircraftSpec>(
    mergeById(base.aircraft, o.customAircraft),
    o.aircraftPrices,
  );
  const pastureSeeds = applyNumericOverrides<PastureSeedSpec>(
    mergeById(base.pastureSeeds, o.customSeeds),
    o.seedPrices,
    'defaultPricePerLbCad',
  );
  const micronutrients = applyPatches<MicronutrientSpec>(
    mergeById(base.micronutrients, o.customMicronutrients),
    o.micronutrientOverrides,
  );
  const fallGranularHerbicides = applyNumericOverrides<FallHerbicideSpec>(
    mergeById(base.fallGranularHerbicides, o.customFallHerbicides),
    o.fallHerbicidePrices,
    'defaultPricePerLbCad',
  );
  const pastureHerbicides = applyNumericOverrides<PastureHerbicideSpec>(
    mergeById(base.pastureHerbicides, o.customPastureHerbicides),
    o.pastureHerbicidePrices,
    'pricePerAcCad',
  );

  const { commodityPrices: commodityOverrides, ...rateOverrides } = definedEntries(o.benchmarkRates);
  const benchmarkRates: BenchmarkRates = {
    ...base.benchmarkRates,
    ...rateOverrides,
    commodityPrices: {
      ...base.benchmarkRates.commodityPrices,
      ...definedEntries(commodityOverrides),
    },
  };

  return {
    ...base,
    aircraft,
    pastureSeeds,
    micronutrients,
    fallGranularHerbicides,
    pastureHerbicides,
    benchmarkRates,
  };
}

export function getAircraftById(catalog: CatalogData, id: string): AircraftSpec | undefined {
  return catalog.aircraft.find((item) => item.id === id);
}

export function getSeedById(catalog: CatalogData, id: string): PastureSeedSpec | undefined {
  return catalog.pastureSeeds.find((item) => item.id === id);
}

export function getMicroById(catalog: CatalogData, id: string): MicronutrientSpec | undefined {
  return catalog.micronutrients.find((item) => item.id === id);
}

export function getFallHerbById(catalog: CatalogData, id: string): FallHerbicideSpec | undefined {
  return catalog.fallGranularHerbicides.find((item) => item.id === id);
}

export function getPastureHerbById(catalog: CatalogData, id: string): PastureHerbicideSpec | undefined {
  return catalog.pastureHerbicides.find((item) => item.id === id);
}

function hasContent(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some(hasContent);
  }
  return true;
}

/** True when any student override or custom item is present (empty objects/arrays count as no overrides). */
export function hasOverrides(overrides: CatalogOverrides | null | undefined): boolean {
  if (!overrides || typeof overrides !== 'object') return false;
  return Object.values(overrides).some(hasContent);
}
