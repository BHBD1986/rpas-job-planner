import type { ProvinceCode } from '../types/workspace';

/**
 * Zero-cost client-side Alberta / Saskatchewan / Manitoba
 * Dominion Land Survey (DLS) / Alberta Township System (ATS) legal land converter.
 *
 * Uses idealized mathematical township geometry (6 mi x 6 mi townships, cosine-scaled
 * range convergence west of Principal Meridians W1–W6, serpentine section & LSD grids).
 * Typical accuracy is ~100–300 m vs. surveyed monuments (correction lines & road allowances
 * are not bundled as a multi-hundred-MB database).
 */

export const DLS_ACCURACY_DISCLAIMER =
  'Approx. DLS grid center (~100–300m survey tolerance) — verify field lines on satellite imagery.';

const MERIDIAN_LON_DEG: Record<number, number> = {
  1: -97.45788,
  2: -102.0,
  3: -106.0,
  4: -110.0,
  5: -114.0,
  6: -118.0,
};

const BASELINE_LAT_DEG = 49.0;
const MILES_PER_TOWNSHIP = 6;
const METERS_PER_MILE = 1609.344;
const METERS_PER_DEG_LAT = 111319.9;
const TWP_HEIGHT_DEG = (MILES_PER_TOWNSHIP * METERS_PER_MILE) / METERS_PER_DEG_LAT;

// Standard DLS serpentine section layout (row 0 = south, col 0 = east -> col 5 = west).
// Row 0 (S): 6 5 4 3 2 1 (west->east)
function sectionRowCol(section: number): { rowFromSouth: number; colFromEast: number } {
  const idx = section - 1;
  const rowFromSouth = Math.floor(idx / 6);
  const posInRow = idx % 6;
  const colFromEast = rowFromSouth % 2 === 0 ? posInRow : 5 - posInRow;
  return { rowFromSouth, colFromEast };
}

// Serpentine 4x4 LSD layout inside a section (LSD 1 = SE corner, LSD 16 = NE corner).
function lsdRowCol(lsd: number): { rowFromSouth: number; colFromEast: number } {
  const idx = lsd - 1;
  const rowFromSouth = Math.floor(idx / 4);
  const posInRow = idx % 4;
  const colFromEast = rowFromSouth % 2 === 0 ? posInRow : 3 - posInRow;
  return { rowFromSouth, colFromEast };
}

function guessProvince(meridian: number, lat: number, lon: number): ProvinceCode {
  if (meridian === 1) return 'MB';
  if (meridian === 2 || meridian === 3) {
    // Border near MB/SK (~ -101.36° to -101.8°) and SK/AB (-110°)
    if (lon > -101.55) return 'MB';
    return 'SK';
  }
  if (meridian >= 4) {
    if (lon > -110.0 && lat < 60) return 'SK';
    return 'AB';
  }
  return 'AB';
}

