import type { UnitSystem } from '../types/workspace';

export const ACRES_TO_HA = 0.40468564224;
export const SQM_PER_ACRE = 4046.8564224;
export const LB_TO_KG = 0.45359237;
export const LB_AC_TO_KG_HA = 1.120851156;
export const US_GAL_TO_L = 3.785411784;
export const GPA_TO_L_HA = 9.353956;
export const FT_TO_M = 0.3048;
export const MI_TO_M = 1609.344;
export const SHORT_TON_TO_TONNE = 0.90718474;

export function acresToHa(acres: number): number {
  return acres * ACRES_TO_HA;
}

export function haToAcres(ha: number): number {
  return ha / ACRES_TO_HA;
}

export function lbToKg(lb: number): number {
  return lb * LB_TO_KG;
}

export function kgToLb(kg: number): number {
  return kg / LB_TO_KG;
}

export function lbAcToKgHa(lbPerAc: number): number {
  return lbPerAc * LB_AC_TO_KG_HA;
}

export function kgHaToLbAc(kgPerHa: number): number {
  return kgPerHa / LB_AC_TO_KG_HA;
}

export function usGalToL(gal: number): number {
  return gal * US_GAL_TO_L;
}

export function lToUsGal(litres: number): number {
  return litres / US_GAL_TO_L;
}

export function gpaToLHa(gpa: number): number {
  return gpa * GPA_TO_L_HA;
}

export function lHaToGpa(lPerHa: number): number {
  return lPerHa / GPA_TO_L_HA;
}

export function ftToM(ft: number): number {
  return ft * FT_TO_M;
}

export function mToFt(m: number): number {
  return m / FT_TO_M;
}

export function miToM(mi: number): number {
  return mi * MI_TO_M;
}

export function mToMi(m: number): number {
  return m / MI_TO_M;
}

export function shortTonToTonne(tons: number): number {
  return tons * SHORT_TON_TO_TONNE;
}

export function tonneToShortTon(tonnes: number): number {
  return tonnes / SHORT_TON_TO_TONNE;
}

export function formatArea(acres: number, units: UnitSystem, decimals = 1): string {
  if (!Number.isFinite(acres)) return '—';
  if (units === 'metric') {
    return `${acresToHa(acres).toFixed(decimals)} ha`;
  }
  return `${acres.toFixed(decimals)} ac`;
}

export function formatRate(
  valueImperial: number,
  units: UnitSystem,
  kind: 'dry' | 'liquid',
  decimals = 2,
): string {
  if (!Number.isFinite(valueImperial)) return '—';
  if (kind === 'dry') {
    return units === 'metric'
      ? `${lbAcToKgHa(valueImperial).toFixed(decimals)} kg/ha`
      : `${valueImperial.toFixed(decimals)} lb/ac`;
  }
  return units === 'metric'
    ? `${gpaToLHa(valueImperial).toFixed(decimals)} L/ha`
    : `${valueImperial.toFixed(decimals)} GPA`;
}

export function formatVolume(
  value: number,
  units: UnitSystem,
  kind: 'mass' | 'liquid',
  decimals = 1,
): string {
  if (!Number.isFinite(value)) return '—';
  if (kind === 'mass') {
    return units === 'metric'
      ? `${lbToKg(value).toFixed(decimals)} kg`
      : `${value.toFixed(decimals)} lb`;
  }
  return units === 'metric'
    ? `${usGalToL(value).toFixed(decimals)} L`
    : `${value.toFixed(decimals)} gal`;
}

export function formatCurrency(amountCad: number, decimals = 2): string {
  if (!Number.isFinite(amountCad)) return '—';
  const sign = amountCad < 0 ? '-' : '';
  const abs = Math.abs(amountCad);
  return `${sign}$${abs.toLocaleString('en-CA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatHours(hours: number, decimals = 2): string {
  if (!Number.isFinite(hours)) return '—';
  return `${hours.toFixed(decimals)} hr`;
}
