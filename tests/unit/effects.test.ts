import { describe, expect, it } from 'vitest';
import {
  broadsidesInWindow,
  fireFor,
  fireIntensity,
  FIRE_TAKE_HOLD_MS,
  flashFor,
  smokeFor,
  splashesFor,
  withinFiringArc,
  SMOKE_LIFETIME_MS,
} from '@/render/effects';
import { createFleetStateReconstructor } from '@/sim/state';
import { hash3, rand01, VISUAL_SEED } from '@/sim/rng';
import { dataset, t, timeline } from '../fixtures';

const reconstruct = createFleetStateReconstructor(dataset.ships, timeline.events);

describe('deterministic visual randomness', () => {
  it('is a pure function of its inputs', () => {
    expect(hash3(1, 2, 3)).toBe(hash3(1, 2, 3));
    expect(rand01(4, 5, 6)).toBe(rand01(4, 5, 6));
    expect(rand01(4, 5, 6)).not.toBe(rand01(4, 5, 7));
  });

  it('stays inside the unit interval', () => {
    for (let i = 0; i < 500; i += 1) {
      const v = rand01(i, i * 7, i * 13);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('uses the documented seed recorded alongside the data', () => {
    expect(VISUAL_SEED).toBe(dataset.tracksFile.metadata.reconstructionSeed);
  });
});

describe('firing arcs', () => {
  it('permits broadsides and refuses to fire through bow or stern', () => {
    expect(withinFiringArc(0, 90)).toBe('starboard');
    expect(withinFiringArc(0, 270)).toBe('port');
    expect(withinFiringArc(0, 0)).toBeNull();
    expect(withinFiringArc(0, 180)).toBeNull();
    expect(withinFiringArc(0, 10)).toBeNull();
    expect(withinFiringArc(0, 350)).toBeNull();
  });

  it('rotates with the ship', () => {
    expect(withinFiringArc(90, 180)).toBe('starboard');
    expect(withinFiringArc(90, 0)).toBe('port');
  });
});

describe('broadsides', () => {
  const window = (from: string, to: string) =>
    broadsidesInWindow(timeline.engagements, reconstruct(t(to)), t(from), t(to));

  it('produces the same broadsides for the same window every time', () => {
    const a = window('13:00', '13:10');
    const b = window('13:00', '13:10');
    expect(a).toEqual(b);
  });

  it('is unaffected by the direction the timeline was travelling', () => {
    reconstruct(t('18:00'));
    reconstruct(t('05:30'));
    const afterSweeping = window('13:00', '13:10');
    const fresh = broadsidesInWindow(timeline.engagements, reconstruct(t('13:10')), t('13:00'), t('13:10'));
    expect(afterSweeping).toEqual(fresh);
  });

  it('fires at a plausible rate rather than like a machine gun', () => {
    const shots = window('13:00', '14:00');
    const byShip = new Map<string, number>();
    for (const s of shots) byShip.set(s.shipId, (byShip.get(s.shipId) ?? 0) + 1);
    for (const [, n] of byShip) {
      // One hour of action: at most a broadside roughly every half minute even
      // for a ship holding several engagements at once.
      expect(n).toBeLessThanOrEqual(120);
    }
  });

  it('produces nothing before the engagement opens', () => {
    expect(window('06:00', '07:00')).toEqual([]);
  });

  it('stops firing once a ship has struck', () => {
    const late = broadsidesInWindow(timeline.engagements, reconstruct(t('16:00')), t('15:00'), t('16:00'));
    expect(late.some((b) => b.shipId === 'fr-bucentaure')).toBe(false);
  });
});

describe('smoke, splashes and flashes', () => {
  const broadside = { engagementIndex: 3, shotIndex: 7, firedAtMs: t('13:00'), shipId: 'a', targetId: 'b', intensity: 1 };

  it('reconstructs identical smoke for the same timestamp', () => {
    const a = smokeFor(broadside, t('13:01'), 292, 2, 1);
    const b = smokeFor(broadside, t('13:01'), 292, 2, 1);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
  });

  it('expands and fades rather than vanishing instantly', () => {
    const young = smokeFor(broadside, t('13:00') + 5_000, 292, 2, 1)[0]!;
    const old = smokeFor(broadside, t('13:00') + 120_000, 292, 2, 1)[0]!;
    expect(old.radiusM).toBeGreaterThan(young.radiusM);
    expect(old.alpha).toBeLessThan(young.alpha);
  });

  it('drifts downwind: a WNW wind pushes smoke east-south-east', () => {
    const still = smokeFor(broadside, t('13:00') + 1000, 292, 0, 1)[0]!;
    const drifted = smokeFor(broadside, t('13:00') + 60_000, 292, 4, 1)[0]!;
    expect(drifted.offsetX).toBeGreaterThan(still.offsetX);
    expect(drifted.offsetY).toBeLessThan(still.offsetY);
  });

  it('disappears once its lifetime has expired', () => {
    expect(smokeFor(broadside, t('13:00') + SMOKE_LIFETIME_MS + 1000, 292, 2, 1)).toEqual([]);
    expect(smokeFor(broadside, t('13:00') - 1000, 292, 2, 1)).toEqual([]);
  });

  it('scales density with the effects setting', () => {
    const low = smokeFor(broadside, t('13:00') + 1000, 292, 2, 0.35);
    const high = smokeFor(broadside, t('13:00') + 1000, 292, 2, 1.7);
    expect(high.length).toBeGreaterThan(low.length);
  });

  it('renders a brief flash and short-lived splashes', () => {
    expect(flashFor(broadside, t('13:00'))).toBeGreaterThan(0);
    expect(flashFor(broadside, t('13:00') + 5000)).toBe(0);
    expect(splashesFor(broadside, t('13:00') + 1000, 1).length).toBeGreaterThan(0);
    expect(splashesFor(broadside, t('13:00') + 60_000, 1)).toEqual([]);
  });
});

describe('a ship on fire', () => {
  const opts = {
    lengthM: 56,
    beamM: 15,
    density: 1,
    windDirFromDeg: 292,
    windSpeedMs: 2.6,
  };

  it('is a pure function of the timestamp, so scrubbing back reproduces it', () => {
    const at = t('16:20');
    const a = fireFor('fr-achille', at, opts);
    const b = fireFor('fr-achille', at, opts);
    expect(b).toEqual(a);
    // And a different moment genuinely looks different: it is animated.
    const later = fireFor('fr-achille', at + 400, opts);
    expect(later.flames.map((f) => f.alpha)).not.toEqual(a.flames.map((f) => f.alpha));
  });

  it('gives two different ships two different fires', () => {
    const at = t('16:20');
    expect(fireFor('fr-achille', at, opts).flames).not.toEqual(fireFor('gb-victory', at, opts).flames);
  });

  it('takes hold rather than igniting at full blaze', () => {
    const at = t('16:00');
    const state = { status: 'on-fire', lastChangeMs: at };
    expect(fireIntensity(state, at)).toBe(0);
    expect(fireIntensity(state, at + FIRE_TAKE_HOLD_MS / 2)).toBeCloseTo(0.5, 5);
    expect(fireIntensity(state, at + FIRE_TAKE_HOLD_MS * 3)).toBe(1);
    expect(fireIntensity({ status: 'engaged', lastChangeMs: at }, at + 10_000)).toBe(0);
  });

  it('lays its smoke downwind, never upwind', () => {
    const fire = fireFor('fr-achille', t('16:30'), opts);
    // Wind from 292° (WNW) blows towards 112° (ESE): east positive, south negative.
    const drifted = fire.smoke.filter((p) => p.age > 0.5);
    expect(drifted.length).toBeGreaterThan(0);
    for (const puff of drifted) {
      expect(puff.offsetX).toBeGreaterThan(0);
      expect(puff.offsetY).toBeLessThan(0);
    }
  });

  it('holds still, but keeps burning, under reduced motion', () => {
    const a = fireFor('fr-achille', t('16:20'), { ...opts, reducedMotion: true });
    const b = fireFor('fr-achille', t('16:47'), { ...opts, reducedMotion: true });
    expect(a.flames.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
  });

  it('lays the flame bed along the hull, so it has to be rotated with her', () => {
    /*
     * The offsets are hull-local by contract: `offsetY` along the keel,
     * `offsetX` across the beam. A renderer that adds them straight into world
     * coordinates draws the fire athwart a ship that is not heading north,
     * which is exactly what happened to Achille on a heading of 080°.
     */
    const fire = fireFor('fr-achille', t('16:30'), { ...opts, density: 3 });
    const spread = (values: number[]): number => Math.max(...values) - Math.min(...values);
    const along = spread(fire.flames.map((f) => f.offsetY));
    const across = spread(fire.flames.map((f) => f.offsetX));
    expect(along).toBeGreaterThan(across);
    // And it stays inside the ship rather than floating alongside her.
    for (const flame of fire.flames) {
      expect(Math.abs(flame.offsetY)).toBeLessThan(opts.lengthM * 0.6);
      expect(Math.abs(flame.offsetX)).toBeLessThan(opts.beamM * 0.8);
    }
  });

  it('shows nothing at all when the fire has not started', () => {
    const out = fireFor('fr-achille', t('16:20'), { ...opts, intensity: 0 });
    expect(out.flames).toEqual([]);
    expect(out.smoke).toEqual([]);
    expect(out.glow).toBe(0);
  });
});
