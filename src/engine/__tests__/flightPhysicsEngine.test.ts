import { describe, expect, it } from 'vitest';
import { getEffectiveCatalog, getAircraftById } from '../../data/catalogHelpers';
import type { AircraftSpec } from '../../types/equipment';
import { computeFlightMetrics } from '../flightPhysicsEngine';
import { SQM_PER_ACRE, US_GAL_TO_L } from '../units';

function makeAircraft(overrides: Partial<AircraftSpec> = {}): AircraftSpec {
  return {
    id: 'test_aircraft',
    manufacturer: 'Test',
    model: 'Test RPAS',
    country: 'CA',
    maxPayloadKg: 50,
    sprayTankL: 40,
    spreaderHopperL: 75,
    spraySwathM: 10,
    spreadSwathM: 10,
    spraySpeedMS: 10,
    spreadSpeedMS: 10,
    ferrySpeedMS: 12,
    mtoWeightKg: 100,
    baseAirframeCad: 0,
    sprayKitCad: 0,
    spreaderKitCad: 0,
    batteryModel: 'Test Battery',
    batteryPriceCad: 1000,
    recommendedBatteries: 2,
    batteryRatedCycles: 1000,
    chargerPriceCad: 500,
    recommendedGeneratorCad: 1000,
    sourceUrl: '',
    asOf: '',
    ...overrides,
  };
}

describe('computeFlightMetrics dual payload limits', () => {
  it('reports mass-limited when payload capacity is the tighter limit', () => {
    const result = computeFlightMetrics({
      mode: 'spreader',
      aircraft: makeAircraft({ maxPayloadKg: 50, spreaderHopperL: 100 }),
      treatedAcres: 11,
      productRateLbPerAc: 20,
      materialDensityKgPerL: 0.7, // 100 L x 0.7 = 70 kg > 50 kg payload
      avgFerryDistM: 200,
      turnaroundMin: 5,
    });

    expect(result.isValid).toBe(true);
    expect(result.limitingFactor).toBe('mass');
    expect(result.effectivePayloadKg).toBe(50);
    expect(result.acresPerLoad).toBeCloseTo(50 / (20 * 0.45359237), 8);
    expect(result.loadsRequired).toBe(2);
    expect(result.totalProductOrWater).toBe(220);
    expect(result.totalProductOrWaterUnit).toBe('lb');
  });

  it('reports volume-limited when the hopper/tank volume is the tighter limit', () => {
    const spreader = computeFlightMetrics({
      mode: 'spreader',
      aircraft: makeAircraft({ maxPayloadKg: 50, spreaderHopperL: 40 }),
      treatedAcres: 10,
      productRateLbPerAc: 20,
      materialDensityKgPerL: 1.0, // 40 L x 1.0 = 40 kg < 50 kg payload
      avgFerryDistM: 200,
      turnaroundMin: 5,
    });

    expect(spreader.isValid).toBe(true);
    expect(spreader.limitingFactor).toBe('volume');
    expect(spreader.effectivePayloadKg).toBe(40);
    expect(spreader.acresPerLoad).toBeCloseTo(40 / (20 * 0.45359237), 8);

    const sprayerVolume = computeFlightMetrics({
      mode: 'sprayer',
      aircraft: makeAircraft({ maxPayloadKg: 50, sprayTankL: 40 }),
      treatedAcres: 10,
      waterVolumeGpa: 5,
      materialDensityKgPerL: 1.0,
      avgFerryDistM: 200,
      turnaroundMin: 5,
    });
    expect(sprayerVolume.limitingFactor).toBe('volume');
    expect(sprayerVolume.effectivePayloadKg).toBe(40);

    const sprayerMass = computeFlightMetrics({
      mode: 'sprayer',
      aircraft: makeAircraft({ maxPayloadKg: 50, sprayTankL: 40 }),
      treatedAcres: 10,
      waterVolumeGpa: 5,
      materialDensityKgPerL: 1.3, // 40 L x 1.3 = 52 kg > 50 kg payload
      avgFerryDistM: 200,
      turnaroundMin: 5,
    });
    expect(sprayerMass.limitingFactor).toBe('mass');
    expect(sprayerMass.effectivePayloadKg).toBe(50);
  });
});

