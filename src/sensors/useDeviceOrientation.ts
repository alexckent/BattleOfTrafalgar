import { useCallback, useEffect, useRef, useState } from 'react';
import { normaliseDeg } from '@/geo/geodesy';
import type { PermissionChoice } from './types';

/**
 * Phone compass.
 *
 * iOS requires `DeviceOrientationEvent.requestPermission()` to be called from a
 * genuine user gesture, so this hook never asks on its own — `request()` must be
 * wired to a button. A magnetic compass inside a steel-hulled ship is often
 * badly wrong; the reported accuracy is surfaced so the user can judge it.
 */

interface WebkitDeviceOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

type PermissionRequester = { requestPermission?: () => Promise<'granted' | 'denied'> };

export interface CompassState {
  permission: PermissionChoice;
  headingDeg: number | null;
  /** Reported accuracy in degrees; larger is worse. -1 means uncalibrated. */
  accuracyDeg: number | null;
  supported: boolean;
  errorMessage: string | null;
}

export interface CompassApi extends CompassState {
  request: () => Promise<void>;
  stop: () => void;
}

export function useDeviceOrientation(enabled: boolean): CompassApi {
  const supported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  const [state, setState] = useState<CompassState>({
    permission: 'not-asked',
    headingDeg: null,
    accuracyDeg: null,
    supported,
    errorMessage: null,
  });
  const handlerRef = useRef<((e: DeviceOrientationEvent) => void) | null>(null);

  const stop = useCallback(() => {
    if (handlerRef.current) {
      window.removeEventListener('deviceorientation', handlerRef.current);
      window.removeEventListener('deviceorientationabsolute', handlerRef.current as EventListener);
      handlerRef.current = null;
    }
  }, []);

  const attach = useCallback(() => {
    stop();
    const handler = (event: DeviceOrientationEvent): void => {
      const e = event as WebkitDeviceOrientationEvent;
      if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
        // Safari reports a true-north compass heading directly.
        setState((prev) => ({
          ...prev,
          headingDeg: normaliseDeg(e.webkitCompassHeading as number),
          accuracyDeg:
            typeof e.webkitCompassAccuracy === 'number' && e.webkitCompassAccuracy >= 0
              ? e.webkitCompassAccuracy
              : null,
        }));
        return;
      }
      if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
        // On other browsers `alpha` is counter-clockwise from north.
        setState((prev) => ({
          ...prev,
          headingDeg: normaliseDeg(360 - event.alpha!),
          accuracyDeg: event.absolute ? 15 : 40,
        }));
      }
    };
    handlerRef.current = handler;
    window.addEventListener('deviceorientation', handler, { passive: true });
    window.addEventListener('deviceorientationabsolute', handler as EventListener, { passive: true });
  }, [stop]);

  const request = useCallback(async () => {
    if (!supported) {
      setState((prev) => ({ ...prev, permission: 'unavailable', errorMessage: 'This device does not report orientation.' }));
      return;
    }
    const ctor = window.DeviceOrientationEvent as unknown as PermissionRequester;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const result = await ctor.requestPermission();
        if (result !== 'granted') {
          setState((prev) => ({
            ...prev,
            permission: 'denied',
            errorMessage:
              'Motion & Orientation access was refused. You can re-enable it in Settings › Apps › Safari › Motion & Orientation Access, then reload the app.',
          }));
          return;
        }
      } catch (err) {
        setState((prev) => ({ ...prev, permission: 'denied', errorMessage: String(err) }));
        return;
      }
    }
    setState((prev) => ({ ...prev, permission: 'granted', errorMessage: null }));
    attach();
  }, [attach, supported]);

  /*
   * Stop only when the caller disables the compass — never as this effect's
   * cleanup. On a browser that needs no permission prompt, `request()` attaches
   * the listener synchronously inside the same tap that flips `enabled` to
   * true; a cleanup that ran `stop` on the following re-render would tear that
   * listener straight back off. The unmount case is handled on its own below,
   * exactly as the geolocation hook does it.
   */
  useEffect(() => {
    if (!enabled) stop();
  }, [enabled, stop]);

  useEffect(() => stop, [stop]);

  return { ...state, request, stop };
}
