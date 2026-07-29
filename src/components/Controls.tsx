import { useCallback, useRef } from 'react';
import { formatBattleTime, PLAYBACK_SPEEDS } from '@/sim/timeline';
import { VIEW_MODE_LABELS, type ViewMode } from '@/app/store';
import type { BattleEvent } from '@/types/data';

interface Props {
  timeMs: number;
  startMs: number;
  endMs: number;
  playing: boolean;
  speed: number;
  markers: BattleEvent[];
  precisionLabel: string;
  visible: boolean;
  viewMode: ViewMode;
  onPlayPause: () => void;
  onReset: () => void;
  onSeek: (ms: number) => void;
  onStep: (ms: number) => void;
  onSpeed: (speed: number) => void;
  /** Hand the speed back to the clock, which picks it from the battle. */
  onDynamicSpeed: () => void;
  dynamicSpeed: boolean;
  onReverse: () => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  onZoom: (factor: number) => void;
  onViewMode: (mode: ViewMode) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onInteraction: () => void;
  /** True while a mouse is over the bar, which suspends the hide timer. */
  onHoverChange: (hovering: boolean) => void;
}

const STEP_SMALL_MS = 60_000;
const STEP_LARGE_MS = 600_000;

/**
 * The main control bar: playback, timeline scrubber, zoom and orientation.
 * Every control is a real button of at least 44 × 44 CSS pixels and carries an
 * accessible name; the whole bar is keyboard operable.
 */
