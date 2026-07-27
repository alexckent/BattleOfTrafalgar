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
