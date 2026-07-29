import { placeGunnery, SHOT_FLIGHT_MS, type Broadside, type VesselPlacement } from '@/render/effects';
import type { FleetState } from '@/sim/state';
import type { Engagement } from '@/types/data';

/**
 * Turning the battle into gunfire.
 *
 * The engine could make a cannon sound and the scene knew which broadsides had
 * been fired, but nothing joined the two: `cannon()` was never called from
 * anywhere, so the app played sea and wind through five hours of close action
 * in silence.
 *
 * This picks the broadsides fired in the historical interval the clock has just
 * crossed. It is deliberately *not* a subscription to the renderer: the sound
 * has to survive the chart being suspended, and it must be as reproducible as
 * everything else here — the same interval always yields the same guns.
 *
 * It is, however, the *same placement* the renderer uses. It used to work
 * straight from the raw engagement list while the chart applied a firing-arc
 * and range test on top, so a pairing the chart had ruled out — bearing through
 * her own bow, or two kilometres off — was still heard firing, and still heard
 * hitting something nothing was ever drawn hitting. Both now go through
 * `placeGunnery`.
 */

/** Beyond this much historical time in one step, assume a scrub, not playback. */
export const MAX_SOUNDED_STEP_MS = 120_000;

/** At most this many guns are sounded per step, nearest first. */
export const MAX_GUNS_PER_STEP = 4;

export interface SoundedGun {
  broadside: Broadside;
  /** 0..1: 1 is alongside the middle of the view, 0 is off the chart. */
  proximity: number;
}

/**
 * How loud a ship should be, from where she is on the screen.
 *
 * Only what you can see is heard. A ship off the edge of the chart makes no
 * sound at all: with the whole battle on screen that is nothing, and zoomed in
 * on two ships it is the difference between their duel and the roar of five
 * hours of fleet action happening off-frame. Inside the view it falls off with
 * distance from the middle, so the guns you are looking at are the loudest.
 *
 * `x` and `y` are screen pixels, and the margin lets a ship just past the edge
 * fade rather than cut off dead as the chart drifts.
 */
export function proximityFor(x: number, y: number, widthPx: number, heightPx: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(y) || widthPx <= 0 || heightPx <= 0) return 0;
  const margin = Math.min(widthPx, heightPx) * 0.1;
  if (x < -margin || y < -margin || x > widthPx + margin || y > heightPx + margin) return 0;
  const dx = (x - widthPx / 2) / (widthPx / 2 + margin);
  const dy = (y - heightPx / 2) / (heightPx / 2 + margin);
  const away = Math.min(1, Math.hypot(dx, dy));
  return Math.max(0.12, 1 - away * 0.85);
}

/**
 * The guns fired between two historical instants.
 *
 * Returns nothing at all when the clock has jumped — a scrub, a loop, or a
 * reversal — because replaying a quarter of an hour of gunfire in one instant
 * is a noise, not a battle. Reverse playback is silent for the same reason:
 * guns firing backwards are not a sound anything makes.
 */
export function gunsBetween(
  engagements: readonly Engagement[],
  fleet: FleetState,
  fromMs: number,
  toMs: number,
  proximityOf: (shipId: string) => number,
  locate: (shipId: string) => VesselPlacement | null,
): SoundedGun[] {
  const step = toMs - fromMs;
  if (step <= 0 || step > MAX_SOUNDED_STEP_MS) return [];
  return placeGunnery(engagements, fleet, fromMs, toMs, locate)
    .map(({ broadside }) => ({ broadside, proximity: proximityOf(broadside.shipId) }))
    // Nothing off the chart is sounded at all.
    .filter((gun) => gun.proximity > 0)
    .sort((a, b) => b.proximity - a.proximity)
    .slice(0, MAX_GUNS_PER_STEP);
}

/**
 * The shots *arriving* in the interval the clock has just crossed.
 *
 * A ball took a moment to get there, and the splashes and the splinters are
 * drawn `SHOT_FLIGHT_MS` of **historical** time after the flash. The sound used
 * to be scheduled with `setTimeout`, which counts real time: at 120× the chart
 * drew the strike about six milliseconds after the flash while the sound waited
 * the full seven hundred, and a pending timer survived a pause, a seek, or the
 * sound being turned off entirely.
 *
 * Detecting the crossing instead means the strike is heard exactly when it is
 * seen at every playback speed, and that there is nothing pending to survive
 * anything: the window is simply shifted back by the flight time.
 */
export function impactsBetween(
  engagements: readonly Engagement[],
  fleet: FleetState,
  fromMs: number,
  toMs: number,
  proximityOf: (shipId: string) => number,
  locate: (shipId: string) => VesselPlacement | null,
): SoundedGun[] {
  return gunsBetween(
    engagements,
    fleet,
    fromMs - SHOT_FLIGHT_MS,
    toMs - SHOT_FLIGHT_MS,
    proximityOf,
    locate,
  );
}
