import { advanceClock, type ClockState } from './timeline';

/**
 * The playback clock.
 *
 * Historical time is advanced from `requestAnimationFrame`, but the amount it
 * advances depends only on measured elapsed real time multiplied by the
 * playback speed — never on the number of frames. A slow frame therefore
 * produces one larger step, not a different sequence of states, and the final
 * state after playing from start to end is identical at any frame rate.
 */
export class PlaybackClock {
  private state: ClockState;
  private listeners = new Set<(s: ClockState) => void>();
  private frame: number | null = null;
  private lastFrameMs = 0;
  private readonly bounds: { startMs: number; endMs: number };
  /** Set while the user is dragging the scrubber, to suppress auto-advance. */
  scrubbing = false;
  /** When true, playback runs round from nightfall to first light again. */
  loop = false;

  constructor(bounds: { startMs: number; endMs: number }) {
    this.bounds = bounds;
    this.state = { timeMs: bounds.startMs, playing: false, speed: 60 };
  }

  get(): ClockState {
    return this.state;
  }

  subscribe(listener: (s: ClockState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const l of this.listeners) l(this.state);
  }

  private set(next: ClockState): void {
    if (
      next.timeMs === this.state.timeMs &&
      next.playing === this.state.playing &&
      next.speed === this.state.speed
    ) {
      return;
    }
    this.state = next;
    this.emit();
  }

  play(): void {
    if (this.state.timeMs >= this.bounds.endMs && this.state.speed > 0) {
      this.set({ ...this.state, timeMs: this.bounds.startMs, playing: true });
    } else if (this.state.timeMs <= this.bounds.startMs && this.state.speed < 0) {
      this.set({ ...this.state, timeMs: this.bounds.endMs, playing: true });
    } else {
      this.set({ ...this.state, playing: true });
    }
    this.start();
  }

  pause(): void {
    this.set({ ...this.state, playing: false });
  }

  toggle(): void {
    if (this.state.playing) this.pause();
    else this.play();
  }

  reset(): void {
    this.set({ timeMs: this.bounds.startMs, playing: false, speed: Math.abs(this.state.speed) });
  }

  setSpeed(speed: number): void {
    this.set({ ...this.state, speed });
  }

  /** Flip playback direction, keeping the magnitude of the speed. */
  reverse(): void {
    this.set({ ...this.state, speed: -this.state.speed });
  }

  seek(timeMs: number): void {
    const clamped = Math.max(this.bounds.startMs, Math.min(this.bounds.endMs, timeMs));
    this.set({ ...this.state, timeMs: clamped });
  }

  step(deltaMs: number): void {
    this.seek(this.state.timeMs + deltaMs);
  }

  getBounds(): { startMs: number; endMs: number } {
    return this.bounds;
  }

  /** Serialisable snapshot; `restore` reproduces the exact same state. */
  serialise(): ClockState {
    return { ...this.state };
  }

  restore(state: ClockState): void {
    this.set({
      timeMs: Math.max(this.bounds.startMs, Math.min(this.bounds.endMs, state.timeMs)),
      playing: state.playing,
      speed: state.speed,
    });
  }

  start(): void {
    if (this.frame !== null) return;
    this.lastFrameMs = performance.now();
    const tick = (now: number): void => {
      const delta = now - this.lastFrameMs;
      this.lastFrameMs = now;
      if (this.state.playing && !this.scrubbing) {
        this.set(advanceClock(this.state, delta, this.bounds, this.loop));
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
  }
}
