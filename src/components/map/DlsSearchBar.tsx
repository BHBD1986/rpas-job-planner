import { useId, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, LocateFixed, MapPin, Search } from 'lucide-react';
import { Button, CalloutBanner } from '../ui';
import {
  DLS_ACCURACY_DISCLAIMER,
  parseDlsToLatLon,
  parseLatLonInput,
  searchTownNominatim,
  type PlaceSearchResult,
} from '../../gis/dlsConverter';

export interface GeoFocusTarget {
  lat: number;
  lon: number;
  zoom?: number;
  /** [south, west, north, east] bounds in WGS84 degrees. */
  bbox?: [number, number, number, number];
  label?: string;
  source?: 'dls' | 'latlon' | 'town';
}

export interface DlsSearchBarProps {
  onFocusLocation?: (target: GeoFocusTarget) => void;
  className?: string;
}

const EXAMPLE_QUERIES = ['NE-32-50-06-W4', '53.354, -110.853', 'Vermilion AB'];

/**
 * Detects inputs that look like a DLS/ATS string so a malformed legal land
 * description reports a DLS validation error instead of being sent to Nominatim.
 */
function looksLikeDls(input: string): boolean {
  const cleaned = input
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  if (/W\s*[1-6]\b/.test(input.toUpperCase())) return true;
  return /^(?:(?:NE|NW|SE|SW)-)?(?:LSD-)?(?:\d{1,3}-){2,4}(?:W)?[1-6]$/.test(cleaned);
}

export function DlsSearchBar({ onFocusLocation, className = '' }: DlsSearchBarProps) {
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [disclaimer, setDisclaimer] = useState<string | null>(null);
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const searchTokenRef = useRef(0);

  const resetMessages = () => {
    setError(null);
    setInfo(null);
    setResults([]);
  };

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const raw = query.trim();
    resetMessages();
    searchTokenRef.current += 1;
    const token = searchTokenRef.current;

    if (!raw) {
      setDisclaimer(null);
      setError('Enter a quarter/LSD legal land description, lat,lon coordinates, or a town name.');
      return;
    }

    // 1) Direct lat, lon
    const latLon = parseLatLonInput(raw);
    if (latLon) {
      setDisclaimer(null);
      const label = `${latLon.lat.toFixed(5)}, ${latLon.lon.toFixed(5)}`;
      setInfo(`Jumped to ${label}`);
      onFocusLocation?.({
        lat: latLon.lat,
        lon: latLon.lon,
        zoom: 15,
        label,
        source: 'latlon',
      });
      return;
    }

    // 2) DLS / ATS legal land description
    const dls = parseDlsToLatLon(raw);
    if (dls.ok) {
      setDisclaimer(dls.disclaimer || DLS_ACCURACY_DISCLAIMER);
      setInfo(
        `${dls.normalized} · ${dls.provinceGuess} · ${dls.lat.toFixed(5)}, ${dls.lon.toFixed(5)}`
      );
      onFocusLocation?.({
        lat: dls.lat,
        lon: dls.lon,
        zoom: 17,
        bbox: dls.bbox,
        label: dls.normalized,
        source: 'dls',
      });
      return;
    }

    if (looksLikeDls(raw) || /\b(?:NE|NW|SE|SW|LSD)\b/.test(raw.toUpperCase())) {
      setDisclaimer(null);
      setError(dls.error);
      return;
    }

    // 3) Canadian town / address lookup through Nominatim
    setDisclaimer(null);
    if (raw.length < 2) {
      setError('Enter at least 2 characters to search a town or address.');
      return;
    }

    setSearching(true);
    try {
      const result = await searchTownNominatim(raw);
      if (token !== searchTokenRef.current) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.results.length === 0) {
        setError(`No Canadian places found for "${raw}". Try a nearby town or a DLS code.`);
        return;
      }
      setResults(result.results);
      setInfo(
        `${result.results.length} match${result.results.length === 1 ? '' : 'es'} — choose a result to jump the map.`
      );
    } finally {
      if (token === searchTokenRef.current) setSearching(false);
    }
  };

  const handlePickTown = (place: PlaceSearchResult) => {
    setError(null);
    setResults([]);
    setInfo(`Jumped to ${place.displayName}`);
    onFocusLocation?.({
      lat: place.lat,
      lon: place.lon,
      zoom: 12,
      label: place.displayName,
      source: 'town',
    });
  };

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white p-3 shadow-sm ${className}`.trim()}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-xs font-semibold text-slate-700">
          Find Prairie Field — DLS/ATS Legal Land, Lat/Lon, or Town
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id={inputId}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="NE-32-50-06-W4 · 53.354, -110.853 · Vermilion"
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>
          <Button type="submit" variant="primary" size="sm" disabled={searching}>
            {searching ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {searching ? 'Searching…' : 'Search & Jump'}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
          <span>Try:</span>
          {EXAMPLE_QUERIES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setQuery(example)}
              className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-600 transition-colors hover:border-emerald-300 hover:text-emerald-700"
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      {info && !error && <p className="mt-2 text-xs text-slate-600">{info}</p>}

      {disclaimer && (
        <CalloutBanner tone="info" className="mt-2">
          {disclaimer}
        </CalloutBanner>
      )}

      {results.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {results.map((place) => (
            <li key={`${place.lat},${place.lon},${place.displayName}`}>
              <button
                type="button"
                onClick={() => handlePickTown(place)}
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-emerald-50"
              >
                <MapPin
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>{place.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default DlsSearchBar;
