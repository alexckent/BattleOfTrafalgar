import type { Nation, OperationalStatus, Ship } from '@/types/data';

/**
 * Original vessel artwork.
 *
 * Every silhouette here is generated from the vessel's own recorded
 * characteristics — length implied by rate, number of decks, number of masts —
 * as a parametric outline. No third-party or commercial game artwork is used,
 * and no raster sprite sheet is imported: the shapes are vectors produced by
 * this module, so they stay crisp at any zoom and cost nothing to ship.
 *
 * Coordinates are in vessel-local metres, bow towards +y (north when the
 * heading is 0). A first-rate is drawn about 57 m long on the waterline; a
 * third-rate about 52 m; a frigate about 44 m. Those are real orders of
 * magnitude, and the map draws them to scale down to a documented minimum
 * pixel size so a ship never becomes invisible or geographically enormous.
 */

export interface HullShape {
  /** Closed outline in vessel-local metres. */
  outline: [number, number][];
  /** Deck stripe lines, one per gun deck. */
  deckLines: [number, number][][];
  /** Mast positions along the keel. */
  masts: number[];
  lengthM: number;
  beamM: number;
}

const cache = new Map<string, HullShape>();

function hullKey(ship: Ship): string {
  return `${ship.vesselCategory}|${ship.decks ?? 2}|${ship.guns ?? 74}`;
}

export function hullDimensions(ship: Ship): { lengthM: number; beamM: number; masts: number } {
  const guns = ship.guns ?? 74;
  switch (ship.vesselCategory) {
    case 'ship-of-the-line': {
      // Roughly linear between a 64 (~50 m) and the 136-gun Santísima Trinidad (~64 m).
      const lengthM = 47 + (guns - 60) * 0.19;
      return { lengthM, beamM: lengthM * 0.27, masts: 3 };
    }
    case 'frigate':
      return { lengthM: 43, beamM: 11.5, masts: 3 };
    case 'brig':
      return { lengthM: 27, beamM: 8, masts: 2 };
    case 'schooner':
      return { lengthM: 22, beamM: 6.5, masts: 2 };
    case 'cutter':
      return { lengthM: 18, beamM: 6, masts: 1 };
    default:
      return { lengthM: 25, beamM: 7, masts: 1 };
  }
}

/** Parametric hull outline: fine entry forward, full midships, square tuck aft. */
export function hullShape(ship: Ship): HullShape {
  const key = hullKey(ship);
  const cached = cache.get(key);
  if (cached) return cached;

  const { lengthM, beamM, masts } = hullDimensions(ship);
  const halfL = lengthM / 2;
  const halfB = beamM / 2;

  // Station half-breadths from the stern (t = 0) to the bow (t = 1).
  const stations: [number, number][] = [
    [0.0, 0.62],
    [0.08, 0.82],
    [0.2, 0.96],
    [0.38, 1.0],
    [0.55, 0.97],
    [0.72, 0.84],
    [0.86, 0.58],
    [0.95, 0.3],
    [1.0, 0.0],
  ];

  const starboard: [number, number][] = stations.map(([t, w]) => [w * halfB, -halfL + t * lengthM]);
  const port: [number, number][] = [...stations]
    .reverse()
    .map(([t, w]) => [-w * halfB, -halfL + t * lengthM]);
  const outline: [number, number][] = [...starboard, ...port];

  const deckCount = ship.decks ?? 2;
  const deckLines: [number, number][][] = [];
  for (let d = 0; d < deckCount; d += 1) {
    const inset = 0.78 - d * 0.16;
    deckLines.push(
      stations
        .filter(([t]) => t > 0.05 && t < 0.92)
        .map(([t, w]) => [w * halfB * inset, -halfL + t * lengthM] as [number, number]),
    );
  }

  const mastPositions =
    masts === 3
      ? [-halfL * 0.45, 0, halfL * 0.5]
      : masts === 2
        ? [-halfL * 0.35, halfL * 0.4]
        : [0];

  const shape: HullShape = { outline, deckLines, masts: mastPositions, lengthM, beamM };
  cache.set(key, shape);
  return shape;
}

