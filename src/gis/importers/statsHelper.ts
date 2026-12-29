import type { FeatureCollection } from 'geojson';
import type { LayerStats } from '../../types/layers';

export function extractNumericProperties(fc: FeatureCollection): string[] {
  const counts = new Map<string, number>();
  const sample = fc.features.slice(0, 100);
  for (const f of sample) {
    const props = f.properties;
    if (!props) continue;
    for (const [key, val] of Object.entries(props)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
      } else if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  return Array.from(counts.keys());
}

export function computePropertyStats(
  fc: FeatureCollection,
  property: string | undefined,
): LayerStats | undefined {
  if (!property) return undefined;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let count = 0;

  for (const f of fc.features) {
    const raw = f.properties?.[property];
    const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    if (Number.isFinite(num)) {
      if (num < min) min = num;
      if (num > max) max = num;
      sum += num;
      count += 1;
    }
  }

  if (count === 0) return undefined;
  return {
    min: Math.round(min * 1000) / 1000,
    max: Math.round(max * 1000) / 1000,
    mean: Math.round((sum / count) * 1000) / 1000,
    count,
  };
}

export function downsampleFeatures<T>(items: T[], maxItems: number): T[] {
  if (items.length <= maxItems) return items;
  const step = items.length / maxItems;
  const out: T[] = [];
  for (let i = 0; i < maxItems; i++) {
    const idx = Math.floor(i * step);
    const item = items[idx];
    if (item !== undefined) out.push(item);
  }
  return out;
}
