import { describe, expect, it, vi, afterEach } from 'vitest';
import { AudioEngine } from '@/audio/engine';
import { gunsBetween, proximityFor, MAX_GUNS_PER_STEP } from '@/audio/battleAudio';
import { GUNNERY_LIMIT_M, withinFiringArc } from '@/render/effects';
import { createFleetStateReconstructor } from '@/sim/state';
import { createProjection } from '@/geo/projection';
import { interpolateTrack } from '@/sim/timeline';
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

  /*
   * Where the ships are, in the same world metres the chart works in.
   *
   * The sound now goes through the renderer's own placement, so it needs the
   * same positions: a broadside the chart rules out — bearing through her own
   * bow, or a pairing this reconstruction has kilometres apart — must not be
   * heard either. Passing the real tracks is what makes that testable.
   */
  const centre = dataset.timeline.battle.geography.theatre.centre;
  const projection = createProjection(centre.lat, centre.lon);
  const locateAt = (atMs: number) => (shipId: string) => {
    const track = dataset.tracksById.get(shipId);
    const pos = track ? interpolateTrack(track, atMs) : null;
    if (!pos) return null;
    const world = projection.forward(pos.lon, pos.lat);
    return { x: world.x, y: world.y, headingDeg: pos.headingDeg };
  };

  it('sounds the guns fired in the interval the clock has just crossed', () => {
    const at = t('13:00');
    const fleet = reconstruct(at);
    const guns = gunsBetween(engagements, fleet, at - 20_000, at, near, locateAt(at));
    expect(guns.length).toBeGreaterThan(0);
    for (const gun of guns) {
      expect(gun.broadside.firedAtMs).toBeGreaterThan(at - 20_000);
      expect(gun.broadside.firedAtMs).toBeLessThanOrEqual(at);
    }
  });

  it('is silent before the first shot', () => {
    const at = t('09:00');
    expect(gunsBetween(engagements, reconstruct(at), at - 20_000, at, near, locateAt(at))).toEqual([]);
  });

  it('says nothing at all on a scrub, a loop or a reversal', () => {
    const at = t('13:00');
    const fleet = reconstruct(at);
    // A jump of a quarter of an hour is a scrub, not playback.
    expect(gunsBetween(engagements, fleet, at - 15 * 60_000, at, near, locateAt(at))).toEqual([]);
    // Backwards is not a sound anything makes.
    expect(gunsBetween(engagements, fleet, at, at - 20_000, near, locateAt(at))).toEqual([]);
  });

  it('caps how many guns one step can fire, keeping the nearest', () => {
    const at = t('13:30');
    const fleet = reconstruct(at);
    let call = 0;
    const varying = (): number => {
      call += 1;
      return (call % 10) / 10;
    };
    const guns = gunsBetween(engagements, fleet, at - 60_000, at, varying, locateAt(at));
    expect(guns.length).toBeLessThanOrEqual(MAX_GUNS_PER_STEP);
    const proximities = guns.map((g) => g.proximity);
    expect([...proximities].sort((a, b) => b - a)).toEqual(proximities);
  });

  it('sounds nothing for a ship that is off the chart', () => {
    /*
     * Only what you can see is heard. Zoomed in on one duel, the rest of a
     * five-hour fleet action is happening off-frame, and sounding it drowns the
     * two ships being watched.
     */
    const at = t('13:30');
    const fleet = reconstruct(at);
    const offScreen = () => 0;
    expect(gunsBetween(engagements, fleet, at - 20_000, at, offScreen, locateAt(at))).toEqual([]);
    // With one ship in view, only that ship is heard.
    let call = 0;
    const oneInView = (): number => {
      call += 1;
      return call === 1 ? 0.8 : 0;
    };
    const guns = gunsBetween(engagements, fleet, at - 20_000, at, oneInView, locateAt(at));
    expect(guns).toHaveLength(1);
    expect(guns[0]!.proximity).toBe(0.8);
  });

  it('sounds only what the chart would draw', () => {
    /*
     * Regression: the sound worked straight from the engagement list while the
     * chart applied a firing-arc and range test on top, so a pairing the chart
     * had ruled out was heard firing — and heard hitting something nothing was
     * ever drawn hitting. Both go through the same placement now.
     */
    const at = t('13:30');
    const fleet = reconstruct(at);
    const locate = locateAt(at);
    const sounded = gunsBetween(engagements, fleet, at - 60_000, at, near, locate);
    for (const gun of sounded) {
      const firer = locate(gun.broadside.shipId);
      const target = locate(gun.broadside.targetId);
      expect(firer).not.toBeNull();
      expect(target).not.toBeNull();
      const dx = target!.x - firer!.x;
      const dy = target!.y - firer!.y;
      const bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
      // She bore on her target, and it was inside the limit of aimed fire.
      expect(withinFiringArc(firer!.headingDeg, bearing)).not.toBeNull();
      expect(Math.hypot(dx, dy)).toBeLessThan(GUNNERY_LIMIT_M);
    }
  });

  it('says nothing at all when nothing can be placed on the chart', () => {
    const at = t('13:30');
    expect(gunsBetween(engagements, reconstruct(at), at - 20_000, at, near, () => null)).toEqual([]);
  });

  it('is loudest alongside the view centre and silent off the chart', () => {
    // Screen pixels now: loudest in the middle of the view, silent off it.
    expect(proximityFor(400, 200, 800, 400)).toBe(1);
    expect(proximityFor(700, 200, 800, 400)).toBeLessThan(1);
    expect(proximityFor(700, 200, 800, 400)).toBeGreaterThan(0);
    expect(proximityFor(-500, 200, 800, 400)).toBe(0);
    expect(proximityFor(400, 900, 800, 400)).toBe(0);
    // Zooming out does not make a distant gun louder than a near one.
    expect(proximityFor(420, 210, 800, 400)).toBeGreaterThan(proximityFor(760, 380, 800, 400));
  });
});
