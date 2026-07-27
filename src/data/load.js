export class DataLoadError extends Error {
    file;
    cause;
    constructor(file, cause) {
        super(`Could not load ${file}: ${cause instanceof Error ? cause.message : String(cause)}`);
        this.file = file;
        this.name = 'DataLoadError';
        this.cause = cause;
    }
}
const DATA_FILES = [
    'ships.json',
    'timeline.json',
    'tracks.json',
    'dispatches.json',
    'sources.json',
    'geography.geojson',
];
export function dataUrl(name) {
    // `import.meta.env.BASE_URL` is "/" in dev and "./" for the GitHub Pages build.
    const base = import.meta.env.BASE_URL ?? '/';
    return `${base.endsWith('/') ? base : `${base}/`}data/${name}`;
}
async function loadJson(name) {
    let response;
    try {
        response = await fetch(dataUrl(name), { cache: 'force-cache' });
    }
    catch (err) {
        throw new DataLoadError(name, err);
    }
    if (!response.ok)
        throw new DataLoadError(name, new Error(`HTTP ${response.status}`));
    try {
        return (await response.json());
    }
    catch (err) {
        throw new DataLoadError(name, new Error(`the file is not valid JSON (${String(err)})`));
    }
}
function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}
/** Structural checks that catch a corrupt or truncated cached file early. */
export function validateDataset(d) {
    assert(Array.isArray(d.shipsFile.ships) && d.shipsFile.ships.length > 0, 'ships.json contains no vessels');
    const line = d.shipsFile.ships.filter((s) => s.isShipOfTheLine);
    assert(line.length === 60, `expected 60 ships of the line, found ${line.length}`);
    assert(Array.isArray(d.timeline.events) && d.timeline.events.length > 0, 'timeline.json contains no events');
    assert(Array.isArray(d.tracksFile.tracks) && d.tracksFile.tracks.length > 0, 'tracks.json contains no tracks');
    assert(Array.isArray(d.dispatches.dispatches), 'dispatches.json is malformed');
    assert(d.geography.features.some((f) => f.properties.kind === 'land'), 'geography.geojson contains no land polygon');
    const ids = new Set(d.shipsFile.ships.map((s) => s.id));
    for (const t of d.tracksFile.tracks) {
        assert(ids.has(t.shipId), `tracks.json refers to unknown ship "${t.shipId}"`);
    }
    for (const e of d.timeline.events) {
        for (const s of e.ships)
            assert(ids.has(s), `event ${e.id} refers to unknown ship "${s}"`);
        for (const eff of e.effects)
            assert(ids.has(eff.shipId), `event ${e.id} effect refers to unknown ship "${eff.shipId}"`);
    }
}
export async function loadDataset() {
    const [shipsFile, timeline, tracksFile, dispatchesFile, sources, geography] = await Promise.all([
        loadJson('ships.json'),
        loadJson('timeline.json'),
        loadJson('tracks.json'),
        loadJson('dispatches.json'),
        loadJson('sources.json'),
        loadJson('geography.geojson'),
    ]);
    validateDataset({ shipsFile, timeline, tracksFile, dispatches: dispatchesFile, geography });
    const shipsById = new Map(shipsFile.ships.map((s) => [s.id, s]));
    const tracksById = new Map(tracksFile.tracks.map((t) => [t.shipId, t]));
    const land = geography.features.filter((f) => f.properties.kind === 'land');
    const coastlines = geography.features.filter((f) => f.properties.kind === 'coastline');
    const places = geography.features.filter((f) => f.properties.kind === 'settlement' || f.properties.kind === 'cape');
    return {
        land,
        coastlines,
        places,
        ships: shipsFile.ships,
        shipsById,
        shipsFile,
        timeline,
        tracks: tracksFile.tracks,
        tracksById,
        tracksFile,
        dispatches: [...dispatchesFile.dispatches].sort((a, b) => a.timeMs - b.timeMs || a.id.localeCompare(b.id)),
        sources,
        geography,
    };
}
export const REQUIRED_DATA_FILES = DATA_FILES;
