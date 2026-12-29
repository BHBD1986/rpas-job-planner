import * as turf from '@turf/turf';
import type { ImageOverlayPlacement } from '../../types/layers';
import type { FieldRecord } from '../../types/workspace';

/**
 * Resize an uploaded PNG/JPG screenshot to max 1600px wide so IndexedDB stays compact (~200–500 KB).
 */
export async function loadAndCompressImageOverlay(
  file: File,
  field: FieldRecord | null,
  maxDimensionPx = 1600,
): Promise<ImageOverlayPlacement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimensionPx / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas API unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);

    let centerLat = 53.354;
    let centerLon = -110.853;
    let widthM = 800;
    let heightM = 800 * (height / width);

    if (field?.boundary) {
      const [minLon, minLat, maxLon, maxLat] = turf.bbox(field.boundary);
      centerLat = (minLat + maxLat) / 2;
      centerLon = (minLon + maxLon) / 2;
      const wKm = turf.distance(
        turf.point([minLon, centerLat]),
        turf.point([maxLon, centerLat]),
        { units: 'kilometers' },
      );
      const hKm = turf.distance(
        turf.point([centerLon, minLat]),
        turf.point([centerLon, maxLat]),
        { units: 'kilometers' },
      );
      widthM = Math.max(50, Math.round(wKm * 1000));
      heightM = Math.max(50, Math.round(hKm * 1000));
    }

    return {
      dataUrl,
      centerLat,
      centerLon,
      widthM,
      heightM,
      rotationDeg: 0,
      opacity: 0.65,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Compute Leaflet southwest/northeast bounds for a centered image overlay placement.
 */
export function imagePlacementToBounds(
  placement: ImageOverlayPlacement,
): [[number, number], [number, number]] {
  const mPerDegLat = 111319.9;
  const mPerDegLon = mPerDegLat * Math.cos((placement.centerLat * Math.PI) / 180);
  const halfH = placement.heightM / 2 / mPerDegLat;
  const halfW = placement.widthM / 2 / Math.max(mPerDegLon, 1);
  return [
    [placement.centerLat - halfH, placement.centerLon - halfW],
    [placement.centerLat + halfH, placement.centerLon + halfW],
  ];
}
