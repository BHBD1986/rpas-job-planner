import type { EquipmentProfile, FarmWorkspace } from '../types';

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultEquipmentProfile(): EquipmentProfile {
  return {
    mode: 'own',
    ownership: {
      aircraftId: 'dji_t50',
      includeSprayKit: true,
      includeSpreaderKit: true,
      batteryCount: 3,
      batteryPriceOverrideCad: null,
      chargerPriceCad: 2499,
      generatorPriceCad: 4250,
      mixingSystemCad: 10000,
      truckTrailerOverrideCad: 0,
      totalAnnualFarmAcres: 1000,
      usefulLifeYears: 5,
      salvageValuePct: 0.25,
      interestRate: 0.07,
      annualInsuranceCad: 2200,
      annualRepairsFixedCad: 1200,
      annualLicensingSfocCad: 800,
      annualStorageCad: 400,
      operatorWagePerHr: 38,
      genFuelLPerHr: 4.5,
      fuelPricePerL: 1.55,
      variableMaintPerHr: 12,
      flightCyclesPerHr: 4,
      turnaroundMin: 3.5,
    },
    customRpas: {
      sprayRatePerAc: 18,
      spreadRatePerAc: 16,
      seedingRatePerAc: 16.5,
      mobilizationFeeCad: 200,
      minimumJobCad: 500,
    },
  };
}

export function createDefaultWorkspace(): FarmWorkspace {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: createId('ws'),
    farmName: 'My PA 300 Farm',
    studentName: '',
    studentId: '',
    termLabel: 'Winter 2027',
    units: 'imperial',
    equipment: createDefaultEquipmentProfile(),
    catalogOverrides: {},
    fields: [],
    activeFieldId: null,
    activeScenarioId: null,
    updatedAt: now,
  };
}
