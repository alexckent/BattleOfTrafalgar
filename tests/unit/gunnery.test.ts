import { describe, expect, it } from 'vitest';
import {
  BROADSIDE_ROLL_MS,
  broadsideGlow,
  GUNPORT_FLASH_MS,
  gunportCount,
  gunportFlashesFor,
  IMPACT_LIFETIME_MS,
  impactsFor,
  SHOT_FLIGHT_MS,
  shipRoll,
  SWELL_PERIOD_MS,
  swellPhaseM,
  type Broadside,
} from '@/render/effects';
import { hullDimensions, sailBelly, sailPlan, sailSet } from '@/render/shipArt';
import { dataset } from '../fixtures';

/**
 * The rolling broadside, the splinters, and the sea under it all.
 *
 * A broadside was not one bang and a ship's side was not a rectangle of light:
 * the guns went off in succession along the deck. What a ball did when it
 * arrived was not drawn at all, so a ship could be fought for five hours and
 * still look untouched.
 */

const ship = (id: string) => dataset.shipsById.get(id)!;

const broadside: Broadside = {
  engagementIndex: 3,
  shotIndex: 7,
  firedAtMs: 1_000_000,
  shipId: 'gb-victory',
  targetId: 'fr-redoutable',
  intensity: 1,
};

const hull = { lengthM: 57, beamM: 15.4, decks: 3, density: 1 };