export type DlsParseResult =
  | {
      ok: true;
      lat: number;
      lon: number;
      /** [south, west, north, east] bounds in WGS84 degrees. */
      bbox: [number, number, number, number];
      provinceGuess: ProvinceCode;
      normalized: string;
      disclaimer: string;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Parse and convert Western Canadian DLS/ATS strings:
 * - Quarter section: `NE-32-50-06-W4`, `SW 14 49 28 W3`, `SE-20-10-19-W1`
 * - LSD:             `16-32-50-6-W4`, `LSD 04-12-51-07-W4`
 * - Full section:    `32-50-06-W4`
 */
export function parseDlsToLatLon(input: string): DlsParseResult {
  const cleaned = input
    .trim()
    .toUpperCase()
    .replace(/^LSD\s+/, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/\.+$/g, '');

  if (!cleaned) {
    return { ok: false, error: 'Enter a Prairie legal land description (e.g. NE-32-50-06-W4).' };
  }

  let qtr: 'NE' | 'NW' | 'SE' | 'SW' | null = null;
  let lsd: number | null = null;
  let section: number;
  let township: number;
  let range: number;
  let meridian: number;

  const qtrMatch = cleaned.match(/^(NE|NW|SE|SW)-(\d{1,2})-(\d{1,3})-(\d{1,2})-W?([1-6])$/);
  const lsdMatch = cleaned.match(/^(\d{1,2})-(\d{1,2})-(\d{1,3})-(\d{1,2})-W?([1-6])$/);
  const secMatch = cleaned.match(/^(\d{1,2})-(\d{1,3})-(\d{1,2})-W?([1-6])$/);

  if (qtrMatch) {
    qtr = qtrMatch[1] as 'NE' | 'NW' | 'SE' | 'SW';
    section = Number(qtrMatch[2]);
    township = Number(qtrMatch[3]);
    range = Number(qtrMatch[4]);
    meridian = Number(qtrMatch[5]);
  } else if (lsdMatch) {
    lsd = Number(lsdMatch[1]);
    section = Number(lsdMatch[2]);
    township = Number(lsdMatch[3]);
    range = Number(lsdMatch[4]);
    meridian = Number(lsdMatch[5]);
  } else if (secMatch) {
    section = Number(secMatch[1]);
    township = Number(secMatch[2]);
    range = Number(secMatch[3]);
    meridian = Number(secMatch[4]);
  } else {
    return {
      ok: false,
      error:
        'Unrecognized format. Try QTR-SEC-TWP-RGE-W# (e.g. NE-32-50-06-W4) or LSD-SEC-TWP-RGE-W# (e.g. 16-32-50-6-W4).',
    };
  }

  if (lsd !== null && (lsd < 1 || lsd > 16)) {
    return { ok: false, error: 'LSD must be between 1 and 16.' };
  }
  if (section < 1 || section > 36) {
    return { ok: false, error: 'Section must be between 1 and 36.' };
  }
  if (township < 1 || township > 126) {
    return { ok: false, error: 'Township must be between 1 and 126.' };
  }
  if (range < 1 || range > 34) {
    return { ok: false, error: 'Range must be between 1 and 34.' };
  }

  const meridianLon = MERIDIAN_LON_DEG[meridian];
  if (meridianLon === undefined) {
    return { ok: false, error: 'Meridian must be between W1 and W6.' };
  }

  const twpSouthLat = BASELINE_LAT_DEG + (township - 1) * TWP_HEIGHT_DEG;
  const twpCenterLat = twpSouthLat + TWP_HEIGHT_DEG / 2;
  const metersPerDegLon = METERS_PER_DEG_LAT * Math.cos((twpCenterLat * Math.PI) / 180);
  const twpWidthDeg = (MILES_PER_TOWNSHIP * METERS_PER_MILE) / metersPerDegLon;

  const twpEastLon = meridianLon - (range - 1) * twpWidthDeg;
  const secHeightDeg = TWP_HEIGHT_DEG / 6;
  const secWidthDeg = twpWidthDeg / 6;

  const { rowFromSouth: secRow, colFromEast: secCol } = sectionRowCol(section);
  const secSouthLat = twpSouthLat + secRow * secHeightDeg;
  const secEastLon = twpEastLon - secCol * secWidthDeg;

  let south = secSouthLat;
  let north = secSouthLat + secHeightDeg;
  let east = secEastLon;
  let west = secEastLon - secWidthDeg;

  if (qtr) {
    const halfH = secHeightDeg / 2;
    const halfW = secWidthDeg / 2;
    const isNorth = qtr[0] === 'N';
    const isWest = qtr[1] === 'W';
    south = isNorth ? secSouthLat + halfH : secSouthLat;
    north = south + halfH;
    west = isWest ? secEastLon - secWidthDeg : secEastLon - halfW;
    east = west + halfW;
  } else if (lsd !== null) {
    const lsdH = secHeightDeg / 4;
    const lsdW = secWidthDeg / 4;
    const { rowFromSouth: lRow, colFromEast: lCol } = lsdRowCol(lsd);
    south = secSouthLat + lRow * lsdH;
    north = south + lsdH;
    east = secEastLon - lCol * lsdW;
    west = east - lsdW;
  }

  const lat = (south + north) / 2;
  const lon = (west + east) / 2;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const prefix = qtr ? `${qtr}-` : lsd !== null ? `${pad2(lsd)}-` : '';
  const normalized = `${prefix}${pad2(section)}-${pad2(township)}-${pad2(range)}-W${meridian}`;

  return {
    ok: true,
    lat: Math.round(lat * 1e6) / 1e6,
    lon: Math.round(lon * 1e6) / 1e6,
    bbox: [south, west, north, east],
    provinceGuess: guessProvince(meridian, lat, lon),
    normalized,
    disclaimer: DLS_ACCURACY_DISCLAIMER,
  };
}

export interface PlaceSearchResult {
  displayName: string;
  lat: number;
  lon: number;
}

/**
 * Free OpenStreetMap Nominatim lookup restricted to Canada (graceful offline fallback).
 */
export async function searchTownNominatim(
  query: string,
): Promise<{ ok: true; results: PlaceSearchResult[] } | { ok: false; error: string }> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { ok: false, error: 'Enter at least 2 characters to search a town or address.' };
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'json');
    url.searchParams.set('countrycodes', 'ca');
    url.searchParams.set('limit', '5');
    url.searchParams.set('q', trimmed);

    const response = await fetch(url.toString(), {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return { ok: false, error: `Location search failed (HTTP ${response.status}).` };
    }
    const raw = (await response.json()) as Array<{
      display_name?: string;
      lat?: string;
      lon?: string;
    }>;
    const results: PlaceSearchResult[] = raw
      .map((item) => ({
        displayName: item.display_name ?? '',
        lat: Number(item.lat),
        lon: Number(item.lon),
      }))
      .filter(
        (item) =>
          item.displayName.length > 0 && Number.isFinite(item.lat) && Number.isFinite(item.lon),
      );
    return { ok: true, results };
  } catch {
    return {
      ok: false,
      error: 'Town search unavailable offline. Try a DLS code (NE-32-50-06-W4) or lat,lon coordinates.',
    };
  }
}

/**
 * Parse a direct `lat, lon` pair (e.g. `53.354, -110.853`).
 */
export function parseLatLonInput(input: string): { lat: number; lon: number } | null {
  const match = input.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}
