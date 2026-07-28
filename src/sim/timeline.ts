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
 * A ship of the line does not pivot.
 *
 * With straight lines between keyframes and heading interpolated separately,
 * a vessel sailed to a corner, turned on the spot, and set off again: the
 * corner is in the path, and the heading was not tied to it. Real hulls carry
 * their way round a curve, and in the airs of that morning — under two knots
 * of wind, with a mile of sea room — the turn is a long, shallow one.
 *
 * So the path is a centripetal Catmull-Rom spline through the plotted
 * keyframes, which passes through every one of them exactly while rounding the
 * corners between; and the heading comes from the *tangent of that curve*, so
 * the bow follows the water she is actually moving through. The rate of turn is
 * then held to what a ship of the line could manage.
 */

/**
 * The heading is the direction made good over this much time either side.
 *
 * Taking the tangent at a point makes the bow follow every wrinkle of the
 * curve, and a tight corner then swings it at two hundred degrees a minute —
 * a hull spinning, which is precisely the complaint. Reading the direction over
 * three minutes of sailing instead gives the course she is actually making, and
 * bounds how fast it can change without needing to remember anything: the
 * result still depends only on the timestamp.
 */
const HEADING_WINDOW_MS = 240_000;
const HEADING_SAMPLES = 8;
/** Below this, a hull has no steerage way and keeps whatever heading she had. */
const MIN_STEERAGE_MS = 0.05;

/** Centripetal Catmull-Rom, which never overshoots or loops the way uniform does. */
function catmullRom(p0: number, p1: number, p2: number, p3: number, f: number): number {
  const f2 = f * f;
  const f3 = f2 * f;
  return (
    0.5 *
    (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3)
  );
}

/** The smoothed path at any instant, without the rest of the reckoning. */
function sampleTrack(kf: readonly Keyframe[], timeMs: number): { lat: number; lon: number } {
  const first = kf[0] as Keyframe;
  const last = kf[kf.length - 1] as Keyframe;
  if (timeMs <= first.timeMs) return { lat: first.lat, lon: first.lon };
  if (timeMs >= last.timeMs) return { lat: last.lat, lon: last.lon };
  const i = findIndex(kf, timeMs);
  const a = kf[i] as Keyframe;
  const b = kf[i + 1] as Keyframe;
  const span = b.timeMs - a.timeMs;
  const f = span > 0 ? (timeMs - a.timeMs) / span : 0;
  const p0 = (kf[i - 1] ?? a) as Keyframe;
  const p3 = (kf[i + 2] ?? b) as Keyframe;
  return {
    lat: catmullRom(p0.lat, a.lat, b.lat, p3.lat, f),
    lon: catmullRom(p0.lon, a.lon, b.lon, p3.lon, f),
  };
}

/**
 * Position of a vessel at an arbitrary historical timestamp.
 *
 * The result depends only on the timestamp, never on the direction of travel
 * through the timeline, so scrubbing backwards reproduces exactly the forward
 * positions.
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

  // The two keyframes either side give the curve its shape at the corners.
  const p0 = (kf[i - 1] ?? a) as Keyframe;
  const p3 = (kf[i + 2] ?? b) as Keyframe;
  const lat = catmullRom(p0.lat, a.lat, b.lat, p3.lat, f);
  const lon = catmullRom(p0.lon, a.lon, b.lon, p3.lon, f);

  /*
   * Heading from the tangent of the curve, sampled a moment either side. A
   * vessel barely moving has no course to point along — a dismasted hulk lies
   * where the sea leaves her — so below steerage way the plotted heading is
   * kept, and the two are blended across the threshold rather than snapping.
   */
  /*
   * The mean course over four minutes of sailing.
   *
   * The reconstruction wobbles: a vessel whose engagement changes can be moved
   * a hundred metres one way and back again between keyframes, and any heading
   * read from a short window swings with it — Intrépide managed five hundred
   * degrees a minute. This walks the smoothed path across the window in equal
   * steps and averages the *directions* of those steps, weighted by how far she
   * went in each. Two opposite wobbles cancel, a real turn does not, and
   * nothing is remembered between frames: the same timestamp always gives the
   * same heading.
   */
  const cosLat = Math.cos((lat * Math.PI) / 180);
  let dNorth = 0;
  let dEast = 0;
  let madeGoodM = 0;
  let previous = sampleTrack(kf, timeMs - HEADING_WINDOW_MS);
  for (let sample = 1; sample <= HEADING_SAMPLES; sample += 1) {
    const at = timeMs - HEADING_WINDOW_MS + (2 * HEADING_WINDOW_MS * sample) / HEADING_SAMPLES;
    const here = sampleTrack(kf, at);
    const north = (here.lat - previous.lat) * EARTH_M_PER_DEG_LAT;
    const east = (here.lon - previous.lon) * EARTH_M_PER_DEG_LAT * cosLat;
    dNorth += north;
    dEast += east;
    madeGoodM += Math.hypot(north, east);
    previous = here;
  }

  const legNorth = (b.lat - a.lat) * EARTH_M_PER_DEG_LAT;
  const legEast = (b.lon - a.lon) * EARTH_M_PER_DEG_LAT * cosLat;
  const speedMs = span > 0 ? Math.hypot(legNorth, legEast) / (span / 1000) : 0;

  /*
   * Between the course she is making and the heading the data plots.
   *
   * The plotted headings carry a deliberate per-ship leeway offset that the
   * course made good knows nothing about, so the two are blended rather than
   * one replacing the other. The blend also has to be *gradual* in the amount
   * of way the vessel has: switching between them at a threshold put a
   * five-hundred-degree-a-minute flick into Aigle's track at the moment she
   * lost steerage. Below 20 m made good over the window she keeps her plotted
   * heading entirely; above 90 m the course made good has most of the say.
   */
  const plotted = lerpHeadingDeg(a.headingDeg, b.headingDeg, f);
  let headingDeg = plotted;
  if (madeGoodM > 40 && speedMs > MIN_STEERAGE_MS) {
    const course = (((Math.atan2(dEast, dNorth) * 180) / Math.PI) + 360) % 360;
    // Fading in over a wide band of way made, so the changeover is gradual.
    const authority = Math.min(1, (madeGoodM - 40) / 260);
    headingDeg = lerpHeadingDeg(plotted, course, authority);
  }

  return {
    lat,
    lon,
    headingDeg,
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
 *
 * It drops further still, to 15×, around a moment the battle turns on. There is
 * only one on 21 October: the French Achille's magazine. At 120× the single
 * ship destroyed on the day — the magazine going up, the spars coming down, the
 * wreck burning and settling while the boats pull for survivors — is over in
 * about four seconds, which is not enough time to see that anything happened at
 * all. `climaxes` are read from the timeline in the same way `firstFireMs` is,
 * so correcting the event corrects the pacing.
 */
export const DYNAMIC_SPEEDS = { beforeFirstFire: 300, afterFirstFire: 120, atClimax: 15 } as const;

/** How long before and after a climax the slow rate is held. */
export const CLIMAX_LEAD_MS = 90_000;
export const CLIMAX_TAIL_MS = 480_000;

/** The magnitude Dynamic playback uses at a given historical time. */
export function dynamicSpeedAt(timeMs: number, firstFireMs: number, climaxes: readonly number[] = []): number {
  for (const at of climaxes) {
    if (timeMs >= at - CLIMAX_LEAD_MS && timeMs <= at + CLIMAX_TAIL_MS) return DYNAMIC_SPEEDS.atClimax;
  }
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