describe('the rolling broadside', () => {
  it('counts more ports on a longer ship and more decks', () => {
    expect(gunportCount(57, 3)).toBeGreaterThan(gunportCount(50, 3));
    expect(gunportCount(52, 3)).toBeGreaterThan(gunportCount(52, 2));
  });

  it('lights the ports in succession rather than all at once', () => {
    const at = (offsetMs: number) =>
      gunportFlashesFor(broadside, broadside.firedAtMs + offsetMs, { ...hull, side: 1 });
    const early = at(200);
    const middle = at(BROADSIDE_ROLL_MS / 2);
    const late = at(BROADSIDE_ROLL_MS);
    expect(early.length).toBeGreaterThan(0);
    expect(middle.length).toBeGreaterThan(0);
    expect(late.length).toBeGreaterThan(0);

    // The ripple runs one way along the deck: the ports alight early are not
    // the ports alight late.
    const along = (fs: ReturnType<typeof at>) => fs.reduce((a, f) => a + f.offsetY, 0) / fs.length;
    expect(Math.abs(along(early) - along(late))).toBeGreaterThan(hull.lengthM * 0.15);
  });

  it('never lights the whole deck in one instant', () => {
    const all = gunportCount(hull.lengthM, hull.decks);
    for (let ms = 0; ms <= BROADSIDE_ROLL_MS; ms += 100) {
      const lit = gunportFlashesFor(broadside, broadside.firedAtMs + ms, { ...hull, side: 1 });
      expect(lit.length).toBeLessThan(all);
    }
  });

  it('puts the flashes on the side she is firing from', () => {
    const starboard = gunportFlashesFor(broadside, broadside.firedAtMs + 500, { ...hull, side: 1 });
    const port = gunportFlashesFor(broadside, broadside.firedAtMs + 500, { ...hull, side: -1 });
    expect(starboard.every((f) => f.offsetX > 0)).toBe(true);
    expect(port.every((f) => f.offsetX < 0)).toBe(true);
  });

  it('is over when the ripple has run the length of her', () => {
    const after = gunportFlashesFor(
      broadside,
      broadside.firedAtMs + BROADSIDE_ROLL_MS + GUNPORT_FLASH_MS + 1,
      { ...hull, side: 1 },
    );
    expect(after).toHaveLength(0);
    expect(gunportFlashesFor(broadside, broadside.firedAtMs - 1, { ...hull, side: 1 })).toHaveLength(0);
  });

  it('reproduces exactly the same ripple when the clock comes back to it', () => {
    const a = gunportFlashesFor(broadside, broadside.firedAtMs + 900, { ...hull, side: 1 });
    const b = gunportFlashesFor(broadside, broadside.firedAtMs + 900, { ...hull, side: 1 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('washes her side with light while she is firing and not before or after', () => {
    expect(broadsideGlow(broadside, broadside.firedAtMs - 10)).toBe(0);
    expect(broadsideGlow(broadside, broadside.firedAtMs + BROADSIDE_ROLL_MS / 2)).toBeGreaterThan(0);
    expect(broadsideGlow(broadside, broadside.firedAtMs + BROADSIDE_ROLL_MS * 2)).toBe(0);
  });
});

describe('what the shot did when it arrived', () => {
  const target = { lengthM: 52, beamM: 14, density: 1 };
  const at = (offsetMs: number, side: 1 | -1 = 1) =>
    impactsFor(broadside, broadside.firedAtMs + offsetMs, { ...target, side });

  it('waits for the ball to get there', () => {
    expect(at(0)).toHaveLength(0);
    expect(at(SHOT_FLIGHT_MS + 100).length).toBeGreaterThan(0);
  });

  it('strikes the side that was bearing', () => {
    expect(at(SHOT_FLIGHT_MS + 100, 1).every((h) => h.offsetX > 0)).toBe(true);
    expect(at(SHOT_FLIGHT_MS + 100, -1).every((h) => h.offsetX < 0)).toBe(true);
  });

  it('throws splinters that travel out from the strike and then fade', () => {
    const early = at(SHOT_FLIGHT_MS + 100);
    const later = at(SHOT_FLIGHT_MS + 900);
    const reach = (hits: typeof early) =>
      Math.max(...hits.flatMap((h) => h.splinters.map((s) => Math.hypot(s.dx, s.dy))));
    expect(reach(later)).toBeGreaterThan(reach(early));
    expect(later[0]!.alpha).toBeLessThan(early[0]!.alpha);
  });

  it('is over within a second or two, and draws no shot in flight', () => {
    expect(at(SHOT_FLIGHT_MS + IMPACT_LIFETIME_MS + 1)).toHaveLength(0);
    // Splinters start at the hull, so nothing is ever drawn between the ships.
    for (const hit of at(SHOT_FLIGHT_MS + 50)) {
      expect(Math.abs(hit.offsetY)).toBeLessThan(target.lengthM);
    }
  });

  it('never decides anything: intensity only changes how much is drawn', () => {
    const weak = impactsFor({ ...broadside, intensity: 0.1 }, broadside.firedAtMs + SHOT_FLIGHT_MS + 100, {
      ...target,
      side: 1,
    });
    expect(weak.length).toBeGreaterThan(0);
  });
});

describe('sails', () => {
  it('gives a three-masted ship yards on every mast', () => {
    const plan = sailPlan(ship('gb-victory'));
    expect(plan).toHaveLength(3);
    for (const mast of plan) expect(mast.length).toBeGreaterThan(0);
  });

  it('spreads yards wider than the hull is broad', () => {
    const victory = ship('gb-victory');
    const dims = hullDimensions(victory);
    for (const mast of sailPlan(victory)) {
      for (const yard of mast) expect(yard.halfSpanM * 2).toBeGreaterThan(dims.beamM);
    }
  });

  it('makes the mainmast the tallest spread and the mizzen the smallest', () => {
    const plan = sailPlan(ship('gb-victory'));
    const span = (i: number) => Math.max(...(plan[i] ?? []).map((y) => y.halfSpanM));
    // Masts run stern to bow: mizzen, main, fore.
    expect(span(1)).toBeGreaterThan(span(0));
    expect(span(1)).toBeGreaterThan(span(2));
  });

  it('bellies the canvas away from the wind', () => {
    // Wind from due west, ship heading north: the canvas is pushed to starboard.
    const belly = sailBelly(0, 270);
    expect(belly.x).toBeGreaterThan(0.9);
    // Same wind, ship heading east: it is pushed forward over her bow.
    expect(sailBelly(90, 270).y).toBeGreaterThan(0.9);
  });

  it('takes the canvas in as a ship is knocked about, and off a wreck entirely', () => {
    expect(sailSet('active', 'none', 3)).toBe(1);
    expect(sailSet('active', 'heavy', 3)).toBeLessThan(1);
    expect(sailSet('captured', 'none', 3)).toBeLessThan(sailSet('active', 'none', 3));
    expect(sailSet('active', 'none', 0)).toBe(0);
    expect(sailSet('dismasted', 'critical', 0)).toBe(0);
    expect(sailSet('exploded', 'critical', 3)).toBe(0);
  });
});

describe('the sea', () => {
  it('runs the swell forward and wraps it cleanly', () => {
    expect(swellPhaseM(0)).toBeCloseTo(0, 6);
    expect(swellPhaseM(SWELL_PERIOD_MS / 2)).toBeGreaterThan(swellPhaseM(SWELL_PERIOD_MS / 4));
    expect(swellPhaseM(SWELL_PERIOD_MS)).toBeCloseTo(0, 6);
  });

  it('rolls each hull on her own phase, so a line does not roll in step', () => {
    const at = 5_000_000;
    const a = shipRoll('gb-victory', at);
    const b = shipRoll('fr-redoutable', at);
    expect(a).not.toBeCloseTo(b, 3);
    expect(Math.abs(a)).toBeLessThanOrEqual(1);
  });

  it('holds the sea still when motion is reduced', () => {
    expect(shipRoll('gb-victory', 5_000_000, true)).toBe(0);
  });

  it('is the same roll every time the clock returns to the same moment', () => {
    expect(shipRoll('gb-victory', 5_000_000)).toBe(shipRoll('gb-victory', 5_000_000));
  });
});
