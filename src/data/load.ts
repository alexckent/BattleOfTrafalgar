import type {
  CoastlineFeature,
  Dispatch,
  GeographyFile,
  LandFeature,
  PlaceFeature,
  Ship,
  ShipsFile,
  SourcesFile,
  TimelineFile,
  Track,
  TracksFile,
} from '@/types/data';

/**
 * Loads the processed dataset.
 *
 * The data is served as separate JSON files rather than bundled into the
 * JavaScript so that the service worker can precache and integrity-check each
 * file individually and so that the main bundle stays small. Every request is
 * same-origin and is satisfied from the cache once the app is installed; there
 * is no network dependency at runtime.
 */

export interface Dataset {
  ships: Ship[];
  shipsById: Map<string, Ship>;
  shipsFile: ShipsFile;
  timeline: TimelineFile;
  tracks: Track[];
  tracksById: Map<string, Track>;
  tracksFile: TracksFile;
  dispatches: Dispatch[];
  sources: SourcesFile;
  geography: GeographyFile;
  /** Pre-split geography, so renderers do not re-narrow the feature union. */
  land: LandFeature[];
  coastlines: CoastlineFeature[];
  places: PlaceFeature[];
}

export class DataLoadError extends Error {
  override readonly cause: unknown;

  constructor(
    public readonly file: string,
    cause: unknown,
  ) {
    super(`Could not load ${file}: ${cause instanceof Error ? cause.message : String(cause)}`);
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
] as const;

export function dataUrl(name: string): string {
  return assetUrl(`data/${name}`);
}

/** Resolve a bundled public asset relative to this particular installation. */
export function assetUrl(path: string): string {
  // `import.meta.env.BASE_URL` is "/" in dev and "./" in a portable production build.
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}${path.replace(/^\.?\//, '')}`;
}

async function loadJson<T>(name: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(dataUrl(name), { cache: 'force-cache' });
  } catch (err) {
    throw new DataLoadError(name, err);
  }
  if (!response.ok) throw new DataLoadError(name, new Error(`HTTP ${response.status}`));
  try {
    return (await response.json()) as T;
  } catch (err) {
    throw new DataLoadError(name, new Error(`the file is not valid JSON (${String(err)})`));
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** Structural checks that catch a corrupt or truncated cached file early. */
export function validateDataset(d: {
  shipsFile: ShipsFile;
  timeline: TimelineFile;
  tracksFile: TracksFile;
  dispatches: { dispatches: Dispatch[] };
  geography: GeographyFile;
}): void {
  assert(Array.isArray(d.shipsFile.ships) && d.shipsFile.ships.length > 0, 'ships.json contains no vessels');
  const line = d.shipsFile.ships.filter((s) => s.isShipOfTheLine);
  assert(line.length === 60, `expected 60 ships of the line, found ${line.length}`);
  assert(Array.isArray(d.timeline.events) && d.timeline.events.length > 0, 'timeline.json contains no events');
  assert(Array.isArray(d.tracksFile.tracks) && d.tracksFile.tracks.length > 0, 'tracks.json contains no tracks');
  assert(Array.isArray(d.dispatches.dispatches), 'dispatches.json is malformed');
  assert(
    d.geography.features.some((f) => f.properties.kind === 'land'),
    'geography.geojson contains no land polygon',
  );
  const ids = new Set(d.shipsFile.ships.map((s) => s.id));
  for (const t of d.tracksFile.tracks) {
    assert(ids.has(t.shipId), `tracks.json refers to unknown ship "${t.shipId}"`);
  }
  for (const e of d.timeline.events) {
    for (const s of e.ships) assert(ids.has(s), `event ${e.id} refers to unknown ship "${s}"`);
    for (const eff of e.effects) assert(ids.has(eff.shipId), `event ${e.id} effect refers to unknown ship "${eff.shipId}"`);
  }
}

export async function loadDataset(): Promise<Dataset> {
  const [shipsFile, timeline, tracksFile, dispatchesFile, sources, geography] = await Promise.all([
    loadJson<ShipsFile>('ships.json'),
    loadJson<TimelineFile>('timeline.json'),
    loadJson<TracksFile>('tracks.json'),
    loadJson<{ dispatches: Dispatch[] }>('dispatches.json'),
    loadJson<SourcesFile>('sources.json'),
    loadJson<GeographyFile>('geography.geojson'),
  ]);

  validateDataset({ shipsFile, timeline, tracksFile, dispatches: dispatchesFile, geography });

  const shipsById = new Map(shipsFile.ships.map((s) => [s.id, s]));
  const tracksById = new Map(tracksFile.tracks.map((t) => [t.shipId, t]));

  const land = geography.features.filter((f): f is LandFeature => f.properties.kind === 'land');
  const coastlines = geography.features.filter(
    (f): f is CoastlineFeature => f.properties.kind === 'coastline',
  );
  const places = geography.features.filter(
    (f): f is PlaceFeature => f.properties.kind === 'settlement' || f.properties.kind === 'cape',
  );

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

export const REQUIRED_DATA_FILES: readonly string[] = DATA_FILES;
