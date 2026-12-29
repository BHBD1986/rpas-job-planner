declare module 'shpjs' {
  import type { FeatureCollection } from 'geojson';

  type ShpFeatureCollectionWithName = FeatureCollection & { fileName?: string };

  export default function shp(
    source: ArrayBuffer | Uint8Array | string,
  ): Promise<ShpFeatureCollectionWithName | ShpFeatureCollectionWithName[]>;
}
