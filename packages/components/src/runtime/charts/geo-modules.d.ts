/**
 * Ambient module declarations for map data and geo packages when consumers
 * copy node-map components without separate `@types/*` packages installed.
 */
declare module "world-atlas/countries-110m.json" {
  const value: unknown;
  export default value;
}

declare module "d3-geo" {
  interface FpGeoProjection {
    (point: [number, number]): [number, number] | null;
    fitWidth(width: number, object: unknown): FpGeoProjection;
    translate(): [number, number];
    translate(point: [number, number]): FpGeoProjection;
  }
  interface FpGeoPath {
    (object: unknown): string | null;
    bounds(object: unknown): [[number, number], [number, number]];
    centroid(object: unknown): [number, number];
  }
  export function geoArea(object: unknown): number;
  export function geoNaturalEarth1(): FpGeoProjection;
  export function geoPath(projection?: FpGeoProjection | null): FpGeoPath;
}

declare module "topojson-client" {
  export function feature(topology: unknown, object: unknown): unknown;
}
