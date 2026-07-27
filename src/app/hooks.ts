import { useCallback, useEffect, useRef, useState } from 'react';
import { logInfo, logWarn } from './diagnostics';

/**
 * Auto-hiding controls.
 *
 * The controls fade out after a period of inactivity, but never while the user
 * is dragging a slider, holding a menu open, or manipulating the chart. Callers
 * hold the controls open by incrementing `holds`.
 */
export function useAutoHide(delayMs: number, pinned: boolean): {
  visible: boolean;
  reveal: () => void;
  hide: () => void;
  hold: (key: string, held: boolean) => void;
} {
  /*
   * The bar starts out of the way. It appears when it is asked for — the "tap
   * to show controls" strip — and goes again the moment the chart itself is
   * touched, so a pan, a pinch or a tap on a ship leaves the whole screen to
   * the battle. The delay-based hide remains as a backstop for a bar left open
   * and forgotten.
   */
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holds = useRef(new Set<string>());

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (pinned || holds.current.size > 0) return;
    timer.current = setTimeout(() => setVisible(false), delayMs);
  }, [delayMs, pinned]);

  const reveal = useCallback(() => {
    setVisible(true);
    schedule();
  }, [schedule]);

  const hide = useCallback(() => {
    if (pinned || holds.current.size > 0) return;
    if (timer.current) clearTimeout(timer.current);
    setVisible(false);
  }, [pinned]);

  /*
   * A hold suppresses hiding; it does not *show* the bar. Showing it here meant
   * that opening any screen — or simply passing through the welcome screen on
   * the way in — hauled the timeline up over the chart without being asked.
   */
  const hold = useCallback(
    (key: string, held: boolean) => {
      if (held) {
        holds.current.add(key);
        if (timer.current) clearTimeout(timer.current);
      } else {
        holds.current.delete(key);
        schedule();
      }
    },
    [schedule],
  );

  useEffect(() => {
    if (pinned) {
      setVisible(true);
      if (timer.current) clearTimeout(timer.current);
      return undefined;
    }
    schedule();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [pinned, schedule]);

  /*
   * A keypress raises the bar; moving the pointer does not.
   *
   * Mouse movement used to count as activity, which meant simply moving the
   * cursor across the sea popped the timeline up over the chart. The bar is
   * shown deliberately — from the "tap to show controls" strip, or by using a
   * keyboard shortcut, which is a deliberate act and needs the bar visible to
   * show what it did.
   */
  useEffect(() => {
    const onKey = (): void => reveal();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reveal]);

  return { visible, reveal, hide, hold };
}

/** Online / offline indicator. */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = (): void => setOnline(true);
    const off = (): void => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
}

/**
 * Screen wake lock while playback is running, released as soon as playback
 * stops or the app is hidden. Feature-detected: where it is unsupported the app
 * simply behaves normally and says so in the settings screen.
 */
export function useWakeLock(active: boolean): { supported: boolean; held: boolean } {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [held, setHeld] = useState(false);
  const sentinel = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    if (!supported) return undefined;
    let cancelled = false;

    const acquire = async (): Promise<void> => {
      if (!active || document.visibilityState !== 'visible') return;
      try {
        const wl = (navigator as unknown as { wakeLock: { request(type: 'screen'): Promise<WakeLockSentinelLike> } })
          .wakeLock;
        const s = await wl.request('screen');
        if (cancelled) {
          void s.release();
          return;
        }
        sentinel.current = s;
        setHeld(true);
        s.addEventListener('release', () => setHeld(false));
        logInfo('Screen wake lock acquired');
      } catch (err) {
        logWarn('Screen wake lock refused', String(err));
      }
    };

    const release = (): void => {
      const s = sentinel.current;
      sentinel.current = null;
      if (s && !s.released) void s.release();
      setHeld(false);
    };

    if (active) void acquire();
    else release();

    const onVisibility = (): void => {
      if (document.visibilityState === 'visible' && active) void acquire();
      else release();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [active, supported]);

  return { supported, held };
}

/** Landscape / portrait, used for the layout and the rotate suggestion. */
export function useOrientationHint(): { landscape: boolean; narrow: boolean } {
  const [state, setState] = useState(() => ({
    landscape: typeof window === 'undefined' ? true : window.innerWidth >= window.innerHeight,
    narrow: typeof window === 'undefined' ? false : window.innerWidth < 720,
  }));
  useEffect(() => {
    const update = (): void =>
      setState({ landscape: window.innerWidth >= window.innerHeight, narrow: window.innerWidth < 720 });
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);
  return state;
}

/** Subscribe to a media query without breaking server-side or test rendering. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof matchMedia === 'function' ? matchMedia(query).matches : false,
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const mq = matchMedia(query);
    const handler = (): void => setMatches(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [query]);
  return matches;
}
