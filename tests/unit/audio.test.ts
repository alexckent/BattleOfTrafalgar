import { describe, expect, it, vi, afterEach } from 'vitest';
import { AudioEngine } from '@/audio/engine';
import { gunsBetween, proximityFor, MAX_GUNS_PER_STEP } from '@/audio/battleAudio';
import { createFleetStateReconstructor } from '@/sim/state';
import { dataset, t, timeline } from '../fixtures';

const reconstruct = createFleetStateReconstructor(dataset.ships, timeline.events);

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

describe('gunfire reaches the ear', () => {
  /*
   * Regression: the engine could make a cannon sound and the scene knew which
   * broadsides had been fired, but nothing joined the two — `cannon()` was
   * never called from anywhere, so the whole action played out in silence.
   */
  const engagements = timeline.engagements;
  const near = () => 1;

  it('sounds the guns fired in the interval the clock has just crossed', () => {
    const at = t('13:00');
    const fleet = reconstruct(at);
    const guns = gunsBetween(engagements, fleet, at - 20_000, at, near);
    expect(guns.length).toBeGreaterThan(0);
    for (const gun of guns) {
      expect(gun.broadside.firedAtMs).toBeGreaterThan(at - 20_000);
      expect(gun.broadside.firedAtMs).toBeLessThanOrEqual(at);
    }
  });

  it('is silent before the first shot', () => {
    const at = t('09:00');
    expect(gunsBetween(engagements, reconstruct(at), at - 20_000, at, near)).toEqual([]);
  });

  it('says nothing at all on a scrub, a loop or a reversal', () => {
    const at = t('13:00');
    const fleet = reconstruct(at);
    // A jump of a quarter of an hour is a scrub, not playback.
    expect(gunsBetween(engagements, fleet, at - 15 * 60_000, at, near)).toEqual([]);
    // Backwards is not a sound anything makes.
    expect(gunsBetween(engagements, fleet, at, at - 20_000, near)).toEqual([]);
  });

  it('caps how many guns one step can fire, keeping the nearest', () => {
    const at = t('13:30');
    const fleet = reconstruct(at);
    let call = 0;
    const varying = (): number => {
      call += 1;
      return (call % 10) / 10;
    };
    const guns = gunsBetween(engagements, fleet, at - 60_000, at, varying);
    expect(guns.length).toBeLessThanOrEqual(MAX_GUNS_PER_STEP);
    const proximities = guns.map((g) => g.proximity);
    expect([...proximities].sort((a, b) => b - a)).toEqual(proximities);
  });

  it('is loudest alongside the view centre and faint off the chart', () => {
    expect(proximityFor(0, 2000)).toBe(1);
    expect(proximityFor(2000, 2000)).toBeCloseTo(0.5, 5);
    expect(proximityFor(50_000, 2000)).toBe(0.05);
    // Zooming out does not make a distant gun louder than a near one.
    expect(proximityFor(3000, 8000)).toBeGreaterThan(proximityFor(9000, 8000));
  });
});
