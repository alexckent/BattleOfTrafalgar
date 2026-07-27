import { jsx as _jsx } from "react/jsx-runtime";
import { describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHook } from '@testing-library/react';
import { Controls } from '@/components/Controls';
import { Welcome } from '@/components/Welcome';
import { useAutoHide } from '@/app/hooks';
import { timeline } from '../fixtures';
const bounds = { startMs: timeline.metadata.startMs, endMs: timeline.metadata.endMs };
function renderControls(overrides = {}) {
    const props = {
        timeMs: bounds.startMs + 3_600_000,
        startMs: bounds.startMs,
        endMs: bounds.endMs,
        playing: false,
        speed: 60,
        markers: timeline.events.filter((e) => e.marker),
        precisionLabel: 'approximate time',
        visible: true,
        orientationMode: 'north-up',
        headingSourceLabel: 'North Up',
        onPlayPause: vi.fn(),
        onReset: vi.fn(),
        onSeek: vi.fn(),
        onStep: vi.fn(),
        onSpeed: vi.fn(),
        onReverse: vi.fn(),
        onScrubStart: vi.fn(),
        onScrubEnd: vi.fn(),
        onZoom: vi.fn(),
        onFitBattle: vi.fn(),
        onFindMe: vi.fn(),
        onOrientationMode: vi.fn(),
        onOpenEvents: vi.fn(),
        gpsAvailable: false,
        pinned: false,
        onTogglePin: vi.fn(),
        onInteraction: vi.fn(),
        ...overrides,
    };
    render(_jsx(Controls, { ...props }));
    return props;
}
describe('playback controls', () => {
    it('offers every required playback speed plus a faster overview speed', () => {
        renderControls();
        for (const s of [1, 5, 10, 30, 60, 120]) {
            expect(screen.getByRole('button', { name: `${s} times speed` })).toBeInTheDocument();
        }
        expect(screen.getByRole('button', { name: '300 times speed' })).toBeInTheDocument();
    });
    it('wires play, reset, step and reverse', async () => {
        const user = userEvent.setup();
        const props = renderControls();
        await user.click(screen.getByRole('button', { name: 'Play' }));
        await user.click(screen.getByRole('button', { name: /Reset to the start/i }));
        await user.click(screen.getByRole('button', { name: /Forward ten historical minutes/i }));
        await user.click(screen.getByRole('button', { name: /Reverse playback direction/i }));
        expect(props.onPlayPause).toHaveBeenCalled();
        expect(props.onReset).toHaveBeenCalled();
        expect(props.onStep).toHaveBeenCalledWith(600_000);
        expect(props.onReverse).toHaveBeenCalled();
    });
    it('shows a clear reverse indicator when playing backwards', () => {
        renderControls({ speed: -30, playing: true });
        expect(screen.getByText(/REVERSE 30×/)).toBeInTheDocument();
    });
    it('shows a paused indicator', () => {
        renderControls({ playing: false });
        expect(screen.getByRole('button', { name: 'Play' })).toHaveAttribute('aria-pressed', 'false');
    });
    it('exposes the timeline as an accessible slider with ship’s time', () => {
        renderControls();
        const slider = screen.getByRole('slider', { name: 'Historical time' });
        expect(slider).toHaveAttribute('aria-valuetext', expect.stringContaining("ship's time"));
    });
    it('scrubs forwards and backwards with the keyboard', async () => {
        const user = userEvent.setup();
        const props = renderControls();
        const slider = screen.getByRole('slider', { name: 'Historical time' });
        slider.focus();
        await user.keyboard('{ArrowRight}');
        await user.keyboard('{ArrowLeft}');
        await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
        expect(props.onStep).toHaveBeenCalledWith(60_000);
        expect(props.onStep).toHaveBeenCalledWith(-60_000);
        expect(props.onStep).toHaveBeenCalledWith(600_000);
    });
    it('places a marker for every major event and jumps to it', async () => {
        const user = userEvent.setup();
        const props = renderControls();
        const markers = screen.getAllByRole('button', { name: /^Jump to / });
        expect(markers.length).toBe(timeline.events.filter((e) => e.marker).length);
        for (const label of [
            'Fleets sighted', 'Two-column signal', 'First shots',
            'Royal Sovereign breaks the line', 'Victory breaks the line', 'Nelson shot',
            'Bucentaure strikes', 'Nelson dies', 'Achille explodes', "Dumanoir's van withdraws",
        ]) {
            expect(screen.getByRole('button', { name: new RegExp(`Jump to ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })).toBeInTheDocument();
        }
        await user.click(markers[0]);
        expect(props.onSeek).toHaveBeenCalled();
    });
    it('lets the orientation mode be chosen from a menu', async () => {
        const user = userEvent.setup();
        const props = renderControls();
        await user.click(screen.getByRole('button', { name: 'North Up' }));
        await user.click(screen.getByRole('menuitemradio', { name: 'Course Up' }));
        expect(props.onOrientationMode).toHaveBeenCalledWith('course-up');
    });
    it('disables Find Me when there is no position', () => {
        renderControls({ gpsAvailable: false });
        expect(screen.getByRole('button', { name: 'Find me' })).toBeDisabled();
    });
    it('is inert and non-interactive once hidden', () => {
        renderControls({ visible: false });
        const bar = document.querySelector('.controls');
        expect(bar).toHaveAttribute('aria-hidden', 'true');
        expect(bar.className).toContain('controls--hidden');
    });
});
describe('auto-hiding controls', () => {
    it('hides after the configured delay and reveals again on interaction', () => {
        vi.useFakeTimers();
        const { result } = renderHook(() => useAutoHide(4000, false));
        expect(result.current.visible).toBe(true);
        act(() => {
            vi.advanceTimersByTime(4100);
        });
        expect(result.current.visible).toBe(false);
        act(() => result.current.reveal());
        expect(result.current.visible).toBe(true);
        vi.useRealTimers();
    });
    it('never hides while a hold is active, such as a timeline drag', () => {
        vi.useFakeTimers();
        const { result } = renderHook(() => useAutoHide(1000, false));
        act(() => result.current.hold('scrub', true));
        act(() => {
            vi.advanceTimersByTime(5000);
        });
        expect(result.current.visible).toBe(true);
        act(() => result.current.hold('scrub', false));
        act(() => {
            vi.advanceTimersByTime(1100);
        });
        expect(result.current.visible).toBe(false);
        vi.useRealTimers();
    });
    it('never hides while pinned', () => {
        vi.useFakeTimers();
        const { result } = renderHook(() => useAutoHide(500, true));
        act(() => {
            vi.advanceTimersByTime(5000);
        });
        expect(result.current.visible).toBe(true);
        vi.useRealTimers();
    });
    it('honours a custom delay', () => {
        vi.useFakeTimers();
        const { result } = renderHook(() => useAutoHide(20_000, false));
        act(() => {
            vi.advanceTimersByTime(8000);
        });
        expect(result.current.visible).toBe(true);
        act(() => {
            vi.advanceTimersByTime(13_000);
        });
        expect(result.current.visible).toBe(false);
        vi.useRealTimers();
    });
});
describe('welcome and permission flow', () => {
    function renderWelcome(overrides = {}) {
        const props = {
            onGo: vi.fn(),
            onExploreWithoutGps: vi.fn(),
            onRequestCompass: vi.fn(),
            compassNeedsPermission: true,
            compassChoice: 'not-asked',
            locationChoice: 'not-asked',
            onOpenHelp: vi.fn(),
            onOpenOffline: vi.fn(),
            appVersion: '1.0.0',
            dataVersion: '1.0.0',
            ...overrides,
        };
        render(_jsx(Welcome, { ...props }));
        return props;
    }
    it('presents a prominent GO button and an explore-without-GPS option', () => {
        renderWelcome();
        expect(screen.getByRole('button', { name: 'GO' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Explore without GPS/i })).toBeInTheDocument();
    });
    it('explains the live position and rotation in one paragraph', () => {
        renderWelcome();
        expect(screen.getByText(/show your own live position on the same map/i)).toBeInTheDocument();
    });
    it('requests location only from a deliberate press', async () => {
        const user = userEvent.setup();
        const props = renderWelcome();
        expect(props.onGo).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', { name: 'GO' }));
        expect(props.onGo).toHaveBeenCalledTimes(1);
    });
    it('requests the compass only from its own button', async () => {
        const user = userEvent.setup();
        const props = renderWelcome();
        await user.click(screen.getByRole('button', { name: /Enable compass/i }));
        expect(props.onRequestCompass).toHaveBeenCalled();
    });
    it('explains how to re-enable a previously refused location permission', () => {
        renderWelcome({ locationChoice: 'denied' });
        expect(screen.getByText(/Privacy & Security/)).toBeInTheDocument();
        expect(screen.getByText(/Location Services/)).toBeInTheDocument();
    });
    it('states plainly that position never leaves the device', async () => {
        const user = userEvent.setup();
        renderWelcome();
        await user.click(screen.getByRole('button', { name: 'Privacy' }));
        expect(screen.getByText(/never sent to any server/i)).toBeInTheDocument();
        expect(screen.getByText(/no analytics, no telemetry/i)).toBeInTheDocument();
    });
    it('shows the application and data versions', () => {
        renderWelcome();
        expect(screen.getByText(/App 1\.0\.0 · Historical data 1\.0\.0/)).toBeInTheDocument();
    });
});
