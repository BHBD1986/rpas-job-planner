import { describe, expect, it } from 'vitest';
import {
  ACRES_TO_HA,
  FT_TO_M,
  GPA_TO_L_HA,
  LB_AC_TO_KG_HA,
  LB_TO_KG,
  MI_TO_M,
  SHORT_TON_TO_TONNE,
  SQM_PER_ACRE,
  US_GAL_TO_L,
  acresToHa,
  formatArea,
  formatCurrency,
  formatHours,
  formatRate,
  formatVolume,
  ftToM,
  gpaToLHa,
  haToAcres,
  kgHaToLbAc,
  kgToLb,
  lHaToGpa,
  lToUsGal,
  lbAcToKgHa,
  lbToKg,
  mToFt,
  mToMi,
  miToM,
  shortTonToTonne,
  tonneToShortTon,
  usGalToL,
} from '../units';

describe('units constants', () => {
  it('exports the exact conversion constants', () => {
    expect(ACRES_TO_HA).toBe(0.40468564224);
    expect(LB_TO_KG).toBe(0.45359237);
    expect(LB_AC_TO_KG_HA).toBe(1.120851156);
    expect(US_GAL_TO_L).toBe(3.785411784);
    expect(GPA_TO_L_HA).toBe(9.353956);
    expect(FT_TO_M).toBe(0.3048);
    expect(MI_TO_M).toBe(1609.344);
    expect(SHORT_TON_TO_TONNE).toBe(0.90718474);
    expect(SQM_PER_ACRE).toBe(4046.8564224);
  });
});

describe('bidirectional converters', () => {
  it('round-trips area, mass, rate, volume, length and tonnage', () => {
    expect(acresToHa(160)).toBeCloseTo(64.7497027584, 10);
    expect(haToAcres(acresToHa(160))).toBeCloseTo(160, 10);

    expect(lbToKg(100)).toBeCloseTo(45.359237, 8);
    expect(kgToLb(lbToKg(100))).toBeCloseTo(100, 10);

    expect(lbAcToKgHa(10)).toBeCloseTo(11.20851156, 8);
    expect(kgHaToLbAc(lbAcToKgHa(10))).toBeCloseTo(10, 10);

    expect(usGalToL(100)).toBeCloseTo(378.5411784, 8);
    expect(lToUsGal(usGalToL(100))).toBeCloseTo(100, 10);

    expect(gpaToLHa(5)).toBeCloseTo(46.76978, 6);
    expect(lHaToGpa(gpaToLHa(5))).toBeCloseTo(5, 10);

    expect(ftToM(100)).toBeCloseTo(30.48, 8);
    expect(mToFt(ftToM(100))).toBeCloseTo(100, 10);

    expect(miToM(1)).toBe(1609.344);
    expect(mToMi(miToM(1))).toBeCloseTo(1, 10);

    expect(shortTonToTonne(10)).toBeCloseTo(9.0718474, 8);
    expect(tonneToShortTon(shortTonToTonne(10))).toBeCloseTo(10, 10);
  });
});

describe('formatting helpers', () => {
  it('formats area and rates in imperial and metric units', () => {
    expect(formatArea(100, 'imperial')).toBe('100.0 ac');
    expect(formatArea(100, 'metric')).toBe('40.5 ha');
    expect(formatArea(Number.NaN, 'imperial')).toBe('—');

    expect(formatRate(20, 'imperial', 'dry')).toBe('20.00 lb/ac');
    expect(formatRate(20, 'metric', 'dry')).toBe('22.42 kg/ha');
    expect(formatRate(5, 'imperial', 'liquid')).toBe('5.00 GPA');
    expect(formatRate(5, 'metric', 'liquid')).toBe('46.77 L/ha');
    expect(formatRate(Number.POSITIVE_INFINITY, 'metric', 'dry')).toBe('—');
  });

  it('formats volumes, currency and hours', () => {
    expect(formatVolume(100, 'imperial', 'mass')).toBe('100.0 lb');
    expect(formatVolume(100, 'metric', 'mass')).toBe('45.4 kg');
    expect(formatVolume(40, 'imperial', 'liquid')).toBe('40.0 gal');
    expect(formatVolume(40, 'metric', 'liquid')).toBe('151.4 L');
    expect(formatVolume(Number.NaN, 'metric', 'liquid')).toBe('—');

    expect(formatCurrency(1234.5)).toBe('$1,234.50');
    expect(formatCurrency(-1234.5)).toBe('-$1,234.50');
    expect(formatCurrency(0, 0)).toBe('$0');
    expect(formatCurrency(Number.NaN)).toBe('—');

    expect(formatHours(2.345)).toBe('2.35 hr');
    expect(formatHours(2.345, 1)).toBe('2.3 hr');
    expect(formatHours(Number.NaN)).toBe('—');
  });
});
