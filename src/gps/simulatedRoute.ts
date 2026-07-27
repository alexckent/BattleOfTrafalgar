import { bearingDeg, distanceM, KN_TO_MS } from '@/geo/geodesy';

/**
 * A built-in simulated cruise track, so that GPS behaviour, Course Up rotation
 * and the theatre geofence can be exercised without travelling to Spain.
 *
 * The route is a plausible southbound cruise-ship track from off Cádiz, across
 * the battle theatre, and on past Cape Trafalgar towards the Strait of
 * Gibraltar. It is ONLY available from the clearly labelled developer and
 * demonstration setting, and positions produced from it are always flagged as
 * simulated so they can never be mistaken for a real fix.
 */

export interface RouteLeg {
  lat: number;
  lon: number;
}

export const SIMULATED_ROUTE: RouteLeg[] = [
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

export interface SimulatedFix {
  lat: number;
  lon: number;
  accuracyM: number;
  speedMs: number;
  headingDeg: number;
  timestamp: number;
  simulated: true;
}

const legLengths = SIMULATED_ROUTE.slice(1).map((p, i) => {
  const prev = SIMULATED_ROUTE[i] as RouteLeg;
  return distanceM(prev.lat, prev.lon, p.lat, p.lon);
});
const totalLength = legLengths.reduce((a, b) => a + b, 0);

/** Position along the route after `elapsedMs`, wrapping at the end. */
export function simulatedFixAt(elapsedMs: number, now: number = Date.now()): SimulatedFix {
  const travelled = ((elapsedMs / 1000) * SIMULATED_SPEED_KN * KN_TO_MS) % totalLength;
  let remaining = travelled;
  for (let i = 0; i < legLengths.length; i += 1) {
    const len = legLengths[i] as number;
    if (remaining <= len || i === legLengths.length - 1) {
      const a = SIMULATED_ROUTE[i] as RouteLeg;
      const b = SIMULATED_ROUTE[i + 1] as RouteLeg;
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
  const first = SIMULATED_ROUTE[0] as RouteLeg;
  return { ...first, accuracyM: 8, speedMs: 0, headingDeg: 180, timestamp: now, simulated: true };
}

export const SIMULATED_ROUTE_LENGTH_M = totalLength;