/* ------------------------------------------------------------------ */
/* Sails and rigging                                                   */
/* ------------------------------------------------------------------ */

/**
 * What a ship of 1805 looked like from above.
 *
 * The vessels here were hulls, deck lines and mast dots, which is a plan of a
 * ship rather than a picture of one: the whole of what made these vessels
 * recognisable — the courses and topsails spread on their yards — was missing.
 *
 * A square sail seen from directly overhead is its yard, drawn athwartships,
 * and the belly of the canvas bulging away to leeward. That is what these
 * shapes describe. The geometry is parametric, from the vessel's own recorded
 * rate and number of masts, in the same way the hull is: nothing is imported.
 *
 * Fighting sail is not full sail. Ships went into action under topsails, with
 * the courses commonly hauled up out of the way of the guns and the risk of
 * fire, so the topsails here are the larger of the two.
 */
export interface Yard {
  /** Position along the keel in vessel-local metres, stern negative. */
  alongM: number;
  /** Half the yard's length, athwartships. */
  halfSpanM: number;
  /** How deep the sail hangs, along the keel. */
  dropM: number;
  kind: 'course' | 'topsail';
}

/**
 * The yards on each standing mast, from stern to bow, matching `HullShape.masts`.
 */
export function sailPlan(ship: Ship): Yard[][] {
  const { lengthM, beamM, masts } = hullDimensions(ship);
  const shape = hullShape(ship);
  const square = ship.vesselCategory === 'schooner' || ship.vesselCategory === 'cutter' ? false : true;
  if (!square) return shape.masts.map(() => []);

  return shape.masts.map((at, i) => {
    // The main mast crosses the longest yards, the mizzen the shortest.
    // Victory's main yard was about twice her beam, which is the proportion
    // used here.
    const scale = (masts === 3 ? ([0.72, 1, 0.86][i] ?? 0.8) : 0.9) as number;
    const courseYard = beamM * 2 * scale;
    return [
      {
        // The course is the lower sail, and its yard is the longer.
        alongM: at - lengthM * 0.02,
        halfSpanM: courseYard / 2,
        dropM: lengthM * 0.085 * scale,
        kind: 'course',
      },
      {
        // The topsail is set above it on a shorter yard, and is the sail these
        // ships actually fought under.
        alongM: at + lengthM * 0.035,
        halfSpanM: (courseYard * 0.78) / 2,
        dropM: lengthM * 0.105 * scale,
        kind: 'topsail',
      },
    ];
  });
}

/**
 * Which way the canvas bellies, as a vessel-local unit vector.
 *
 * The sail is pushed away from the wind, so the belly lies down-wind. This is
 * given in hull coordinates — `y` along the keel towards the bow, `x` across
 * to starboard — so a renderer that has already rotated into the hull's frame
 * can use it directly.
 */
export function sailBelly(headingDeg: number, windDirFromDeg: number): { x: number; y: number } {
  // Wind *from* WNW blows *towards* ESE; then into the hull's frame.
  const towards = ((windDirFromDeg + 180 - headingDeg) * Math.PI) / 180;
  return { x: Math.sin(towards), y: Math.cos(towards) };
}

/**
 * How much canvas a vessel is showing, 0–1.
 *
 * A ship that has been badly knocked about has her sails shot through, and a
 * ship that has struck or been taken has them clewed up or hanging in rags. As
 * everywhere else, this follows the documented state and never decides it.
 */
export function sailSet(status: OperationalStatus, damage: string, standingMasts: number): number {
  if (standingMasts <= 0) return 0;
  if (status === 'sunk' || status === 'exploded') return 0;
  if (status === 'captured' || status === 'colours-struck') return 0.25;
  if (status === 'disabled' || status === 'sinking') return 0.3;
  switch (damage) {
    case 'critical':
      return 0.35;
    case 'heavy':
      return 0.55;
    case 'moderate':
      return 0.8;
    default:
      return 1;
  }
}

