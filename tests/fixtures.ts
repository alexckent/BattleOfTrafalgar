import fs from 'node:fs';
import path from 'node:path';
import type {
  Dispatch,
  GeographyFile,
  ShipsFile,
  SourcesFile,
  TimelineFile,
  TracksFile,
} from '@/types/data';
import type { Dataset } from '@/data/load';

/**
 * The unit and integration tests run against the REAL processed dataset, not
 * against invented fixtures. A test that passes on a toy fleet tells us nothing
 * about the 60 ships that actually ship to the phone.
 */
const PROCESSED = path.resolve(__dirname, '..', 'data', 'processed');

const read = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(PROCESSED, name), 'utf8')) as T;

export const shipsFile = read<ShipsFile>('ships.json');
export const timeline = read<TimelineFile>('timeline.json');
export const tracksFile = read<TracksFile>('tracks.json');
export const dispatchesFile = read<{ dispatches: Dispatch[] }>('dispatches.json');
export const sources = read<SourcesFile>('sources.json');
export const geography = read<GeographyFile>('geography.geojson');

export const dataset: Dataset = {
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
  land: geography.features.filter((f) => f.properties.kind === 'land') as Dataset['land'],
  coastlines: geography.features.filter((f) => f.properties.kind === 'coastline') as Dataset['coastlines'],
  places: geography.features.filter(
    (f) => f.properties.kind === 'settlement' || f.properties.kind === 'cape',
  ) as Dataset['places'],
};

export const t = (hhmm: string): number => Date.parse(`1805-10-21T${hhmm}:00Z`);

/** Install a fetch stub that serves the real dataset from disk. */
export function stubDataFetch(): void {
  const files: Record<string, unknown> = {
    'ships.json': shipsFile,
    'timeline.json': timeline,
    'tracks.json': tracksFile,
    'dispatches.json': dispatchesFile,
    'sources.json': sources,
    'geography.geojson': geography,
  };
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    const name = Object.keys(files).find((f) => url.endsWith(f));
    if (!name) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(files[name]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}
