/**
 * Geographic projection.
 *
 * A local equirectangular (plate carrée) projection about a fixed reference
 * point. For a theatre roughly 40 km across at latitude 36° N this keeps the
 * scale error below 0.03 %, is exactly invertible, and costs two multiplications
 * per point — cheap enough to run for every vessel on every animation frame.
 *
 *   x = R · (λ − λ0) · cos φ0        (metres east of the reference point)
 *   y = R · (φ − φ0)                 (metres north of the reference point)
 *
 * with R = 6 371 008.8 m (IUGG mean Earth radius) and φ0 the reference latitude.
 * All input coordinates are WGS84 (EPSG:4326) decimal degrees.
 */

export const EARTH_RADIUS_M = 6371008.8;
export const DEG = Math.PI / 180;

export interface LonLat {
  lon: number;
  lat: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Projection {
  readonly refLat: number;
  readonly refLon: number;
  forward(lon: number, lat: number): Point;
  inverse(x: number, y: number): LonLat;
  /** Metres per degree of longitude at the reference latitude. */
  readonly metresPerDegreeLon: number;
  /** Metres per degree of latitude. */
  readonly metresPerDegreeLat: number;
}

export function createProjection(refLat: number, refLon: number): Projection {
  const cos0 = Math.cos(refLat * DEG);
  const mPerDegLon = EARTH_RADIUS_M * DEG * cos0;
  const mPerDegLat = EARTH_RADIUS_M * DEG;
  return {
    refLat,
    refLon,
    metresPerDegreeLon: mPerDegLon,
    metresPerDegreeLat: mPerDegLat,
    forward(lon, lat) {
      return { x: (lon - refLon) * mPerDegLon, y: (lat - refLat) * mPerDegLat };
    },
    inverse(x, y) {
      return { lon: refLon + x / mPerDegLon, lat: refLat + y / mPerDegLat };
    },
  };
}
