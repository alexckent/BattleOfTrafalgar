import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useGeolocation, MAX_TRACK_POINTS } from '@/gps/useGeolocation';
import { useDeviceOrientation } from '@/sensors/useDeviceOrientation';
import { simulatedFixAt, SIMULATED_ROUTE } from '@/gps/simulatedRoute';
const originalGeolocation = navigator.geolocation;
afterEach(() => {
    Object.defineProperty(navigator, 'geolocation', { value: originalGeolocation, configurable: true });
    vi.useRealTimers();
});
function stubGeolocation(impl) {
    Object.defineProperty(navigator, 'geolocation', {
        value: { watchPosition: vi.fn(), clearWatch: vi.fn(), getCurrentPosition: vi.fn(), ...impl },
        configurable: true,
    });
}
describe('geolocation permission and failure handling', () => {
    it('handles a denied permission with an actionable message', async () => {
        stubGeolocation({
            watchPosition: (_ok, err) => {
                err?.({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
                return 1;
            },
        });
        const { result } = renderHook(() => useGeolocation({ simulated: false, enabled: true }));
        act(() => result.current.request());
        await waitFor(() => expect(result.current.status).toBe('denied'));
        expect(result.current.errorMessage).toMatch(/Privacy & Security/);
        expect(result.current.fix).toBeNull();
    });
    it('handles an unavailable position', async () => {
        stubGeolocation({
            watchPosition: (_ok, err) => {
                err?.({ code: 2, message: 'unavailable', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
                return 1;
            },
        });
        const { result } = renderHook(() => useGeolocation({ simulated: false, enabled: true }));
        act(() => result.current.request());
        await waitFor(() => expect(result.current.status).toBe('unavailable'));
        expect(result.current.errorMessage).toMatch(/not available/i);
    });
    it('handles a timeout without losing the app', async () => {
        stubGeolocation({
            watchPosition: (_ok, err) => {
                err?.({ code: 3, message: 'timeout', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
                return 1;
            },
        });
        const { result } = renderHook(() => useGeolocation({ simulated: false, enabled: true }));
        act(() => result.current.request());
        await waitFor(() => expect(result.current.status).toBe('timeout'));
    });
    it('reports an unsupported browser', async () => {
        Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
        const { result } = renderHook(() => useGeolocation({ simulated: false, enabled: true }));
        act(() => result.current.request());
        await waitFor(() => expect(result.current.status).toBe('unsupported'));
    });
    it('accepts a null heading and a null speed without failing', async () => {
        stubGeolocation({
            watchPosition: (ok) => {
                ok?.({
                    coords: { latitude: 36.3, longitude: -6.3, accuracy: 12, altitude: null, altitudeAccuracy: null, heading: null, speed: null, toJSON: () => ({}) },
                    timestamp: Date.now(),
                    toJSON: () => ({}),
                });
                return 1;
            },
        });
        const { result } = renderHook(() => useGeolocation({ simulated: false, enabled: true }));
        act(() => result.current.request());
        await waitFor(() => expect(result.current.fix).not.toBeNull());
        expect(result.current.fix.headingDeg).toBeNull();
        expect(result.current.speedKn).toBeNull();
    });
    it('marks an old fix as stale rather than presenting it as live', async () => {
        stubGeolocation({
            watchPosition: (ok) => {
                ok?.({
                    coords: { latitude: 36.3, longitude: -6.3, accuracy: 12, altitude: null, altitudeAccuracy: null, heading: null, speed: null, toJSON: () => ({}) },
                    timestamp: Date.now() - 120_000,
                    toJSON: () => ({}),
                });
                return 1;
            },
        });
        const { result } = renderHook(() => useGeolocation({ simulated: false, enabled: true }));
        act(() => result.current.request());
        await waitFor(() => expect(result.current.fix).not.toBeNull());
        expect(result.current.stale).toBe(true);
        expect(result.current.ageMs).toBeGreaterThan(60_000);
    });
    it('caps the retained movement track and can clear it', async () => {
        expect(MAX_TRACK_POINTS).toBe(600);
        const { result } = renderHook(() => useGeolocation({ simulated: true, enabled: true }));
        act(() => result.current.request());
        await waitFor(() => expect(result.current.track.length).toBeGreaterThan(0));
        act(() => result.current.clearTrack());
        expect(result.current.track).toEqual([]);
        act(() => result.current.stop());
    });
    it('flags a simulated position as simulated', async () => {
        const { result } = renderHook(() => useGeolocation({ simulated: true, enabled: true }));
        act(() => result.current.request());
        await waitFor(() => expect(result.current.fix).not.toBeNull());
        expect(result.current.fix.simulated).toBe(true);
        act(() => result.current.stop());
    });
});
describe('simulated cruise route', () => {
    it('starts off Cádiz and runs south past Cape Trafalgar', () => {
        const first = SIMULATED_ROUTE[0];
        const last = SIMULATED_ROUTE[SIMULATED_ROUTE.length - 1];
        expect(first.lat).toBeGreaterThan(36.5);
        expect(last.lat).toBeLessThan(36.15);
    });
    it('produces a moving, southbound fix', () => {
        const a = simulatedFixAt(0);
        const b = simulatedFixAt(600_000);
        expect(b.lat).toBeLessThan(a.lat);
        expect(a.speedMs).toBeGreaterThan(0);
        expect(a.simulated).toBe(true);
    });
    it('passes through the battle theatre', () => {
        let inside = false;
        for (let ms = 0; ms < 5_000_000; ms += 60_000) {
            const f = simulatedFixAt(ms);
            const d = Math.hypot((f.lat - 36.285) * 111_195, (f.lon + 6.305) * 111_195 * Math.cos(0.633));
            if (d < 24_000)
                inside = true;
        }
        expect(inside).toBe(true);
    });
});
describe('compass permission', () => {
    it('reports unavailable when the device does not support orientation', async () => {
        const original = window.DeviceOrientationEvent;
        // @ts-expect-error deliberately removing the constructor
        delete window.DeviceOrientationEvent;
        const { result } = renderHook(() => useDeviceOrientation(true));
        await act(async () => {
            await result.current.request();
        });
        expect(result.current.headingDeg).toBeNull();
        window.DeviceOrientationEvent = original;
    });
    it('handles a refused Motion & Orientation permission with instructions', async () => {
        const ctor = function DeviceOrientationEvent() { };
        ctor.requestPermission = async () => 'denied';
        const original = window.DeviceOrientationEvent;
        window.DeviceOrientationEvent = ctor;
        const { result } = renderHook(() => useDeviceOrientation(true));
        await act(async () => {
            await result.current.request();
        });
        expect(result.current.permission).toBe('denied');
        expect(result.current.errorMessage).toMatch(/Motion & Orientation Access/);
        window.DeviceOrientationEvent = original;
    });
    it('accepts a granted permission and reads a compass heading', async () => {
        const ctor = function DeviceOrientationEvent() { };
        ctor.requestPermission = async () => 'granted';
        const original = window.DeviceOrientationEvent;
        window.DeviceOrientationEvent = ctor;
        const { result } = renderHook(() => useDeviceOrientation(true));
        await act(async () => {
            await result.current.request();
        });
        expect(result.current.permission).toBe('granted');
        act(() => {
            const event = new Event('deviceorientation');
            event.webkitCompassHeading = 137;
            event.webkitCompassAccuracy = 10;
            window.dispatchEvent(event);
        });
        await waitFor(() => expect(result.current.headingDeg).toBeCloseTo(137));
        window.DeviceOrientationEvent = original;
    });
});