export function Controls(props: Props): JSX.Element {
  const {
    timeMs, startMs, endMs, playing, speed, markers, precisionLabel, visible, viewMode,
    dynamicSpeed, onPlayPause, onReset, onSeek, onStep, onSpeed, onDynamicSpeed, onReverse,
    onScrubStart, onScrubEnd, onZoom, onViewMode, soundEnabled, onToggleSound, onInteraction, onHoverChange,
  } = props;

  const trackRef = useRef<HTMLDivElement | null>(null);
  const reverse = speed < 0;
  const magnitude = Math.abs(speed);
  const fraction = (timeMs - startMs) / Math.max(1, endMs - startMs);

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onSeek(startMs + f * (endMs - startMs));
    },
    [endMs, onSeek, startMs],
  );

  const dragging = useRef(false);
  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      dragging.current = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      onScrubStart();
      seekFromClientX(e.clientX);
    },
    [onScrubStart, seekFromClientX],
  );
  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragging.current) return;
      seekFromClientX(e.clientX);
    },
    [seekFromClientX],
  );
  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!dragging.current) return;
      dragging.current = false;
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      onScrubEnd();
    },
    [onScrubEnd],
  );

  /** Trackpad and mouse wheel move through time, not the map zoom. */
  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      e.stopPropagation();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      onStep(delta * 2000);
    },
    [onStep],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const bigStep = e.shiftKey;
      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          onStep(bigStep ? -STEP_LARGE_MS : -STEP_SMALL_MS);
          break;
        case 'ArrowRight':
          e.preventDefault();
          onStep(bigStep ? STEP_LARGE_MS : STEP_SMALL_MS);
          break;
        case 'Home':
          e.preventDefault();
          onSeek(startMs);
          break;
        case 'End':
          e.preventDefault();
          onSeek(endMs);
          break;
        default:
          break;
      }
    },
    [endMs, onSeek, onStep, startMs],
  );

  return (
    <div
      className={`controls${visible ? '' : ' controls--hidden'}`}
      {...(visible ? { 'data-chart-overlay': true } : {})}
      aria-hidden={visible ? undefined : true}
      // Hidden controls must not keep intercepting touches.
      {...(visible ? {} : { inert: '' as unknown as boolean })}
      onPointerDown={onInteraction}
      /*
       * With a mouse over the bar, the reader is plainly using it: the timer
       * that puts it away should not run. Touch never fires these, so this
       * changes nothing on a phone.
       */
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') onHoverChange(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') onHoverChange(false);
      }}
    >
      <div className="controls__row controls__row--timeline">
        <div
          className="scrubber"
          ref={trackRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          <div className="scrubber__track" />
          <div className="scrubber__fill" style={{ width: `${fraction * 100}%` }} />
          {markers.map((m) => {
            const f = (m.timeMs - startMs) / Math.max(1, endMs - startMs);
            return (
              <button
                key={m.id}
                type="button"
                className="scrubber__marker"
                style={{ left: `${f * 100}%` }}
                title={`${m.time} — ${m.markerLabel ?? m.title}`}
                aria-label={`Jump to ${m.markerLabel ?? m.title} at ${m.time}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onSeek(m.timeMs);
                }}
              />
            );
          })}
          <input
            className="scrubber__input"
            type="range"
            min={startMs}
            max={endMs}
            step={1000}
            value={Math.round(timeMs)}
            onChange={(e) => onSeek(Number(e.target.value))}
            onKeyDown={onKeyDown}
            onFocus={onScrubStart}
            onBlur={onScrubEnd}
            aria-label="Historical time"
            aria-valuetext={`${formatBattleTime(timeMs)} ship's time, ${precisionLabel}`}
          />
        </div>
        <div className="controls__clock">
          <span className="controls__time">{formatBattleTime(timeMs)}</span>
          <span className="controls__date">21 Oct 1805</span>
          <span className="controls__precision">{precisionLabel}</span>
        </div>
      </div>

      <div className="controls__row controls__row--buttons">
        <button type="button" className="btn btn--icon" onClick={onReset} aria-label="Reset to the start of the battle">
          ⏮
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => onStep(-STEP_LARGE_MS)}
          aria-label="Back ten historical minutes"
        >
          ⏪
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => onStep(-STEP_SMALL_MS)}
          aria-label="Back one historical minute"
        >
          ◄
        </button>
        <button
          type="button"
          className="btn btn--icon btn--primary"
          onClick={onPlayPause}
          aria-label={playing ? 'Pause playback' : 'Play'}
          aria-pressed={playing}
        >
          {playing ? '❚❚' : '►'}
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => onStep(STEP_SMALL_MS)}
          aria-label="Forward one historical minute"
        >
          ►|
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => onStep(STEP_LARGE_MS)}
          aria-label="Forward ten historical minutes"
        >
          ⏩
        </button>
        <button
          type="button"
          className={`btn btn--icon${reverse ? ' btn--active' : ''}`}
          onClick={onReverse}
          aria-label="Reverse playback direction"
          aria-pressed={reverse}
        >
          ⇄
        </button>

        <label className="controls__select">
          <span className="visually-hidden">Playback speed</span>
          <select
            className="select"
            value={dynamicSpeed ? 'dynamic' : String(magnitude)}
            onChange={(e) => {
              if (e.target.value === 'dynamic') onDynamicSpeed();
              else onSpeed(reverse ? -Number(e.target.value) : Number(e.target.value));
            }}
            aria-label="Playback speed"
          >
            {/* Fast through the approach, slower once the guns open. */}
            <option value="dynamic">Dynamic ({magnitude}×)</option>
            {PLAYBACK_SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}× speed
              </option>
            ))}
          </select>
        </label>

        {/* The speed itself is in the dropdown; only the direction needs saying. */}
        {reverse ? (
          <span className="controls__direction controls__direction--reverse" aria-live="polite">
            ◀ REVERSE
          </span>
        ) : null}
      </div>

      <div className="controls__row controls__row--map">
        <button type="button" className="btn btn--icon" onClick={() => onZoom(1.6)} aria-label="Zoom in">
          +
        </button>
        <button type="button" className="btn btn--icon" onClick={() => onZoom(1 / 1.6)} aria-label="Zoom out">
          −
        </button>

        <button
          type="button"
          className={`btn btn--icon${soundEnabled ? '' : ' btn--active'}`}
          onClick={onToggleSound}
          aria-pressed={!soundEnabled}
          aria-label={soundEnabled ? 'Mute the sound' : 'Unmute the sound'}
        >
          {soundEnabled ? '🔊' : '🔇'}
        </button>

        <label className="controls__select">
          <span className="visually-hidden">Chart view mode</span>
          <select
            className="select"
            value={viewMode}
            onChange={(e) => onViewMode(e.target.value as ViewMode)}
            aria-label="Chart view mode"
          >
            {(Object.keys(VIEW_MODE_LABELS) as ViewMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {VIEW_MODE_LABELS[mode]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