describe('computeFlightMetrics partial final load time scaling', () => {
  it('scales spray flight time over treated acres, not rounded-up loads', () => {
    const input = {
      mode: 'sprayer' as const,
      aircraft: makeAircraft({ maxPayloadKg: 50, sprayTankL: 40 }),
      treatedAcres: 2,
      waterVolumeGpa: 20,
      materialDensityKgPerL: 1.0,
      avgFerryDistM: 200,
      turnaroundMin: 6,
    };
    const result = computeFlightMetrics(input);

    const acresPerLoad = 40 / (20 * US_GAL_TO_L);
    expect(result.isValid).toBe(true);
    expect(result.acresPerLoad).toBeCloseTo(acresPerLoad, 8);
    expect(result.loadsRequired).toBe(4); // ceil(2 / 0.5283) = 4
    expect(result.totalProductOrWater).toBe(40); // 2 ac x 20 GPA
    expect(result.totalProductOrWaterUnit).toBe('gal');

    const expectedFlightHours = (2 * (SQM_PER_ACRE / 10)) / (10 * 3600);
    const expectedFerryHours = (4 * 2 * 200) / (12 * 3600);
    const expectedTurnaroundHours = ((4 - 1) * 6) / 60;

    expect(result.totalFlightHours).toBeCloseTo(expectedFlightHours, 10);
    // A buggy "full loads" calculation would use 4 x acresPerLoad and roughly double this.
    expect(result.totalFlightHours).toBeLessThan(expectedFlightHours * 1.01);
    expect(result.totalFerryHours).toBeCloseTo(expectedFerryHours, 10);
    expect(result.totalTurnaroundHours).toBeCloseTo(expectedTurnaroundHours, 10);
    expect(result.totalJobHours).toBeCloseTo(
      expectedFlightHours + expectedFerryHours + expectedTurnaroundHours,
      10,
    );
    expect(result.effectiveAcPerHr).toBeCloseTo(2 / result.totalJobHours, 10);
  });

  it('uses zero turnarounds for a single partial load', () => {
    const result = computeFlightMetrics({
      mode: 'sprayer',
      aircraft: makeAircraft({ maxPayloadKg: 50, sprayTankL: 40 }),
      treatedAcres: 0.25,
      waterVolumeGpa: 20,
      materialDensityKgPerL: 1.0,
      avgFerryDistM: 200,
      turnaroundMin: 10,
    });

    expect(result.isValid).toBe(true);
    expect(result.loadsRequired).toBe(1);
    expect(result.totalTurnaroundHours).toBe(0);
    expect(result.totalFerryHours).toBeCloseTo((1 * 2 * 200) / (12 * 3600), 10);
    expect(result.totalFlightHours).toBeCloseTo(
      (0.25 * (SQM_PER_ACRE / 10)) / (10 * 3600),
      10,
    );
  });

  it('works with the real DJI T50 catalog fixture over a half-section job', () => {
    const t50 = getAircraftById(getEffectiveCatalog(), 'dji_t50')!;
    const result = computeFlightMetrics({
      mode: 'spreader',
      aircraft: t50,
      treatedAcres: 320,
      productRateLbPerAc: 30,
      materialDensityKgPerL: 1.2, // 75 L x 1.2 = 90 kg > 50 kg payload => mass-limited
      avgFerryDistM: 250,
      turnaroundMin: 4,
    });

    expect(t50.maxPayloadKg).toBe(50);
    expect(t50.spreaderHopperL).toBe(75);
    expect(result.isValid).toBe(true);
    expect(result.limitingFactor).toBe('mass');
    expect(result.effectivePayloadKg).toBe(50);
    expect(result.totalProductOrWater).toBe(9600);
    expect(result.loadsRequired).toBe(Math.ceil(320 / (50 / (30 * 0.45359237))));
  });
});

describe('computeFlightMetrics missing Blue Book inputs', () => {
  it('returns isValid false cleanly when sprayer water volume is null or zero', () => {
    for (const waterVolumeGpa of [null, 0, undefined]) {
      const result = computeFlightMetrics({
        mode: 'sprayer',
        aircraft: makeAircraft(),
        treatedAcres: 20,
        waterVolumeGpa,
        materialDensityKgPerL: 1.0,
        avgFerryDistM: 200,
        turnaroundMin: 5,
      });

      expect(result.isValid).toBe(false);
      expect(result.missingReason).toContain('Alberta Blue Book');
      expect(result.limitingFactor).toBe('mass');
      expect(result.effectivePayloadKg).toBe(0);
      expect(result.acresPerLoad).toBe(0);
      expect(result.loadsRequired).toBe(0);
      expect(result.totalProductOrWater).toBe(0);
      expect(result.totalProductOrWaterUnit).toBe('gal');
      expect(result.totalJobHours).toBe(0);
      expect(result.effectiveAcPerHr).toBe(0);
    }
  });

  it('returns isValid false cleanly when spreader product rate is null or zero', () => {
    for (const productRateLbPerAc of [null, 0, undefined]) {
      const result = computeFlightMetrics({
        mode: 'spreader',
        aircraft: makeAircraft(),
        treatedAcres: 20,
        productRateLbPerAc,
        materialDensityKgPerL: 0.8,
        avgFerryDistM: 200,
        turnaroundMin: 5,
      });

      expect(result.isValid).toBe(false);
      expect(result.missingReason).toBeTruthy();
      expect(result.loadsRequired).toBe(0);
      expect(result.totalJobHours).toBe(0);
      expect(result.totalProductOrWaterUnit).toBe('lb');
    }
  });

  it('returns isValid false cleanly for zero acres and invalid aircraft specs', () => {
    const noAcres = computeFlightMetrics({
      mode: 'spreader',
      aircraft: makeAircraft(),
      treatedAcres: 0,
      productRateLbPerAc: 20,
      materialDensityKgPerL: 0.8,
      avgFerryDistM: 200,
      turnaroundMin: 5,
    });
    expect(noAcres.isValid).toBe(false);
    expect(noAcres.missingReason).toContain('positive treatable area');

    const badAircraft = computeFlightMetrics({
      mode: 'spreader',
      aircraft: makeAircraft({ maxPayloadKg: 0 }),
      treatedAcres: 20,
      productRateLbPerAc: 20,
      materialDensityKgPerL: 0.8,
      avgFerryDistM: 200,
      turnaroundMin: 5,
    });
    expect(badAircraft.isValid).toBe(false);
    expect(badAircraft.missingReason).toContain('aircraft');
  });
});
