import { describe, expect, it } from 'vitest';
import { broadsidesInWindow, placeGunnery, SMOKE_LIFETIME_MS } from '@/render/effects';
import { gunsBetween } from '@/audio/battleAudio';
import { createFleetStateReconstructor } from '@/sim/state';
import { createProjection } from '@/geo/projection';
import { interpolateTrack } from '@/sim/timeline';
import { dataset, t, timeline } from '../fixtures';

/**
 * The first shots of the battle.
 *
 * Royal Museums Greenwich records Fougueux firing on Royal Sovereign at about
 * ten to twelve, and the dispatch says so. The firing model did not: the first
 * generated candidate carries a negative jitter and falls outside its own
 * engagement, the next is Royal Sovereign rather than Fougueux, and every
 * candidate before 12:01 is beyond the range at which gunfire is drawn — so
 * the first broadside anybody saw or heard was eleven historical minutes late,
 * from the wrong ship, while the dispatch had already announced it.
 *
 * The opening salvo is now stated in the data and fires when the record says.
 */

const reconstruct = createFleetStateReconstructor(dataset.ships, timeline.events);
const centre = dataset.timeline.battle.geography.theatre.centre;
const projection = createProjection(centre.lat, centre.lon);

const firstFire = timeline.events.find((e) => e.type === 'first-fire')!;
const engagements = timeline.engagements;

const locateAt = (atMs: number) => (shipId: string) => {
  const track = dataset.tracksById.get(shipId);
  const pos = track ? interpolateTrack(track, atMs) : null;
  if (!pos) return null;
  const world = projection.forward(pos.lon, pos.lat);
  return { x: world.x, y: world.y, headingDeg: pos.headingDeg };
};

/** Every broadside placed on the chart up to `atMs`, oldest first. */
function placedUpTo(atMs: number) {
  return placeGunnery(engagements, reconstruct(atMs), atMs - SMOKE_LIFETIME_MS, atMs, locateAt(atMs)).sort(
    (a, b) => a.broadside.firedAtMs - b.broadside.firedAtMs,
  );
}

describe('the documented opening salvo', () => {
  it('is recorded in the data, with its sources', () => {
    const opening = engagements.find((e) => e.openingSalvo)?.openingSalvo;
    expect(opening).toBeDefined();
    expect(opening!.by).toBe('fr-fougueux');
    expect(opening!.atMs).toBe(firstFire.timeMs);
    expect(opening!.sources.length).toBeGreaterThan(0);
    // A long-range opening exchange, not a full broadside alongside.
    expect(opening!.intensity).toBeLessThan(0.5);
  });

  it('fires at the first-fire event timestamp', () => {
    const at = firstFire.timeMs;
    const fired = broadsidesInWindow(engagements, reconstruct(at), at - 1000, at + 1000);
    expect(fired.some((b) => b.shipId === 'fr-fougueux' && b.firedAtMs === at)).toBe(true);
  });

  it('is Fougueux, and Royal Sovereign does not fire first', () => {
    const first = placedUpTo(firstFire.timeMs + 60_000)[0];
    expect(first).toBeDefined();
    expect(first!.broadside.shipId).toBe('fr-fougueux');
    expect(first!.broadside.targetId).toBe('gb-royal-sovereign');
  });

  it('is placed whatever the reconstructed geometry says', () => {
    /*
     * The reconstruction used to have the two ships about 1 560 m apart at
     * 11:50 — beyond the limit of aimed fire, which is why every generated
     * candidate was dropped and the battle opened eleven minutes late. The
     * run-in has since been shortened so that the columns reach the line when
     * the record says they did, and they are now about 1 080 m apart, inside
     * that limit. The exemption stays regardless: a documented salvo is not
     * subject to a filter that exists to police the *reconstruction's* own
     * guesses, and it must not start depending on the geometry happening to
     * agree with it.
     */
    const at = firstFire.timeMs;
    const placed = placeGunnery(engagements, reconstruct(at), at - 1000, at + 1000, locateAt(at));
    const salvo = placed.find((p) => p.broadside.anchored);
    expect(salvo).toBeDefined();
    expect(salvo!.broadside.shipId).toBe('fr-fougueux');
    // Long range: this was not a broadside alongside.
    expect(salvo!.rangeM).toBeGreaterThan(600);
  });

  it('reaches the ear at the same moment it reaches the eye', () => {
    const at = firstFire.timeMs;
    const heard = gunsBetween(engagements, reconstruct(at), at - 1000, at, () => 1, locateAt(at));
    expect(heard.some((g) => g.broadside.shipId === 'fr-fougueux' && g.broadside.firedAtMs === at)).toBe(true);
  });

  it('crosses the same timestamp as the dispatch that announces it', () => {
    const dispatch = dataset.dispatches.find((d) => d.eventId === firstFire.id);
    expect(dispatch).toBeDefined();
    expect(dispatch!.timeMs).toBe(firstFire.timeMs);
    const first = placedUpTo(firstFire.timeMs + 60_000)[0];
    expect(first!.broadside.firedAtMs).toBe(dispatch!.timeMs);
  });

  it('is silent before it, as it was', () => {
    const before = placedUpTo(firstFire.timeMs - 1000);
    expect(before).toHaveLength(0);
  });

  it('lets the generated sequence take over afterwards, and never before', () => {
    const at = firstFire.timeMs + 20 * 60_000;
    const placed = placedUpTo(at);
    const generated = placed.filter((p) => !p.broadside.anchored);
    expect(generated.length).toBeGreaterThan(0);
    for (const g of generated) {
      expect(g.broadside.firedAtMs).toBeGreaterThanOrEqual(firstFire.timeMs);
    }
  });

  it('is still a pure function of the timestamp', () => {
    const at = firstFire.timeMs + 5000;
    expect(JSON.stringify(placedUpTo(at))).toBe(JSON.stringify(placedUpTo(at)));
  });

  it('does not fire a ship that is no longer able to', () => {
    // Long after she has struck, the salvo's window has passed either way.
    const late = t('16:00');
    const fired = broadsidesInWindow(engagements, reconstruct(late), late - 1000, late + 1000);
    expect(fired.some((b) => b.anchored)).toBe(false);
  });
});
