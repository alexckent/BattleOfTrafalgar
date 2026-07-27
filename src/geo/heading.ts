import { angleDeltaDeg, bearingDeg, distanceM, MS_TO_KN, normaliseDeg } from './geodesy';

/**
 * Heading sources, in the order the application prefers them when the vessel is
 * making way. See HELP for the user-facing explanation.
 */
export type HeadingSource = 'gps-course' | 'derived-course' | 'compass' | 'manual' | 'none';

export interface HeadingEstimate {
  headingDeg: number;
  source: HeadingSource;
  /** 0..1. Below `MIN_TRUSTED_QUALITY` the estimate should not drive the map. */
  quality: number;
  reason: string;
}

export const MIN_TRUSTED_QUALITY = 0.35;

/**
 * A vessel must be making at least this much way before course over ground
 * means anything. Below it, GPS noise dominates and the derived course spins.
 */
export const MIN_SPEED_FOR_COURSE_KN = 1.5;

/**
 * A derived course is only computed when the vessel has moved further than
 * this multiple of the position accuracy radius. Two fixes 5 m apart with a
 * 30 m accuracy radius carry no directional information at all.
 */
export const MIN_TRAVEL_ACCURACY_MULTIPLE = 2;

export interface FixLike {
  lat: number;
  lon: number;
  accuracyM: number | null;
  speedMs: number | null;
  headingDeg: number | null;
  timestamp: number;
}

/**
 * Derive a course over ground from two successive fixes, or return null when
 * the movement is too small or too slow to be meaningful.
 */
export function deriveCourse(previous: FixLike, current: FixLike): { courseDeg: number; speedKn: number } | null {
  const dt = (current.timestamp - previous.timestamp) / 1000;
  if (!(dt > 0)) return null;
  const d = distanceM(previous.lat, previous.lon, current.lat, current.lon);
  const accuracy = Math.max(previous.accuracyM ?? 0, current.accuracyM ?? 0, 1);
  if (d < accuracy * MIN_TRAVEL_ACCURACY_MULTIPLE) return null;
  const speedKn = (d / dt) * MS_TO_KN;
  if (speedKn < MIN_SPEED_FOR_COURSE_KN) return null;
  return { courseDeg: bearingDeg(previous.lat, previous.lon, current.lat, current.lon), speedKn };
}

/** Choose the best available heading for the current mode and data. */
export function selectHeading(input: {
  gpsHeadingDeg: number | null;
  gpsSpeedKn: number | null;
  derivedCourseDeg: number | null;
  derivedSpeedKn: number | null;
  compassHeadingDeg: number | null;
  compassAccuracyDeg: number | null;
  manualRotationDeg: number;
  mode: 'north-up' | 'course-up' | 'compass-up' | 'free';
}): HeadingEstimate {
  const {
    gpsHeadingDeg, gpsSpeedKn, derivedCourseDeg, derivedSpeedKn,
    compassHeadingDeg, compassAccuracyDeg, manualRotationDeg, mode,
  } = input;

  if (mode === 'north-up') {
    return { headingDeg: 0, source: 'none', quality: 1, reason: 'North Up: the chart is fixed with true north at the top.' };
  }
  if (mode === 'free') {
    return { headingDeg: normaliseDeg(manualRotationDeg), source: 'manual', quality: 1, reason: 'Free rotation: you are turning the chart by hand.' };
  }
  if (mode === 'compass-up') {
    if (compassHeadingDeg === null) {
      return { headingDeg: 0, source: 'none', quality: 0, reason: 'No compass reading available — falling back to North Up.' };
    }
    // Apple reports heading accuracy in degrees; smaller is better.
    const acc = compassAccuracyDeg ?? 25;
    const quality = Math.max(0.1, Math.min(1, 1 - acc / 60));
    return {
      headingDeg: normaliseDeg(compassHeadingDeg),
      source: 'compass',
      quality,
      reason: `Phone compass, reported accuracy ±${Math.round(acc)}°. Large steel structures can deflect it.`,
    };
  }

  // course-up
  if (gpsHeadingDeg !== null && (gpsSpeedKn ?? 0) >= MIN_SPEED_FOR_COURSE_KN) {
    const quality = Math.min(1, 0.6 + ((gpsSpeedKn ?? 0) - MIN_SPEED_FOR_COURSE_KN) / 20);
    return {
      headingDeg: normaliseDeg(gpsHeadingDeg),
      source: 'gps-course',
      quality,
      reason: `Course over ground reported by GPS at ${(gpsSpeedKn ?? 0).toFixed(1)} kn.`,
    };
  }
  if (derivedCourseDeg !== null && (derivedSpeedKn ?? 0) >= MIN_SPEED_FOR_COURSE_KN) {
    const quality = Math.min(0.85, 0.4 + ((derivedSpeedKn ?? 0) - MIN_SPEED_FOR_COURSE_KN) / 20);
    return {
      headingDeg: normaliseDeg(derivedCourseDeg),
      source: 'derived-course',
      quality,
      reason: `Course calculated from successive GPS positions at ${(derivedSpeedKn ?? 0).toFixed(1)} kn.`,
    };
  }
  if (compassHeadingDeg !== null) {
    const acc = compassAccuracyDeg ?? 25;
    return {
      headingDeg: normaliseDeg(compassHeadingDeg),
      source: 'compass',
      quality: Math.max(0.1, Math.min(0.6, 1 - acc / 60)),
      reason: 'Too slow for a reliable course over ground — using the phone compass instead.',
    };
  }
  return {
    headingDeg: 0,
    source: 'none',
    quality: 0,
    reason: 'No reliable heading source — the chart is held North Up.',
  };
}

/**
 * Exponential smoother that works correctly across the 0°/360° boundary.
 * `tau` is the time constant in milliseconds.
 */
export class HeadingSmoother {
  private value: number | null = null;
  private lastMs = 0;

  constructor(private readonly tauMs: number = 1200) {}

  reset(): void {
    this.value = null;
  }

  get current(): number | null {
    return this.value;
  }

  update(targetDeg: number, nowMs: number): number {
    if (this.value === null) {
      this.value = normaliseDeg(targetDeg);
      this.lastMs = nowMs;
      return this.value;
    }
    const dt = Math.max(0, nowMs - this.lastMs);
    this.lastMs = nowMs;
    const alpha = 1 - Math.exp(-dt / this.tauMs);
    this.value = normaliseDeg(this.value + angleDeltaDeg(this.value, normaliseDeg(targetDeg)) * alpha);
    return this.value;
  }
}
