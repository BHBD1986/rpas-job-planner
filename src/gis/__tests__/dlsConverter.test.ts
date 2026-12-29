import { describe, expect, it } from 'vitest';
import { DLS_ACCURACY_DISCLAIMER, parseDlsToLatLon, parseLatLonInput } from '../dlsConverter';

describe('dlsConverter', () => {
  it('converts Alberta W4 quarter section NE-32-50-06-W4 near Vermilion AB', () => {
    const res = parseDlsToLatLon('NE-32-50-06-W4');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provinceGuess).toBe('AB');
      expect(res.normalized).toBe('NE-32-50-06-W4');
      expect(res.lat).toBeGreaterThan(53.2);
      expect(res.lat).toBeLessThan(53.5);
      expect(res.lon).toBeGreaterThan(-111.1);
      expect(res.lon).toBeLessThan(-110.6);
      expect(res.disclaimer).toBe(DLS_ACCURACY_DISCLAIMER);
    }
  });

  it('converts Saskatchewan W3 quarter section SW 14 49 28 W3 near Lloydminster SK', () => {
    const res = parseDlsToLatLon('SW 14 49 28 W3');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provinceGuess).toBe('SK');
      expect(res.normalized).toBe('SW-14-49-28-W3');
      expect(res.lat).toBeGreaterThan(53.1);
      expect(res.lat).toBeLessThan(53.4);
      expect(res.lon).toBeGreaterThan(-110.2);
      expect(res.lon).toBeLessThan(-109.7);
    }
  });

  it('converts Manitoba W1 quarter section SE-20-10-19-W1 near Brandon MB', () => {
    const res = parseDlsToLatLon('SE-20-10-19-W1');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provinceGuess).toBe('MB');
      expect(res.normalized).toBe('SE-20-10-19-W1');
      expect(res.lat).toBeGreaterThan(49.7);
      expect(res.lat).toBeLessThan(50.0);
      expect(res.lon).toBeGreaterThan(-100.3);
      expect(res.lon).toBeLessThan(-99.7);
    }
  });

  it('converts LSD and full section notations cleanly', () => {
    const lsd = parseDlsToLatLon('LSD 16-32-50-6-W4');
    expect(lsd.ok).toBe(true);
    if (lsd.ok) {
      expect(lsd.normalized).toBe('16-32-50-06-W4');
    }
    const sec = parseDlsToLatLon('32-50-06-W4');
    expect(sec.ok).toBe(true);
    if (sec.ok) {
      expect(sec.normalized).toBe('32-50-06-W4');
    }
  });

  it('rejects invalid section, LSD, meridian, and garbage strings', () => {
    expect(parseDlsToLatLon('NE-99-50-06-W4').ok).toBe(false);
    expect(parseDlsToLatLon('17-32-50-06-W4').ok).toBe(false);
    expect(parseDlsToLatLon('NE-32-50-06-W7').ok).toBe(false);
    expect(parseDlsToLatLon('hello world').ok).toBe(false);
  });

  it('parses direct lat/lon pairs and validates bounds', () => {
    expect(parseLatLonInput('53.354, -110.853')).toEqual({ lat: 53.354, lon: -110.853 });
    expect(parseLatLonInput('95, -110')).toBeNull();
    expect(parseLatLonInput('not-a-coord')).toBeNull();
  });
});
