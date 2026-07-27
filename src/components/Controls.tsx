import { useCallback, useEffect, useRef, useState } from 'react';
import { formatBattleTime, PLAYBACK_SPEEDS } from '@/sim/timeline';
import { ORIENTATION_MODE_LABELS, type OrientationMode } from '@/sensors/types';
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
  orientationMode: OrientationMode;
  headingSourceLabel: string;
  onPlayPause: () => void;
  onReset: () => void;
  onSeek: (ms: number) => void;
  onStep: (ms: number) => void;
  onSpeed: (speed: number) => void;
  onReverse: () => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  onZoom: (factor: number) => void;
  onFitBattle: () => void;
  onFindMe: () => void;
  onOrientationMode: (mode: OrientationMode) => void;
  onOpenEvents: () => void;
  gpsAvailable: boolean;
  pinned: boolean;
  onTogglePin: () => void;
  onInteraction: () => void;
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
    timeMs, startMs, endMs, playing, speed, markers, precisionLabel, visible,
    orientationMode, headingSourceLabel, onPlayPause, onReset, onSeek, onStep, onSpeed, onReverse,
    onScrubStart, onScrubEnd, onZoom, onFitBattle, onFindMe, onOrientationMode, onOpenEvents,
    gpsAvailable, pinned, onTogglePin, onInteraction,
  } = props;

  const [orientationMenu, setOrientationMenu] = useState(false);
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

  useEffect(() => {
    if (!orientationMenu) return undefined;
    const close = (): void => setOrientationMenu(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [orientationMenu]);

  return (
    <div
      className={`controls${visible ? '' : ' controls--hidden'}`}
      aria-hidden={visible ? undefined : true}
      // Hidden controls must not keep intercepting touches.
      {...(visible ? {} : { inert: '' as unknown as boolean })}
      onPointerDown={onInteraction}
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

        <div className="controls__speeds" role="group" aria-label="Playback speed">
          {PLAYBACK_SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              className={`btn btn--speed${magnitude === s ? ' btn--active' : ''}`}
              onClick={() => onSpeed(reverse ? -s : s)}
              aria-pressed={magnitude === s}
              aria-label={`${s} times speed`}
            >
              {s}×
            </button>
          ))}
        </div>

        <span className={`controls__direction${reverse ? ' controls__direction--reverse' : ''}`} aria-live="polite">
          {reverse ? `◀ REVERSE ${magnitude}×` : `${magnitude}× forward`}
        </span>

        <button type="button" className="btn" onClick={onOpenEvents} aria-label="List of major events">
          Events
        </button>
      </div>

      <div className="controls__row controls__row--map">
        <button type="button" className="btn btn--icon" onClick={() => onZoom(1.6)} aria-label="Zoom in">
          +
        </button>
        <button type="button" className="btn btn--icon" onClick={() => onZoom(1 / 1.6)} aria-label="Zoom out">
          −
        </button>
        <button type="button" className="btn" onClick={onFitBattle}>
          Fit battle
        </button>
        <button type="button" className="btn" onClick={onFindMe} disabled={!gpsAvailable}>
          Find me
        </button>

        <div className="controls__orientation">
          <button
            type="button"
            className="btn"
            aria-haspopup="menu"
            aria-expanded={orientationMenu}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setOrientationMenu((v) => !v)}
          >
            {ORIENTATION_MODE_LABELS[orientationMode]}
          </button>
          {orientationMenu ? (
            <ul className="menu" role="menu" onPointerDown={(e) => e.stopPropagation()}>
              {(Object.keys(ORIENTATION_MODE_LABELS) as OrientationMode[]).map((mode) => (
                <li key={mode} role="none">
                  <button
                    role="menuitemradio"
                    aria-checked={orientationMode === mode}
                    type="button"
                    className="menu__item"
                    onClick={() => {
                      onOrientationMode(mode);
                      setOrientationMenu(false);
                    }}
                  >
                    {ORIENTATION_MODE_LABELS[mode]}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <span className="controls__heading-source">{headingSourceLabel}</span>

        <button
          type="button"
          className={`btn btn--icon${pinned ? ' btn--active' : ''}`}
          onClick={onTogglePin}
          aria-pressed={pinned}
          aria-label={pinned ? 'Unpin controls so they auto-hide' : 'Pin controls open'}
        >
          {pinned ? '📌' : '📍'}
        </button>
      </div>
    </div>
  );
}
