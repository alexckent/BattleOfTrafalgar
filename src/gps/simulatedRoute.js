import { bearingDeg, distanceM, KN_TO_MS } from '@/geo/geodesy';
export const SIMULATED_ROUTE = [
    { lat: 36.545, lon: -6.36 },
    { lat: 36.47, lon: -6.42 },
    { lat: 36.4, lon: -6.42 },
    { lat: 36.33, lon: -6.38 },
    { lat: 36.29, lon: -6.31 },
    { lat: 36.25, lon: -6.24 },
    { lat: 36.2, lon: -6.14 },
    { lat: 36.15, lon: -6.05 },
    { lat: 36.09, lon: -5.94 },
];
export const SIMULATED_SPEED_KN = 16;
const legLengths = SIMULATED_ROUTE.slice(1).map((p, i) => {
    const prev = SIMULATED_ROUTE[i];
    return distanceM(prev.lat, prev.lon, p.lat, p.lon);
});
const totalLength = legLengths.reduce((a, b) => a + b, 0);
/** Position along the route after `elapsedMs`, wrapping at the end. */
export function simulatedFixAt(elapsedMs, now = Date.now()) {
    const travelled = ((elapsedMs / 1000) * SIMULATED_SPEED_KN * KN_TO_MS) % totalLength;
    let remaining = travelled;
    for (let i = 0; i < legLengths.length; i += 1) {
        const len = legLengths[i];
        if (remaining <= len || i === legLengths.length - 1) {
            const a = SIMULATED_ROUTE[i];
            const b = SIMULATED_ROUTE[i + 1];
            const f = len > 0 ? Math.min(1, remaining / len) : 0;
            return {
                lat: a.lat + (b.lat - a.lat) * f,
                lon: a.lon + (b.lon - a.lon) * f,
                accuracyM: 8,
                speedMs: SIMULATED_SPEED_KN * KN_TO_MS,
                headingDeg: bearingDeg(a.lat, a.lon, b.lat, b.lon),
                timestamp: now,
                simulated: true,
            };
        }
        remaining -= len;
    }
    const first = SIMULATED_ROUTE[0];
    return { ...first, accuracyM: 8, speedMs: 0, headingDeg: 180, timestamp: now, simulated: true };
}
export const SIMULATED_ROUTE_LENGTH_M = totalLength;
