import { advanceClock } from './timeline';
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
    state;
    listeners = new Set();
    frame = null;
    lastFrameMs = 0;
    bounds;
    /** Set while the user is dragging the scrubber, to suppress auto-advance. */
    scrubbing = false;
    constructor(bounds) {
        this.bounds = bounds;
        this.state = { timeMs: bounds.startMs, playing: false, speed: 60 };
    }
    get() {
        return this.state;
    }
    subscribe(listener) {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }
    emit() {
        for (const l of this.listeners)
            l(this.state);
    }
    set(next) {
        if (next.timeMs === this.state.timeMs &&
            next.playing === this.state.playing &&
            next.speed === this.state.speed) {
            return;
        }
        this.state = next;
        this.emit();
    }
    play() {
        if (this.state.timeMs >= this.bounds.endMs && this.state.speed > 0) {
            this.set({ ...this.state, timeMs: this.bounds.startMs, playing: true });
        }
        else if (this.state.timeMs <= this.bounds.startMs && this.state.speed < 0) {
            this.set({ ...this.state, timeMs: this.bounds.endMs, playing: true });
        }
        else {
            this.set({ ...this.state, playing: true });
        }
        this.start();
    }
    pause() {
        this.set({ ...this.state, playing: false });
    }
    toggle() {
        if (this.state.playing)
            this.pause();
        else
            this.play();
    }
    reset() {
        this.set({ timeMs: this.bounds.startMs, playing: false, speed: Math.abs(this.state.speed) });
    }
    setSpeed(speed) {
        this.set({ ...this.state, speed });
    }
    /** Flip playback direction, keeping the magnitude of the speed. */
    reverse() {
        this.set({ ...this.state, speed: -this.state.speed });
    }
    seek(timeMs) {
        const clamped = Math.max(this.bounds.startMs, Math.min(this.bounds.endMs, timeMs));
        this.set({ ...this.state, timeMs: clamped });
    }
    step(deltaMs) {
        this.seek(this.state.timeMs + deltaMs);
    }
    getBounds() {
        return this.bounds;
    }
    /** Serialisable snapshot; `restore` reproduces the exact same state. */
    serialise() {
        return { ...this.state };
    }
    restore(state) {
        this.set({
            timeMs: Math.max(this.bounds.startMs, Math.min(this.bounds.endMs, state.timeMs)),
            playing: state.playing,
            speed: state.speed,
        });
    }
    start() {
        if (this.frame !== null)
            return;
        this.lastFrameMs = performance.now();
        const tick = (now) => {
            const delta = now - this.lastFrameMs;
            this.lastFrameMs = now;
            if (this.state.playing && !this.scrubbing) {
                this.set(advanceClock(this.state, delta, this.bounds));
            }
            this.frame = requestAnimationFrame(tick);
        };
        this.frame = requestAnimationFrame(tick);
    }
    stop() {
        if (this.frame !== null) {
            cancelAnimationFrame(this.frame);
            this.frame = null;
        }
    }
}
