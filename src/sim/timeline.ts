import { lerpHeadingDeg } from '@/geo/geodesy';
import type { Keyframe, Track } from '@/types/data';

export interface InterpolatedPosition {
  lat: number;
  lon: number;
  headingDeg: number;
  uncertaintyRadiusM: number;
  confidence: Keyframe['confidence'];
  /** Metres per second implied by the surrounding keyframes. */
  speedMs: number;
  /** True when the timestamp is outside the vessel's keyframe range. */
  clamped: boolean;
}

/** Binary search for the last keyframe at or before `timeMs`. */
function findIndex(keyframes: readonly Keyframe[], timeMs: number): number {
  let lo = 0;
  let hi = keyframes.length - 1;
  if (keyframes.length === 0) return -1;
  if (timeMs < (keyframes[0] as Keyframe).timeMs) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((keyframes[mid] as Keyframe).timeMs <= timeMs) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const EARTH_M_PER_DEG_LAT = 111132.95;

/**
 * Position of a vessel at an arbitrary historical timestamp.
 *
 * Interpolation is linear in geographic coordinates between keyframes, and
 * shortest-arc in heading so that a vessel turning through north does not spin
 * the long way round. The result depends only on the timestamp, never on the
 * direction of travel through the timeline, so scrubbing backwards reproduces
 * exactly the forward positions.
 */
export function interpolateTrack(track: Track, timeMs: number): InterpolatedPosition | null {
  const kf = track.keyframes;
  if (kf.length === 0) return null;
  const first = kf[0] as Keyframe;
  const last = kf[kf.length - 1] as Keyframe;

  if (timeMs <= first.timeMs) {
    return {
      lat: first.lat, lon: first.lon, headingDeg: first.headingDeg,
      uncertaintyRadiusM: first.uncertaintyRadiusM, confidence: first.confidence,
      speedMs: 0, clamped: timeMs < first.timeMs,
    };
  }
  if (timeMs >= last.timeMs) {
    return {
      lat: last.lat, lon: last.lon, headingDeg: last.headingDeg,
      uncertaintyRadiusM: last.uncertaintyRadiusM, confidence: last.confidence,
      speedMs: 0, clamped: timeMs > last.timeMs,
    };
  }

  const i = findIndex(kf, timeMs);
  const a = kf[i] as Keyframe;
  const b = kf[i + 1] as Keyframe;
  const span = b.timeMs - a.timeMs;
  const f = span > 0 ? (timeMs - a.timeMs) / span : 0;

  const lat = a.lat + (b.lat - a.lat) * f;
  const lon = a.lon + (b.lon - a.lon) * f;
  const dLatM = (b.lat - a.lat) * EARTH_M_PER_DEG_LAT;
  const dLonM = (b.lon - a.lon) * EARTH_M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
  const speedMs = span > 0 ? Math.hypot(dLatM, dLonM) / (span / 1000) : 0;

  return {
    lat,
    lon,
    headingDeg: lerpHeadingDeg(a.headingDeg, b.headingDeg, f),
    uncertaintyRadiusM: a.uncertaintyRadiusM + (b.uncertaintyRadiusM - a.uncertaintyRadiusM) * f,
    confidence: f < 0.5 ? a.confidence : b.confidence,
    speedMs,
    clamped: false,
  };
}

/** The portion of a track already sailed at `timeMs`, for drawing a past track. */
export function trackUpTo(track: Track, timeMs: number): { lat: number; lon: number }[] {
  const out: { lat: number; lon: number }[] = [];
  for (const k of track.keyframes) {
    if (k.timeMs > timeMs) break;
    out.push({ lat: k.lat, lon: k.lon });
  }
  const now = interpolateTrack(track, timeMs);
  if (now && !now.clamped) out.push({ lat: now.lat, lon: now.lon });
  return out;
}

/** The remaining reconstructed track after `timeMs`, for the projected path. */
export function trackAfter(track: Track, timeMs: number): { lat: number; lon: number }[] {
  const now = interpolateTrack(track, timeMs);
  const out: { lat: number; lon: number }[] = [];
  if (now && !now.clamped) out.push({ lat: now.lat, lon: now.lon });
  for (const k of track.keyframes) {
    if (k.timeMs <= timeMs) continue;
    out.push({ lat: k.lat, lon: k.lon });
  }
  return out;
}

/**
 * Fixed-step simulation clock.
 *
 * Historical time advances by `elapsedRealMs * speed`, independent of frame
 * rate: a slow frame produces a bigger step, not a different sequence. The
 * clock is clamped to the battle's bounds and is fully serialisable.
 */
export interface ClockState {
  timeMs: number;
  playing: boolean;
  /** Positive for forward playback, negative for reverse. */
  speed: number;
}

export const PLAYBACK_SPEEDS = [1, 5, 10, 30, 60, 120, 300] as const;

/**
 * Dynamic playback.
 *
 * The morning of 21 October is six hours of two fleets creeping towards one
 * another in almost no wind; the battle itself is five hours of everything
 * happening at once. One speed cannot serve both. Dynamic runs the approach at
 * 300×, so the whole forenoon passes in about a minute, and drops to 120× the
 * moment the first shots are fired, which is where there is something to watch.
 */
export const DYNAMIC_SPEEDS = { beforeFirstFire: 300, afterFirstFire: 120 } as const;

/** The magnitude Dynamic playback uses at a given historical time. */
export function dynamicSpeedAt(timeMs: number, firstFireMs: number): number {
  return timeMs < firstFireMs ? DYNAMIC_SPEEDS.beforeFirstFire : DYNAMIC_SPEEDS.afterFirstFire;
}
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** Advance the clock. Pure: same inputs always give the same output. */
export function advanceClock(
  clock: ClockState,
  realDeltaMs: number,
  bounds: { startMs: number; endMs: number },
  loop = false,
): ClockState {
  if (!clock.playing) return clock;
  // Guard against a very long stall (tab suspended) producing a huge jump.
  const dt = Math.min(realDeltaMs, 250);
  const next = clock.timeMs + dt * clock.speed;
  const span = Math.max(1, bounds.endMs - bounds.startMs);
  /*
   * Looping wraps by the *overshoot*, not to the boundary exactly, so the
   * sequence of states does not depend on the frame rate any more than it does
   * anywhere else in playback. Reverse playback wraps the other way, from first
   * light back round to nightfall.
   */
  if (next <= bounds.startMs) {
    if (!loop) return { ...clock, timeMs: bounds.startMs, playing: false };
    const over = (bounds.startMs - next) % span;
    return { ...clock, timeMs: bounds.endMs - over };
  }
  if (next >= bounds.endMs) {
    if (!loop) return { ...clock, timeMs: bounds.endMs, playing: false };
    const over = (next - bounds.endMs) % span;
    return { ...clock, timeMs: bounds.startMs + over };
  }
  return { ...clock, timeMs: next };
}

/** Format a battle timestamp as ship's time, e.g. "13:15". */
export function formatBattleTime(timeMs: number): string {
  const d = new Date(timeMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatBattleTimeWithSeconds(timeMs: number): string {
  const d = new Date(timeMs);
  return `${formatBattleTime(timeMs)}:${String(d.getUTCSeconds()).padStart(2, '0')}`;
}
