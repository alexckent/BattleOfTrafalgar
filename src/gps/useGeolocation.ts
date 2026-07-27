import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MS_TO_KN } from '@/geo/geodesy';
import { deriveCourse, type FixLike } from '@/geo/heading';
import { simulatedFixAt } from './simulatedRoute';

/**
 * Live position.
 *
 * Nothing here ever leaves the device. There is no network call, no analytics
 * and no persistence of coordinates beyond the in-memory recent track, which is
 * capped and cleared on request.
 */

/** Documented local limit on the retained movement track. */
export const MAX_TRACK_POINTS = 600;
/** A fix older than this is shown as stale rather than presented as live. */
export const STALE_FIX_MS = 15_000;

export interface Fix {
  lat: number;
  lon: number;
  accuracyM: number | null;
  altitudeM: number | null;
  speedMs: number | null;
  headingDeg: number | null;
  timestamp: number;
  simulated: boolean;
}

export type GeolocationStatus =
  | 'idle'
  | 'unsupported'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'timeout';

export interface GeolocationState {
  status: GeolocationStatus;
  fix: Fix | null;
  previousFix: Fix | null;
  derivedCourseDeg: number | null;
  derivedSpeedKn: number | null;
  track: { lat: number; lon: number; t: number }[];
  errorMessage: string | null;
  /** Age of the newest fix in milliseconds, or null when there is none. */
  ageMs: number | null;
  stale: boolean;
}

export interface GeolocationApi extends GeolocationState {
  request: () => void;
  stop: () => void;
  clearTrack: () => void;
  speedKn: number | null;
}

const ERROR_MESSAGES: Record<number, string> = {
  1: 'Location permission was refused. You can re-enable it in Settings › Privacy & Security › Location Services › Safari (or the app on your Home Screen).',
  2: 'Your position is not available at the moment. This is common below decks or in a metal-hulled vessel; try again near a window or on an open deck.',
  3: 'Getting a position fix is taking too long. The app is still trying.',
};

export function useGeolocation(options: { simulated: boolean; enabled: boolean }): GeolocationApi {
  const { simulated, enabled } = options;
  const [state, setState] = useState<GeolocationState>({
    status: 'idle',
    fix: null,
    previousFix: null,
    derivedCourseDeg: null,
    derivedSpeedKn: null,
    track: [],
    errorMessage: null,
    ageMs: null,
    stale: false,
  });
  const watchId = useRef<number | null>(null);
  const simTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const simStart = useRef<number>(0);
  const [tick, setTick] = useState(0);

  const pushFix = useCallback((fix: Fix) => {
    setState((prev) => {
      const derived = prev.fix ? deriveCourse(prev.fix as FixLike, fix as FixLike) : null;
      const track = [...prev.track, { lat: fix.lat, lon: fix.lon, t: fix.timestamp }];
      if (track.length > MAX_TRACK_POINTS) track.splice(0, track.length - MAX_TRACK_POINTS);
      return {
        ...prev,
        status: 'granted',
        previousFix: prev.fix,
        fix,
        derivedCourseDeg: derived ? derived.courseDeg : prev.derivedCourseDeg,
        derivedSpeedKn: derived ? derived.speedKn : prev.derivedSpeedKn,
        track,
        errorMessage: null,
      };
    });
  }, []);

  const stop = useCallback(() => {
    if (watchId.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    if (simTimer.current !== null) {
      clearInterval(simTimer.current);
      simTimer.current = null;
    }
  }, []);

  const request = useCallback(() => {
    stop();
    if (simulated) {
      simStart.current = Date.now();
      setState((prev) => ({ ...prev, status: 'granted', errorMessage: null }));
      const emit = (): void => {
        const f = simulatedFixAt(Date.now() - simStart.current);
        pushFix({
          lat: f.lat,
          lon: f.lon,
          accuracyM: f.accuracyM,
          altitudeM: null,
          speedMs: f.speedMs,
          headingDeg: f.headingDeg,
          timestamp: f.timestamp,
          simulated: true,
        });
      };
      emit();
      simTimer.current = setInterval(emit, 1000);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setState((prev) => ({ ...prev, status: 'unsupported', errorMessage: 'This browser does not provide location services.' }));
      return;
    }
    setState((prev) => ({ ...prev, status: 'requesting' }));
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        pushFix({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyM: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
          altitudeM: pos.coords.altitude,
          speedMs: pos.coords.speed !== null && Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
          headingDeg:
            pos.coords.heading !== null && Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
          timestamp: pos.timestamp,
          simulated: false,
        });
      },
      (err) => {
        setState((prev) => ({
          ...prev,
          status: err.code === 1 ? 'denied' : err.code === 3 ? 'timeout' : 'unavailable',
          errorMessage: ERROR_MESSAGES[err.code] ?? err.message,
        }));
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20_000 },
    );
  }, [pushFix, simulated, stop]);

  const clearTrack = useCallback(() => {
    setState((prev) => ({ ...prev, track: [] }));
  }, []);

  // Stop watching when the caller disables the hook. `stop` must NOT be
  // returned as this effect's cleanup: React runs the previous cleanup when
  // `enabled` flips false -> true, which would immediately cancel the watch
  // that was just registered by the GO button.
  useEffect(() => {
    if (!enabled) stop();
  }, [enabled, stop]);

  // Release the watch on unmount only.
  useEffect(() => stop, [stop]);

  // Drive the "age of fix" display without re-rendering the whole tree often.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 1000), 1000);
    return () => clearInterval(id);
  }, []);

  const speedKn = useMemo(() => {
    if (state.fix?.speedMs !== null && state.fix?.speedMs !== undefined) return state.fix.speedMs * MS_TO_KN;
    return state.derivedSpeedKn;
  }, [state.fix, state.derivedSpeedKn]);

  const ageMs = state.fix ? Math.max(0, Date.now() - state.fix.timestamp) : null;

  return {
    ...state,
    ageMs,
    stale: ageMs !== null && ageMs > STALE_FIX_MS,
    request,
    stop,
    clearTrack,
    speedKn,
    // `tick` is referenced so the age recomputes each second.
    ...(tick >= 0 ? {} : {}),
  };
}
