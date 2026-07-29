import { visibleMetres, type CameraState } from './camera';

/**
 * How much of a ship is worth drawing at this zoom.
 *
 * With the whole battle on screen a vessel is about nine pixels long. Her
 * yards, the canvas on them, the heel the swell gives her and the ripple of
 * flame down her gun deck are all being computed, drawn and composited at that
 * size, where not one of them covers a whole pixel. It is work nobody can see —
 * and worse than free, because seventy-three hulls' worth of invisible detail
 * is what makes a phone drop frames in the middle of the melee, which is
 * exactly where the frames matter.
 *
 * Close in, the opposite: there is room for far more than was being drawn, and
 * a broadside at a cable's distance should be individual guns firing in
 * succession, not a suggestion of one.
 *
 * Two things make this safe to do:
 *
 *  - **Every threshold is a band, not a line.** A feature fades in across a
 *    range of zoom rather than appearing between one frame and the next, so
 *    there is no moment at which a viewer sees detail switch on. That is the
 *    whole trick: the point of hiding work is that nobody notices it happening.
 *  - **The bands are generous.** Detail is kept well past the zoom at which it
 *    can still be made out, so the fade completes only once a hull is a few
 *    pixels long. Nothing is dropped while it is still legible.
 *
 * Distances are metres visible across the shorter screen axis, which is what
 * the camera reports and is independent of screen size.
 */

export interface DetailBand {
  /** At or below this many metres visible, the feature is at full strength. */
  fullM: number;
  /** At or above this many metres visible, it is not drawn at all. */
  noneM: number;
}

export interface DetailBands {
  /** Yards and the canvas set on them. */
  sails: DetailBand;
  /** The heel a hull takes from the swell. */
  roll: DetailBand;
  /** Gunport-by-gunport flashes rather than one flash for the broadside. */
  gunports: DetailBand;
  /** The splinters a strike throws out of the target's timbers. */
  splinters: DetailBand;
  /** Crests running across the open water. */
  swell: DetailBand;
  /** Wake and the foam under a bow. */
  wake: DetailBand;
  /**
   * Close quarters: the band over which *extra* detail is added rather than
   * taken away — more guns in the ripple, and each with its own smoke.
   */
  closeQuarters: DetailBand;
}

/**
 * The default bands.
 *
 * Deliberately generous. A 57 m first rate drawn on a 900-pixel screen is about
 * nine pixels long when 6 km is visible, so a feature whose fade completes at
 * 8 000 m has already stopped being legible well before it stops being drawn.
 */
export const DEFAULT_DETAIL_BANDS: DetailBands = {
  sails: { fullM: 3_500, noneM: 9_000 },
  roll: { fullM: 3_000, noneM: 8_000 },
  gunports: { fullM: 2_800, noneM: 7_500 },
  splinters: { fullM: 1_800, noneM: 5_000 },
  swell: { fullM: 4_000, noneM: 11_000 },
  wake: { fullM: 6_000, noneM: 15_000 },
  closeQuarters: { fullM: 700, noneM: 2_200 },
};

/**
 * How far the viewer has moved the bands.
 *
 * `rich` keeps detail on much further out for a machine that can afford it;
 * `lean` brings it in for one that cannot. The multiplier scales the distances,
 * so a larger number means detail survives at a wider view.
 */
export type DetailPreference = 'lean' | 'standard' | 'rich';

export const DETAIL_SCALE: Record<DetailPreference, number> = {
  lean: 0.6,
  standard: 1,
  rich: 1.8,
};

export function scaleBands(bands: DetailBands, factor: number): DetailBands {
  const scale = (b: DetailBand): DetailBand => ({ fullM: b.fullM * factor, noneM: b.noneM * factor });
  return {
    sails: scale(bands.sails),
    roll: scale(bands.roll),
    gunports: scale(bands.gunports),
    splinters: scale(bands.splinters),
    swell: scale(bands.swell),
    wake: scale(bands.wake),
    closeQuarters: scale(bands.closeQuarters),
  };
}

/**
 * Where in a band the current zoom falls: 1 at full detail, 0 at none.
 *
 * Smoothstepped rather than linear, so a feature does not begin to appear the
 * instant the band is entered and does not finish arriving abruptly either.
 */
export function bandStrength(visibleM: number, band: DetailBand): number {
  if (visibleM <= band.fullM) return 1;
  if (visibleM >= band.noneM) return 0;
  const t = 1 - (visibleM - band.fullM) / (band.noneM - band.fullM);
  return t * t * (3 - 2 * t);
}

export interface DetailBudget {
  /** Metres visible across the shorter screen axis. */
  visibleM: number;
  /** 0–1 per feature. Zero means "do not compute this at all". */
  sails: number;
  roll: number;
  gunports: number;
  splinters: number;
  swell: number;
  wake: number;
  /**
   * 0–1, rising as the chart closes in past the point where a hull fills real
   * estate. Renderers use it to add detail rather than to remove it.
   */
  closeQuarters: number;
}

export function detailBudget(
  camera: CameraState,
  options: { preference?: DetailPreference; reducedMotion?: boolean; bands?: DetailBands } = {},
): DetailBudget {
  const visibleM = visibleMetres(camera);
  const bands = scaleBands(options.bands ?? DEFAULT_DETAIL_BANDS, DETAIL_SCALE[options.preference ?? 'standard']);
  const roll = options.reducedMotion === true ? 0 : bandStrength(visibleM, bands.roll);
  return {
    visibleM,
    sails: bandStrength(visibleM, bands.sails),
    roll,
    gunports: bandStrength(visibleM, bands.gunports),
    splinters: bandStrength(visibleM, bands.splinters),
    // The sea holds still under reduced motion, but the crests stay drawn.
    swell: bandStrength(visibleM, bands.swell),
    wake: bandStrength(visibleM, bands.wake),
    closeQuarters: bandStrength(visibleM, bands.closeQuarters),
  };
}
