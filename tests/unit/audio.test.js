import { describe, expect, it, vi, afterEach } from 'vitest';
import { AudioEngine } from '@/audio/engine';
/**
 * The audio engine is entirely synthesised, so what matters in a headless
 * environment is that it degrades cleanly when there is no AudioContext, never
 * starts on its own, and cannot be made to roar continuously.
 */
afterEach(() => {
    vi.unstubAllGlobals();
});
describe('audio engine', () => {
    it('is silent until it is started', () => {
        const engine = new AudioEngine();
        expect(engine.isRunning).toBe(false);
        // Calling these before start must be a no-op, not a crash.
        engine.cannon(1);
        engine.impact(1);
        engine.setOptions({ enabled: true, muted: false, intensity: 1 });
        expect(engine.isRunning).toBe(false);
    });
    it('degrades cleanly when the browser has no AudioContext', async () => {
        vi.stubGlobal('AudioContext', undefined);
        const engine = new AudioEngine();
        await expect(engine.start()).resolves.toBeUndefined();
        expect(engine.isRunning).toBe(false);
        engine.cannon(1);
        engine.destroy();
    });
    it('does not throw when hidden or destroyed before starting', () => {
        const engine = new AudioEngine();
        engine.setVisible(false);
        engine.setVisible(true);
        engine.destroy();
        expect(engine.isRunning).toBe(false);
    });
});