/**
 * How many masts a vessel still has standing. Mast loss is driven entirely by
 * documented damage events, never by the renderer.
 */
export function standingMasts(ship: Ship, mastsLost: number, status: OperationalStatus): number {
  const total = hullDimensions(ship).masts;
  if (status === 'dismasted') return 0;
  return Math.max(0, total - mastsLost);
}

/** National device drawn on the hull, so nationality does not rely on colour. */
export type NationalMark = 'stripe' | 'chevron' | 'dot';

export const NATION_MARK: Record<Nation, NationalMark> = {
  // A British 74 of 1805 typically wore the "Nelson chequer": yellow strakes
  // with black gunport lids. The French and Spanish devices below are graphic
  // distinctions chosen for legibility, and are explained in the map legend.
  British: 'stripe',
  French: 'chevron',
  Spanish: 'dot',
};

/**
 * 1805 ensigns, described as simple vector field specifications rather than
 * imported artwork. Each is the plain national ensign of the period; they are
 * drawn by the renderer at a size that stays readable, and reduced to a solid
 * badge of the same colours when the chart is zoomed out.
 */
export interface EnsignSpec {
  id: string;
  label: string;
  /** Vertical or horizontal bands, outermost first, as [colour, fraction]. */
  bands: { colour: number; fraction: number; orientation: 'vertical' | 'horizontal' }[];
  /** Optional overlay: the Union flag canton for the British white ensign. */
  overlay?: 'union-1801' | 'spanish-arms';
  description: string;
  sourceNote: string;
}

export const ENSIGNS: Record<string, EnsignSpec> = {
  'gb-white-1801': {
    id: 'gb-white-1801',
    label: 'British White Ensign (1801 pattern)',
    bands: [{ colour: 0xffffff, fraction: 1, orientation: 'horizontal' }],
    overlay: 'union-1801',
    description:
      'A white field bearing the red St George\'s cross, with the 1801 Union flag in the canton. Nelson ordered the whole fleet to wear white ensigns at Trafalgar so that the three British squadron colours could not be confused in the smoke.',
    sourceNote:
      'Drawn as original vector artwork from the published description of the 1801 pattern; no third-party flag image is bundled.',
  },
  'fr-tricolore-1794': {
    id: 'fr-tricolore-1794',
    label: 'French naval ensign (1794 pattern)',
    bands: [
      { colour: 0x002395, fraction: 1 / 3, orientation: 'vertical' },
      { colour: 0xffffff, fraction: 1 / 3, orientation: 'vertical' },
      { colour: 0xed2939, fraction: 1 / 3, orientation: 'vertical' },
    ],
    description: 'The tricolore of 1794, hoist blue, in use as the French naval ensign in 1805.',
    sourceNote: 'Drawn as original vector artwork from the published 1794 specification.',
  },
  'es-1785': {
    id: 'es-1785',
    label: 'Spanish naval ensign (1785 pattern)',
    bands: [
      { colour: 0xc60b1e, fraction: 0.25, orientation: 'horizontal' },
      { colour: 0xffc400, fraction: 0.5, orientation: 'horizontal' },
      { colour: 0xc60b1e, fraction: 0.25, orientation: 'horizontal' },
    ],
    overlay: 'spanish-arms',
    description:
      'The red–yellow–red naval ensign adopted in 1785, with the simplified royal arms on the yellow band.',
    sourceNote: 'Drawn as original vector artwork from the published 1785 specification.',
  },
};

export function ensignFor(nation: Nation): EnsignSpec {
  switch (nation) {
    case 'British':
      return ENSIGNS['gb-white-1801'] as EnsignSpec;
    case 'French':
      return ENSIGNS['fr-tricolore-1794'] as EnsignSpec;
    default:
      return ENSIGNS['es-1785'] as EnsignSpec;
  }
}
