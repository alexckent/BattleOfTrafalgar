import { describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHook } from '@testing-library/react';
import { Controls } from '@/components/Controls';
import { Welcome } from '@/components/Welcome';
import { useAutoHide } from '@/app/hooks';
import { timeline } from '../fixtures';

const bounds = { startMs: timeline.metadata.startMs, endMs: timeline.metadata.endMs };

function renderControls(overrides: Partial<Parameters<typeof Controls>[0]> = {}) {
  const props = {
    timeMs: bounds.startMs + 3_600_000,
    startMs: bounds.startMs,
    endMs: bounds.endMs,
    playing: false,
    speed: 60,
    markers: timeline.events.filter((e) => e.marker),
    precisionLabel: 'approximate time',
    visible: true,
    orientationMode: 'north-up' as const,
    headingSourceLabel: 'North Up',
    onPlayPause: vi.fn(),
    onReset: vi.fn(),
    onSeek: vi.fn(),
    onStep: vi.fn(),
    onSpeed: vi.fn(),
    onDynamicSpeed: vi.fn(),
    dynamicSpeed: false,
    soundEnabled: true,
    onToggleSound: vi.fn(),
    onReverse: vi.fn(),
    onScrubStart: vi.fn(),
    onScrubEnd: vi.fn(),
    onZoom: vi.fn(),
    viewMode: 'fit' as const,
    onViewMode: vi.fn(),
    onInteraction: vi.fn(),
    onHoverChange: vi.fn(),
    ...overrides,
  };
  render(<Controls {...props} />);
  return props;
}

describe('playback controls', () => {
  it('offers every required playback speed plus a faster overview speed', () => {
    renderControls();
    const speeds = screen.getByRole('combobox', { name: 'Playback speed' });
    const offered = [...speeds.querySelectorAll('option')].map((o) => Number(o.value));
    for (const s of [1, 5, 10, 30, 60, 120]) expect(offered).toContain(s);
    expect(offered).toContain(300);
  });

  it('changes speed from the dropdown, keeping the direction of travel', async () => {
    const user = userEvent.setup();
    const props = renderControls({ speed: -30 });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Playback speed' }), '120');
    expect(props.onSpeed).toHaveBeenCalledWith(-120);
  });

  it('offers Dynamic, and shows the speed it is currently running at', async () => {
    const user = userEvent.setup();
    const props = renderControls({ dynamicSpeed: true, speed: 300 });
    const select = screen.getByRole('combobox', { name: 'Playback speed' });
    expect(select).toHaveValue('dynamic');
    expect(screen.getByRole('option', { name: 'Dynamic (300×)' })).toBeInTheDocument();
    await user.selectOptions(select, '30');
    expect(props.onSpeed).toHaveBeenCalledWith(30);
    expect(props.onDynamicSpeed).not.toHaveBeenCalled();
  });

  it('hands the speed back to the battle when Dynamic is chosen', async () => {
    const user = userEvent.setup();
    const props = renderControls({ dynamicSpeed: false, speed: 30 });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Playback speed' }), 'dynamic');
    expect(props.onDynamicSpeed).toHaveBeenCalled();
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
    expect(screen.getByText(/REVERSE/)).toBeInTheDocument();
    // The magnitude belongs to the dropdown, and is not repeated beside it.
    expect(screen.getByRole('combobox', { name: 'Playback speed' })).toHaveValue('30');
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
    await user.click(markers[0]!);
    expect(props.onSeek).toHaveBeenCalled();
  });

  it('offers the three view modes and reports the choice', async () => {
    const user = userEvent.setup();
    const props = renderControls();
    const select = screen.getByRole('combobox', { name: 'Chart view mode' });
    expect([...select.querySelectorAll('option')].map((o) => o.value)).toEqual(['fit', 'fixed', 'action']);
    await user.selectOptions(select, 'action');
    expect(props.onViewMode).toHaveBeenCalledWith('action');
  });

  it('mutes and unmutes from the bar, without going into Settings', async () => {
    const user = userEvent.setup();
    const props = renderControls({ soundEnabled: true });
    await user.click(screen.getByRole('button', { name: 'Mute the sound' }));
    expect(props.onToggleSound).toHaveBeenCalled();
    renderControls({ soundEnabled: false });
    expect(screen.getByRole('button', { name: 'Unmute the sound' })).toBeInTheDocument();
  });

  it('carries no menu button of its own: the bar is for the transport only', () => {
    renderControls();
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
  });

  it('does not repeat the speed beside the dropdown that sets it', () => {
    renderControls({ speed: 60 });
    expect(screen.queryByText(/60× forward/)).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Playback speed' })).toHaveValue('60');
  });

  it('is inert and non-interactive once hidden', () => {
    renderControls({ visible: false });
    const bar = document.querySelector('.controls')!;
    expect(bar).toHaveAttribute('aria-hidden', 'true');
    expect(bar.className).toContain('controls--hidden');
  });
});

describe('auto-hiding controls', () => {
  it('starts out of the way and is shown only when it is asked for', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useAutoHide(4000, false));
    // The chart gets the whole screen until the user asks for the timeline.
    expect(result.current.visible).toBe(false);
    act(() => result.current.reveal());
    expect(result.current.visible).toBe(true);
    vi.useRealTimers();
  });

  it('goes away again as soon as the chart is touched', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useAutoHide(4000, false));
    act(() => result.current.reveal());
    act(() => result.current.hide());
    expect(result.current.visible).toBe(false);
    vi.useRealTimers();
  });

  it('stays put when the chart is touched while pinned', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useAutoHide(4000, true));
    act(() => result.current.reveal());
    act(() => result.current.hide());
    expect(result.current.visible).toBe(true);
    vi.useRealTimers();
  });

  it('hides again after the configured delay once revealed', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useAutoHide(4000, false));
    act(() => result.current.reveal());
    act(() => {
      vi.advanceTimersByTime(4100);
    });
    expect(result.current.visible).toBe(false);
    vi.useRealTimers();
  });

  it('never hides while a hold is active, such as a timeline drag', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useAutoHide(1000, false));
    act(() => result.current.reveal());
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
    act(() => result.current.reveal());
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.visible).toBe(true);
    vi.useRealTimers();
  });

  it('honours a custom delay', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useAutoHide(20_000, false));
    act(() => result.current.reveal());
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
  function renderWelcome(overrides: Partial<Parameters<typeof Welcome>[0]> = {}) {
    const props = {
      onGo: vi.fn(),
      locationChoice: 'not-asked' as const,
      onOpenHelp: vi.fn(),
      onOpenOffline: vi.fn(),
      appVersion: '1.0.0',
      dataVersion: '1.0.0',
      ...overrides,
    };
    render(<Welcome {...props} />);
    return props;
  }

  it('offers one way in, and says what the permission prompt means', () => {
    renderWelcome();
    expect(screen.getByRole('button', { name: 'GO' })).toBeInTheDocument();
    // No second button for going without a position: the browser's answer
    // decides that, and either answer works.
    expect(screen.queryByRole('button', { name: /Explore without GPS/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Enable compass/i })).toBeNull();
    expect(screen.getByText(/Either answer is fine/i)).toBeInTheDocument();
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

  it('shows the application and data versions, and who wrote it', () => {
    renderWelcome();
    expect(screen.getByText(/App 1\.0\.0 · Historical data 1\.0\.0/)).toBeInTheDocument();
    expect(screen.getByText(/Written by Alex Kent/)).toBeInTheDocument();
  });
});
