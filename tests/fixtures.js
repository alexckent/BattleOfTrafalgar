import fs from 'node:fs';
import path from 'node:path';
/**
 * The unit and integration tests run against the REAL processed dataset, not
 * against invented fixtures. A test that passes on a toy fleet tells us nothing
 * about the 60 ships that actually ship to the phone.
 */
const PROCESSED = path.resolve(__dirname, '..', 'data', 'processed');
const read = (name) => JSON.parse(fs.readFileSync(path.join(PROCESSED, name), 'utf8'));
export const shipsFile = read('ships.json');
export const timeline = read('timeline.json');
export const tracksFile = read('tracks.json');
export const dispatchesFile = read('dispatches.json');
export const sources = read('sources.json');
export const geography = read('geography.geojson');
export const dataset = {
    ships: shipsFile.ships,
    shipsById: new Map(shipsFile.ships.map((s) => [s.id, s])),
    shipsFile,
    timeline,
    tracks: tracksFile.tracks,
    tracksById: new Map(tracksFile.tracks.map((t) => [t.shipId, t])),
    tracksFile,
    dispatches: [...dispatchesFile.dispatches].sort((a, b) => a.timeMs - b.timeMs || a.id.localeCompare(b.id)),
    sources,
    geography,
    land: geography.features.filter((f) => f.properties.kind === 'land'),
    coastlines: geography.features.filter((f) => f.properties.kind === 'coastline'),
    places: geography.features.filter((f) => f.properties.kind === 'settlement' || f.properties.kind === 'cape'),
};
export const t = (hhmm) => Date.parse(`1805-10-21T${hhmm}:00Z`);
/** Install a fetch stub that serves the real dataset from disk. */
export function stubDataFetch() {
    const files = {
        'ships.json': shipsFile,
        'timeline.json': timeline,
        'tracks.json': tracksFile,
        'dispatches.json': dispatchesFile,
        'sources.json': sources,
        'geography.geojson': geography,
    };
    globalThis.fetch = (async (input) => {
        const url = String(input);
        const name = Object.keys(files).find((f) => url.endsWith(f));
        if (!name)
            return new Response('not found', { status: 404 });
        return new Response(JSON.stringify(files[name]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        });
    });
}
