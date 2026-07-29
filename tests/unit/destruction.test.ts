import { describe, expect, it } from 'vitest';
import {
  EXPLOSION_MS,
  explosionFor,
  MAGAZINE_FLASH_MS,
  WRECK_SETTLE_MS,
  wreckFor,
} from '@/render/effects';
import { buildScene } from '@/render/sceneModel';
import { createProjection } from '@/geo/projection';
import { createFleetStateReconstructor } from '@/sim/state';
import { getPalette } from '@/render/palette';
import { dataset, t, timeline } from '../fixtures';
import type { RenderFrame } from '@/render/types';

/**
 * The destruction of the French Achille.
 *
 * She was the only vessel of either fleet destroyed on 21 October, and the
 * reconstruction used to apply `exploded` and `sunk` at the same instant and
 * strike her from the chart between two frames — which is to say the one
 * moment of the day everybody remembers was the one moment that was not drawn.
 * These tests pin the sequence: she blows up, she burns, she settles, and only
 * then does she leave the chart.
 */

const reconstruct = createFleetStateReconstructor(dataset.ships, timeline.events);
const centre = dataset.timeline.battle.geography.theatre.centre;
const projection = createProjection(centre.lat, centre.lon);

function frameAt(timeMs: number): RenderFrame {
  return {
    timeMs,
    camera: { centreX: 0, centreY: 0, scale: 0.05, rotationDeg: 0, widthPx: 900, heightPx: 600 },
    fleet: reconstruct(timeMs),
    options: {
      palette: getPalette({ colourBlind: false, highContrast: false }),
      showGrid: false,
      showUncertainty: false,
      showAllLabels: false,
      showProjectedTrack: false,
      showUserTrack: false,
      showWakes: false,
      effectsDensity: 'medium',
      detailPreference: 'standard',
      lowPower: false,
      reducedMotion: false,
      selectedShipId: null,
      followedShipId: null,
      diagnostics: false,
    },
    userFix: null,
    userTrack: [],
    userHeadingDeg: null,
  };
}

const inScene = (timeMs: number): boolean =>
  buildScene(dataset, projection, frameAt(timeMs)).vessels.some((v) => v.ship.id === 'fr-achille');

describe('the record of Achille', () => {
  it('separates the explosion from the sinking', () => {
    const explosion = timeline.events.find((e) => e.id === 'ev-achille-explodes');
    const sinking = timeline.events.find((e) => e.id === 'ev-achille-sinks');
    expect(explosion).toBeDefined();
    expect(sinking).toBeDefined();
    expect(sinking!.timeMs).toBeGreaterThan(explosion!.timeMs);
    // The explosion record must no longer sink her by itself.
    expect(explosion!.effects.some((e) => e.status === 'sunk')).toBe(false);
  });

  it('marks the moment of destruction as the explosion, not the sinking', () => {
    const after = reconstruct(t('17:40')).get('fr-achille');
    expect(after?.destroyedBy).toBe('explosion');
    const explosion = timeline.events.find((e) => e.id === 'ev-achille-explodes');
    // The second record moves `lastChangeMs` on; it must not move this.
    expect(after?.destroyedAtMs).toBe(explosion!.timeMs);
    expect(after?.lastChangeMs).toBeGreaterThan(after!.destroyedAtMs!);
  });
});

describe('the explosion as it is drawn', () => {
  const options = {
    lengthM: 52,
    beamM: 14,
    density: 1,
    windDirFromDeg: 290,
    windSpeedMs: 2,
  };

  it('is a pure function of the time since the magazine went', () => {
    const a = explosionFor('fr-achille', 20_000, options);
    const b = explosionFor('fr-achille', 20_000, options);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('opens with the white of the magazine and loses it within seconds', () => {
    expect(explosionFor('fr-achille', 0, options)?.flash).toBeCloseTo(1, 5);
    expect(explosionFor('fr-achille', MAGAZINE_FLASH_MS, options)?.flash).toBe(0);
  });

  it('throws debris that flies outward and then stops', () => {
    const early = explosionFor('fr-achille', 4_000, options)!;
    const later = explosionFor('fr-achille', 30_000, options)!;
    const reach = (e: typeof early): number =>
      Math.max(0, ...e.debris.map((d) => Math.hypot(d.offsetX, d.offsetY)));
    expect(early.debris.length).toBeGreaterThan(0);
    expect(reach(later)).toBeGreaterThan(reach(early));
    expect(explosionFor('fr-achille', EXPLOSION_MS + 1, options)).toBeNull();
  });

  it('runs a ring of disturbed water out from the hull', () => {
    const early = explosionFor('fr-achille', 1_000, options)!;
    const late = explosionFor('fr-achille', 6_000, options)!;
    expect(late.shockRingM).toBeGreaterThan(early.shockRingM);
    expect(late.shockAlpha).toBeLessThan(early.shockAlpha);
  });

  it('draws nothing at all before the moment itself', () => {
    expect(explosionFor('fr-achille', -1, options)).toBeNull();
  });
});

describe('a wreck settling', () => {
  it('goes down and burns out over several minutes', () => {
    const start = wreckFor(0)!;
    const middle = wreckFor(WRECK_SETTLE_MS / 2)!;
    expect(start.afloat).toBeCloseTo(1, 5);
    expect(middle.afloat).toBeLessThan(start.afloat);
    expect(middle.listDeg).toBeGreaterThan(start.listDeg);
    expect(middle.burning).toBeLessThan(start.burning);
  });

  it('is gone once she has settled', () => {
    expect(wreckFor(WRECK_SETTLE_MS + 1)).toBeNull();
  });
});

describe('what the chart shows', () => {
  it('has her afloat before the magazine goes', () => {
    expect(inScene(t('17:20'))).toBe(true);
  });

  it('keeps the wreck on the chart while she blows up and settles', () => {
    expect(inScene(t('17:31'))).toBe(true);
    expect(inScene(t('17:35'))).toBe(true);
  });

  it('takes her off it once she has gone', () => {
    expect(inScene(t('17:45'))).toBe(false);
    expect(inScene(t('18:30'))).toBe(false);
  });

  it('marks her as destroyed by explosion while she is drawn', () => {
    const wreck = buildScene(dataset, projection, frameAt(t('17:32'))).vessels.find(
      (v) => v.ship.id === 'fr-achille',
    );
    expect(wreck?.destroyedBy).toBe('explosion');
    expect(wreck?.destroyedAgeMs).toBeGreaterThan(0);
    // She shows no canvas: she has neither masts nor the men to work them.
    expect(wreck?.sailSet).toBe(0);
  });
});
