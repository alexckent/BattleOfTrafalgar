import { useCallback, useEffect, useRef, useState } from 'react';
import { logInfo, logWarn } from './diagnostics';
/**
 * Auto-hiding controls.
 *
 * The controls fade out after a period of inactivity, but never while the user
 * is dragging a slider, holding a menu open, or manipulating the chart. Callers
 * hold the controls open by incrementing `holds`.
 */
export function useAutoHide(delayMs, pinned) {
    const [visible, setVisible] = useState(true);
    const timer = useRef(null);
    const holds = useRef(new Set());
    const schedule = useCallback(() => {
        if (timer.current)
            clearTimeout(timer.current);
        if (pinned || holds.current.size > 0)
            return;
        timer.current = setTimeout(() => setVisible(false), delayMs);
    }, [delayMs, pinned]);
    const reveal = useCallback(() => {
        setVisible(true);
        schedule();
    }, [schedule]);
    const hold = useCallback((key, held) => {
        if (held) {
            holds.current.add(key);
            setVisible(true);
            if (timer.current)
                clearTimeout(timer.current);
        }
        else {
            holds.current.delete(key);
            schedule();
        }
    }, [schedule]);
    useEffect(() => {
        if (pinned) {
            setVisible(true);
            if (timer.current)
                clearTimeout(timer.current);
            return undefined;
        }
        schedule();
        return () => {
            if (timer.current)
                clearTimeout(timer.current);
        };
    }, [pinned, schedule]);
    useEffect(() => {
        const onActivity = () => reveal();
        window.addEventListener('keydown', onActivity);
        window.addEventListener('mousemove', onActivity, { passive: true });
        return () => {
            window.removeEventListener('keydown', onActivity);
            window.removeEventListener('mousemove', onActivity);
        };
    }, [reveal]);
    return { visible, reveal, hold };
}
/** Online / offline indicator. */
export function useOnlineStatus() {
    const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
    useEffect(() => {
        const on = () => setOnline(true);
        const off = () => setOnline(false);
        window.addEventListener('online', on);
        window.addEventListener('offline', off);
        return () => {
            window.removeEventListener('online', on);
            window.removeEventListener('offline', off);
        };
    }, []);
    return online;
}
/**
 * Screen wake lock while playback is running, released as soon as playback
 * stops or the app is hidden. Feature-detected: where it is unsupported the app
 * simply behaves normally and says so in the settings screen.
 */
export function useWakeLock(active) {
    const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
    const [held, setHeld] = useState(false);
    const sentinel = useRef(null);
    useEffect(() => {
        if (!supported)
            return undefined;
        let cancelled = false;
        const acquire = async () => {
            if (!active || document.visibilityState !== 'visible')
                return;
            try {
                const wl = navigator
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
            }
            catch (err) {
                logWarn('Screen wake lock refused', String(err));
            }
        };
        const release = () => {
            const s = sentinel.current;
            sentinel.current = null;
            if (s && !s.released)
                void s.release();
            setHeld(false);
        };
        if (active)
            void acquire();
        else
            release();
        const onVisibility = () => {
            if (document.visibilityState === 'visible' && active)
                void acquire();
            else
                release();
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
export function useOrientationHint() {
    const [state, setState] = useState(() => ({
        landscape: typeof window === 'undefined' ? true : window.innerWidth >= window.innerHeight,
        narrow: typeof window === 'undefined' ? false : window.innerWidth < 720,
    }));
    useEffect(() => {
        const update = () => setState({ landscape: window.innerWidth >= window.innerHeight, narrow: window.innerWidth < 720 });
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
export function useMediaQuery(query) {
    const [matches, setMatches] = useState(() => typeof matchMedia === 'function' ? matchMedia(query).matches : false);
    useEffect(() => {
        if (typeof matchMedia !== 'function')
            return undefined;
        const mq = matchMedia(query);
        const handler = () => setMatches(mq.matches);
        mq.addEventListener('change', handler);
        return () => mq.removeEventListener('change', handler);
    }, [query]);
    return matches;
}
