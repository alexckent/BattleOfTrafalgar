/**
 * Build-time copy of the projection used by the application.
 * Kept in sync with src/geo/projection.ts by tests/unit/projection.test.ts.
 */
export const EARTH_RADIUS_M = 6371008.8;
export const DEG = Math.PI / 180;

/** Local equirectangular projection about a reference point. */
export function makeProjection(refLat, refLon) {
  const cos0 = Math.cos(refLat * DEG);
  return {
    refLat,
    refLon,
    /** lon/lat degrees -> metres east/north of the reference point */
    forward(lon, lat) {
      return {
        x: EARTH_RADIUS_M * (lon - refLon) * DEG * cos0,
        y: EARTH_RADIUS_M * (lat - refLat) * DEG,
      };
    },
    /** metres east/north -> lon/lat degrees */
    inverse(x, y) {
      return {
        lon: refLon + x / (EARTH_RADIUS_M * DEG * cos0),
        lat: refLat + y / (EARTH_RADIUS_M * DEG),
      };
    },
  };
}

/** Great-circle distance in metres (haversine). */
export function distanceM(aLat, aLon, bLat, bLon) {
  const dLat = (bLat - aLat) * DEG;
  const dLon = (bLon - aLon) * DEG;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * DEG) * Math.cos(bLat * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Initial bearing in degrees from a to b. */
export function bearingDeg(aLat, aLon, bLat, bLon) {
  const φ1 = aLat * DEG;
  const φ2 = bLat * DEG;
  const Δλ = (bLon - aLon) * DEG;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}

/** Unit vector (east, north) for a compass bearing. */
export function dirFromBearing(deg) {
  const r = deg * DEG;
  return { x: Math.sin(r), y: Math.cos(r) };
}

/** Point-in-polygon test for a GeoJSON linear ring of [lon, lat]. */
export function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInMultiPolygon(lon, lat, multiPolygon) {
  return multiPolygon.some((polygon) => {
    if (!pointInRing(lon, lat, polygon[0])) return false;
    return !polygon.slice(1).some((hole) => pointInRing(lon, lat, hole));
  });
}
