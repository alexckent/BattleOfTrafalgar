import { describe, expect, it } from 'vitest';
import {
  bandStrength,
  DEFAULT_DETAIL_BANDS,
  DETAIL_SCALE,
  detailBudget,
  scaleBands,
  type DetailPreference,
} from '@/render/detail';
import { MAX_VISIBLE_M, MIN_VISIBLE_M, type CameraState } from '@/render/camera';

/**
 * Level of detail.
 *
 * With the whole battle on screen a vessel is about nine pixels long, and her
 * yards, her canvas, her heel and the ripple of flame down her gun deck were
 * all being computed and drawn at that size. The work is invisible and it is
 * what costs frames in the melee, which is exactly where they matter.
 *
 * The two properties that make hiding it acceptable are tested here: that
 * every feature fades across a band rather than switching at a line, and that
 * the bands are wide enough that a feature is long past legible before it is
 * gone.
 */

/** A camera showing `metres` across its shorter axis. */
function cameraShowing(metres: number): CameraState {
  const shorter = 600;
  return {
    centreX: 0,
    centreY: 0,
    scale: shorter / metres,
    rotationDeg: 0,
    widthPx: 900,
    heightPx: shorter,
  };
}

const FEATURES = ['sails', 'roll', 'gunports', 'splinters', 'swell', 'wake'] as const;

describe('detail bands', () => {
  it('is at full strength at or inside the full distance', () => {
    expect(bandStrength(1000, { fullM: 2000, noneM: 6000 })).toBe(1);
    expect(bandStrength(2000, { fullM: 2000, noneM: 6000 })).toBe(1);
  });

  it('is nothing at or beyond the far distance', () => {
    expect(bandStrength(6000, { fullM: 2000, noneM: 6000 })).toBe(0);
    expect(bandStrength(60_000, { fullM: 2000, noneM: 6000 })).toBe(0);
  });

  it('falls away smoothly in between, never jumping', () => {
    const band = { fullM: 2000, noneM: 6000 };
    let previous = 1;
    for (let m = 2000; m <= 6000; m += 50) {
      const now = bandStrength(m, band);
      expect(now).toBeLessThanOrEqual(previous + 1e-9);
      // No step larger than a twentieth: nothing visibly pops.
      expect(previous - now).toBeLessThan(0.05);
      previous = now;
    }
    expect(previous).toBe(0);
  });

  it('eases in and out rather than ramping linearly', () => {
    const band = { fullM: 0, noneM: 1000 };
    // Just inside the band, a smoothstep is still near full strength.
    expect(bandStrength(50, band)).toBeGreaterThan(0.98);
    // Half way it is exactly half.
    expect(bandStrength(500, band)).toBeCloseTo(0.5, 5);
  });
});

describe('the budget at a given zoom', () => {
  it('draws everything when the chart is on two ships', () => {
    const b = detailBudget(cameraShowing(MIN_VISIBLE_M));
    for (const f of FEATURES) expect(b[f]).toBe(1);
    expect(b.closeQuarters).toBe(1);
  });

  it('draws none of the fine detail with the whole coast in view', () => {
    const b = detailBudget(cameraShowing(MAX_VISIBLE_M));
    for (const f of FEATURES) expect(b[f]).toBe(0);
    expect(b.closeQuarters).toBe(0);
  });

  it('keeps detail well past the zoom at which it can still be made out', () => {
    /*
     * A 57 m first rate on a 600-pixel axis is about nine pixels long when
     * 3 800 m is visible. Every per-vessel feature must still be at full
     * strength there: the fade may only begin once a hull is already too small
     * to show it.
     */
    const ninePixels = (57 * 600) / 9;
    const b = detailBudget(cameraShowing(ninePixels * 0.9));
    expect(b.sails).toBeGreaterThan(0.5);
    expect(b.roll).toBeGreaterThan(0.5);
    expect(b.gunports).toBeGreaterThan(0.5);
  });

  it('adds close-quarters detail only when there is room for it', () => {
    expect(detailBudget(cameraShowing(600)).closeQuarters).toBe(1);
    expect(detailBudget(cameraShowing(5000)).closeQuarters).toBe(0);
  });

  it('holds the hulls still when motion is reduced, whatever the zoom', () => {
    expect(detailBudget(cameraShowing(500), { reducedMotion: true }).roll).toBe(0);
    // The sea itself is still drawn; it simply does not move.
    expect(detailBudget(cameraShowing(500), { reducedMotion: true }).swell).toBe(1);
  });

  it('never returns a strength outside 0 to 1 at any zoom', () => {
    for (let m = MIN_VISIBLE_M; m <= MAX_VISIBLE_M; m += 250) {
      const b = detailBudget(cameraShowing(m));
      for (const f of FEATURES) {
        expect(b[f]).toBeGreaterThanOrEqual(0);
        expect(b[f]).toBeLessThanOrEqual(1);
      }
    }
  });

  it('falls monotonically as the chart pulls back', () => {
    let previous = detailBudget(cameraShowing(MIN_VISIBLE_M));
    for (let m = MIN_VISIBLE_M + 200; m <= 20_000; m += 200) {
      const now = detailBudget(cameraShowing(m));
      for (const f of FEATURES) expect(now[f]).toBeLessThanOrEqual(previous[f] + 1e-9);
      previous = now;
    }
  });
});

describe('the viewer’s preference', () => {
  const at = 6000;

  it('keeps detail further out on "rich" and brings it in on "lean"', () => {
    const lean = detailBudget(cameraShowing(at), { preference: 'lean' });
    const standard = detailBudget(cameraShowing(at), { preference: 'standard' });
    const rich = detailBudget(cameraShowing(at), { preference: 'rich' });
    expect(lean.sails).toBeLessThanOrEqual(standard.sails);
    expect(standard.sails).toBeLessThanOrEqual(rich.sails);
    expect(rich.sails).toBeGreaterThan(lean.sails);
  });

  it('scales every band by the same factor', () => {
    const scaled = scaleBands(DEFAULT_DETAIL_BANDS, 2);
    expect(scaled.sails.fullM).toBe(DEFAULT_DETAIL_BANDS.sails.fullM * 2);
    expect(scaled.wake.noneM).toBe(DEFAULT_DETAIL_BANDS.wake.noneM * 2);
  });

  it('leaves the standard setting exactly as the defaults describe', () => {
    expect(DETAIL_SCALE.standard).toBe(1);
    const b = detailBudget(cameraShowing(DEFAULT_DETAIL_BANDS.sails.fullM), { preference: 'standard' });
    expect(b.sails).toBe(1);
  });

  it('still hides everything at the widest view, on every preference', () => {
    for (const p of ['lean', 'standard', 'rich'] as DetailPreference[]) {
      const b = detailBudget(cameraShowing(MAX_VISIBLE_M), { preference: p });
      expect(b.sails).toBe(0);
      expect(b.splinters).toBe(0);
    }
  });
});

describe('the wake astern', () => {
  /*
   * A pale line was drawn behind every hull on the chart, which read as a grey
   * thread tied to each stern rather than as disturbed water — and in the one-
   * to-two-knot airs of that morning a ship of the line left very little wake
   * to draw. It is now off unless it is asked for.
   */
  it('is off by default', async () => {
    const { getAppState } = await import('@/app/store');
    expect(getAppState().settings.showWakes).toBe(false);
  });
});
