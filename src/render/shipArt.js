const cache = new Map();
function hullKey(ship) {
    return `${ship.vesselCategory}|${ship.decks ?? 2}|${ship.guns ?? 74}`;
}
export function hullDimensions(ship) {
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
export function hullShape(ship) {
    const key = hullKey(ship);
    const cached = cache.get(key);
    if (cached)
        return cached;
    const { lengthM, beamM, masts } = hullDimensions(ship);
    const halfL = lengthM / 2;
    const halfB = beamM / 2;
    // Station half-breadths from the stern (t = 0) to the bow (t = 1).
    const stations = [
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
    const starboard = stations.map(([t, w]) => [w * halfB, -halfL + t * lengthM]);
    const port = [...stations]
        .reverse()
        .map(([t, w]) => [-w * halfB, -halfL + t * lengthM]);
    const outline = [...starboard, ...port];
    const deckCount = ship.decks ?? 2;
    const deckLines = [];
    for (let d = 0; d < deckCount; d += 1) {
        const inset = 0.78 - d * 0.16;
        deckLines.push(stations
            .filter(([t]) => t > 0.05 && t < 0.92)
            .map(([t, w]) => [w * halfB * inset, -halfL + t * lengthM]));
    }
    const mastPositions = masts === 3
        ? [-halfL * 0.45, 0, halfL * 0.5]
        : masts === 2
            ? [-halfL * 0.35, halfL * 0.4]
            : [0];
    const shape = { outline, deckLines, masts: mastPositions, lengthM, beamM };
    cache.set(key, shape);
    return shape;
}
/**
 * How many masts a vessel still has standing. Mast loss is driven entirely by
 * documented damage events, never by the renderer.
 */
export function standingMasts(ship, mastsLost, status) {
    const total = hullDimensions(ship).masts;
    if (status === 'dismasted')
        return 0;
    return Math.max(0, total - mastsLost);
}
export const NATION_MARK = {
    // A British 74 of 1805 typically wore the "Nelson chequer": yellow strakes
    // with black gunport lids. The French and Spanish devices below are graphic
    // distinctions chosen for legibility, and are explained in the map legend.
    British: 'stripe',
    French: 'chevron',
    Spanish: 'dot',
};
export const ENSIGNS = {
    'gb-white-1801': {
        id: 'gb-white-1801',
        label: 'British White Ensign (1801 pattern)',
        bands: [{ colour: 0xffffff, fraction: 1, orientation: 'horizontal' }],
        overlay: 'union-1801',
        description: 'A white field bearing the red St George\'s cross, with the 1801 Union flag in the canton. Nelson ordered the whole fleet to wear white ensigns at Trafalgar so that the three British squadron colours could not be confused in the smoke.',
        sourceNote: 'Drawn as original vector artwork from the published description of the 1801 pattern; no third-party flag image is bundled.',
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
        description: 'The red–yellow–red naval ensign adopted in 1785, with the simplified royal arms on the yellow band.',
        sourceNote: 'Drawn as original vector artwork from the published 1785 specification.',
    },
};
export function ensignFor(nation) {
    switch (nation) {
        case 'British':
            return ENSIGNS['gb-white-1801'];
        case 'French':
            return ENSIGNS['fr-tricolore-1794'];
        default:
            return ENSIGNS['es-1785'];
    }
}
