import type { FlightInput, FlightResult, LimitingFactor } from '../types/results';
import { LB_TO_KG, SQM_PER_ACRE, US_GAL_TO_L } from './units';

/**
 * Compute RPAS load sizing, dual mass/volume payload limit, ferry/turnaround time,
 * and effective work rate (ac/hr) for sprayer (GPA) or spreader (product lb/ac) operations.
 *
 * CRITICAL: For spreader mode, `productRateLbPerAc` MUST be actual granular product weight,
 * never elemental nutrient weight.
 */
export function computeFlightMetrics(input: FlightInput): FlightResult {
  const emptyResult = (missingReason: string): FlightResult => ({
    isValid: false,
    missingReason,
    limitingFactor: 'mass',
    effectivePayloadKg: 0,
    acresPerLoad: 0,
    loadsRequired: 0,
    totalProductOrWater: 0,
    totalProductOrWaterUnit: input.mode === 'sprayer' ? 'gal' : 'lb',
    totalFlightHours: 0,
    totalFerryHours: 0,
    totalTurnaroundHours: 0,
    totalJobHours: 0,
    effectiveAcPerHr: 0,
  });

  if (!Number.isFinite(input.treatedAcres) || input.treatedAcres <= 0) {
    return emptyResult('Add management zones with positive treatable area first.');
  }

  const density =
    Number.isFinite(input.materialDensityKgPerL) && input.materialDensityKgPerL > 0
      ? input.materialDensityKgPerL
      : 1.0;

  const isSprayer = input.mode === 'sprayer';
  const rawRate = isSprayer ? input.waterVolumeGpa : input.productRateLbPerAc;
  if (rawRate === null || rawRate === undefined || !Number.isFinite(rawRate) || rawRate <= 0) {
    return emptyResult(
      isSprayer
        ? 'Enter water volume (GPA) from the Alberta Blue Book to calculate flight logistics.'
        : 'Enter granular application rate to calculate flight logistics.',
    );
  }

  const massLimitKg = input.aircraft.maxPayloadKg;
  const volLimitL = isSprayer ? input.aircraft.sprayTankL : input.aircraft.spreaderHopperL;
  const swathM = isSprayer ? input.aircraft.spraySwathM : input.aircraft.spreadSwathM;
  const flightSpeedMS = isSprayer ? input.aircraft.spraySpeedMS : input.aircraft.spreadSpeedMS;
  const ferrySpeedMS = input.aircraft.ferrySpeedMS > 0 ? input.aircraft.ferrySpeedMS : flightSpeedMS;

  if (massLimitKg <= 0 || volLimitL <= 0 || swathM <= 0 || flightSpeedMS <= 0) {
    return emptyResult('Selected aircraft is missing payload, hopper/tank, swath, or speed specs.');
  }

  const volMassLimitKg = volLimitL * density;
  const limitingFactor: LimitingFactor = volMassLimitKg < massLimitKg ? 'volume' : 'mass';
  const effectivePayloadKg = Math.min(massLimitKg, volMassLimitKg);

  // Convert applied rate into kg per acre so both modes share the dual mass/volume limit.
  const appliedRateKgPerAc = isSprayer ? rawRate * US_GAL_TO_L * density : rawRate * LB_TO_KG;
  const acresPerLoad = effectivePayloadKg / appliedRateKgPerAc;

  if (!Number.isFinite(acresPerLoad) || acresPerLoad <= 0) {
    return emptyResult('Calculated acres per load is invalid; check aircraft and rate inputs.');
  }

  const loadsRequired = Math.ceil(input.treatedAcres / acresPerLoad);
  const totalProductOrWater = input.treatedAcres * rawRate;

  // Scale active spray/spread flight time strictly over actual treatedAcres (handles partial final load cleanly).
  const totalFlightDistanceM = input.treatedAcres * (SQM_PER_ACRE / swathM);
  const totalFlightHours = totalFlightDistanceM / (flightSpeedMS * 3600);

  const avgFerryDistM = Math.max(0, Number.isFinite(input.avgFerryDistM) ? input.avgFerryDistM : 0);
  const totalFerryHours = (loadsRequired * 2 * avgFerryDistM) / (ferrySpeedMS * 3600);

  // Refill & battery-swap turnaround between loads (n - 1 turnarounds for n loads; 0 if single load).
  const turnaroundMin = Math.max(0, Number.isFinite(input.turnaroundMin) ? input.turnaroundMin : 0);
  const totalTurnaroundHours = (Math.max(0, loadsRequired - 1) * turnaroundMin) / 60;

  const totalJobHours = totalFlightHours + totalFerryHours + totalTurnaroundHours;
  const effectiveAcPerHr = totalJobHours > 0 ? input.treatedAcres / totalJobHours : 0;

  return {
    isValid: true,
    limitingFactor,
    effectivePayloadKg,
    acresPerLoad,
    loadsRequired,
    totalProductOrWater,
    totalProductOrWaterUnit: isSprayer ? 'gal' : 'lb',
    totalFlightHours,
    totalFerryHours,
    totalTurnaroundHours,
    totalJobHours,
    effectiveAcPerHr,
  };
}
