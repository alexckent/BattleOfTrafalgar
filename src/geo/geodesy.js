import { DEG, EARTH_RADIUS_M } from './projection';
/** Great-circle distance in metres between two WGS84 points (haversine). */
export function distanceM(aLat, aLon, bLat, bLon) {
    const dLat = (bLat - aLat) * DEG;
    const dLon = (bLon - aLon) * DEG;
    const s = Math.sin(dLat / 2) ** 2 +
        Math.cos(aLat * DEG) * Math.cos(bLat * DEG) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}
/** Initial great-circle bearing in degrees (0 = true north, clockwise). */
export function bearingDeg(aLat, aLon, bLat, bLon) {
    const p1 = aLat * DEG;
    const p2 = bLat * DEG;
    const dl = (bLon - aLon) * DEG;
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return normaliseDeg(Math.atan2(y, x) / DEG);
}
/** Wrap any angle into [0, 360). */
export function normaliseDeg(deg) {
    const d = deg % 360;
    return d < 0 ? d + 360 : d;
}
/** Signed smallest difference b − a, in (−180, 180]. */
export function angleDeltaDeg(a, b) {
    let d = (b - a) % 360;
    if (d > 180)
        d -= 360;
    if (d <= -180)
        d += 360;
    return d;
}
/**
 * Interpolate between two headings the short way round, so that
 * lerpHeading(350, 10, 0.5) === 0 rather than 180.
 */
export function lerpHeadingDeg(a, b, f) {
    return normaliseDeg(a + angleDeltaDeg(a, b) * f);
}
/** Metres per second to knots. */
export const MS_TO_KN = 1 / 0.514444;
/** Knots to metres per second. */
export const KN_TO_MS = 0.514444;
export function metresToNauticalMiles(m) {
    return m / 1852;
}
/** 16-point compass label for a bearing. */
const POINTS = [
    'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
];
export function compassPoint(deg) {
    const i = Math.round(normaliseDeg(deg) / 22.5) % 16;
    return POINTS[i] ?? 'N';
}
/** Point-in-ring test for a GeoJSON linear ring of [lon, lat] pairs. */
export function pointInRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const pi = ring[i];
        const pj = ring[j];
        if (!pi || !pj)
            continue;
        const xi = pi[0];
        const yi = pi[1];
        const xj = pj[0];
        const yj = pj[1];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi)
            inside = !inside;
    }
    return inside;
}
export function pointInMultiPolygon(lon, lat, multiPolygon) {
    return multiPolygon.some((polygon) => {
        const outer = polygon[0];
        if (!outer || !pointInRing(lon, lat, outer))
            return false;
        return !polygon.slice(1).some((hole) => pointInRing(lon, lat, hole));
    });
}
