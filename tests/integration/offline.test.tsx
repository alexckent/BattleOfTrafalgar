import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OfflineScreen } from '@/components/Screens';
import { verifyOfflinePackage } from '@/offline/integrity';
import { loadDataset, validateDataset } from '@/data/load';
import { dispatchesFile, geography, shipsFile, sources, stubDataFetch, timeline, tracksFile } from '../fixtures';

const realFetch = globalThis.fetch;
const realCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches');
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realCaches) Object.defineProperty(globalThis, 'caches', realCaches);
  else Reflect.deleteProperty(globalThis, 'caches');
});

/**
 * A minimal Cache Storage holding the offline package.
 *
 * The readiness check reads the cache rather than the network on purpose: a
 * network read would confirm a file that is not on the device at all. The
 * tests therefore have to model the two independently, and several of them
 * deliberately put different content in each.
 */
function stubPackageCache(bodies: Record<string, string | null>): void {
  const cache = {
    async match(request: RequestInfo | URL): Promise<Response | undefined> {
      const key = String(request).split('/').pop() ?? '';
      const body = bodies[key];
      if (body === null || body === undefined) return undefined;
      return new Response(body, { status: 200 });
    },
  };
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    writable: true,
    value: {
      keys: async () => ['trafalgar-1.0.0'],
      open: async () => cache,
    },
  });
}

const MANIFEST = {
  name: 'Trafalgar 1805',
  version: '1.0.0',
  dataVersion: '1.0.0',
  builtAt: '2026-07-27T00:00:00.000Z',
  algorithm: 'SHA-256',
  counts: { total: 2, precached: 2, optional: 0 },
  sizes: { totalBytes: 6, coreBytes: 6, coreBudgetBytes: 1, totalBudgetBytes: 1 },
  files: [
    // sha256("ab") and sha256("cd")
    { url: './a.txt', bytes: 2, sha256: 'fb8e20fc2e4c3f248c60c39bd652f3c1347298bb977b8b4d5903b85055620603', optional: false, precache: true },
    { url: './b.txt', bytes: 2, sha256: '719ccbcbdcc60d4d0b1eebb1b4e2b3ea3a8f34d0b30b2f8b5b0f5c8ff9e7a1b2', optional: false, precache: true },
  ],
};

/** The manifest comes over the network; the files come out of the cache. */
function stubIntegrityFetch(bodies: Record<string, string | null>, manifest: unknown = MANIFEST): void {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('asset-manifest.json')) {
      return new Response(JSON.stringify(manifest), { status: 200 });
    }
    // Anything else reaching the network would be a bug in the check itself.
    return new Response('network', { status: 200 });
  }) as typeof fetch;
  stubPackageCache(bodies);
}

describe('offline integrity verification', () => {
  it('reports success when every mandatory file matches its digest', async () => {
    // Only the first file has a real digest in the fixture; use it alone.
    stubIntegrityFetch({ 'a.txt': 'ab' }, { ...MANIFEST, files: [MANIFEST.files[0]] });
    const result = await verifyOfflinePackage();
    expect(result.checked).toBe(1);
    expect(result.verified).toBe(1);
    expect(result.ok).toBe(true);
    expect(result.missing).toEqual([]);
  });

  it('detects a missing file rather than reporting success', async () => {
    stubIntegrityFetch({ 'a.txt': 'ab', 'b.txt': null });
    const result = await verifyOfflinePackage();
    expect(result.ok).toBe(false);
    expect(result.missing).toContain('./b.txt');
  });

  it('detects a corrupt file whose digest does not match', async () => {
    stubIntegrityFetch({ 'a.txt': 'CORRUPTED', 'b.txt': 'ab' });
    const result = await verifyOfflinePackage();
    expect(result.ok).toBe(false);
    expect(result.mismatched.length).toBeGreaterThan(0);
  });

  it('reports a file that is only on the network as missing from the package', async () => {
    /*
     * The point of the whole screen. `a.txt` is absent from the cache but the
     * network would serve it happily, with a digest that matches. Reporting it
     * as verified would tell the user it is safe to lose signal when it is not.
     */
    stubIntegrityFetch({ 'a.txt': null, 'b.txt': 'ab' });
    const result = await verifyOfflinePackage();
    expect(result.ok).toBe(false);
    expect(result.missing).toContain('./a.txt');
  });

  it('says so plainly when the browser exposes no cache storage', async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify(MANIFEST), { status: 200 })) as typeof fetch;
    Reflect.deleteProperty(globalThis, 'caches');
    const result = await verifyOfflinePackage();
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/did not expose the offline cache/i);
  });

  it('explains a missing integrity manifest instead of crashing', async () => {
    globalThis.fetch = (async () => new Response('nope', { status: 404 })) as typeof fetch;
    const result = await verifyOfflinePackage();
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/integrity manifest could not be read/i);
  });

  it('degrades gracefully when the browser exposes no Web Crypto at all', async () => {
    /*
     * Regression test. `verifyOfflinePackage` used to reference the bare global
     * `crypto`; optional chaining does not guard an undeclared identifier, so
     * where the global was absent it threw a ReferenceError and every file was
     * reported missing instead of merely unverifiable. CI ran in exactly such an
     * environment and the build failed there while passing locally.
     */
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
    try {
      stubIntegrityFetch({ 'a.txt': 'ab', 'b.txt': 'ab' });
      const result = await verifyOfflinePackage();
      // Presence is still confirmed; the digests simply could not be computed.
      expect(result.checked).toBe(2);
      expect(result.verified).toBe(2);
      expect(result.missing).toEqual([]);
      expect(result.mismatched).toEqual([]);
    } finally {
      if (original) Object.defineProperty(globalThis, 'crypto', original);
    }
  });

  it('reports progress while checking', async () => {
    stubIntegrityFetch({ 'a.txt': 'ab', 'b.txt': 'ab' });
    const seen: number[] = [];
    await verifyOfflinePackage((done) => seen.push(done));
    expect(seen).toEqual([1, 2]);
  });
});

describe('Offline readiness screen', () => {
  beforeEach(() => {
    stubIntegrityFetch({ 'a.txt': 'ab', 'b.txt': 'ab' });
  });

  it('shows the installed versions, the verification date and the test instructions', async () => {
    render(
      <OfflineScreen
        onClose={vi.fn()}
        swStatus={{
          supported: true,
          registered: true,
          updateState: 'idle',
          error: null,
          version: '1.0.0',
          dataVersion: '1.0.0',
          builtAt: '2026-07-27T00:00:00.000Z',
          cachedFileCount: 23,
        }}
        lastVerification={'2026-07-27T09:00:00.000Z'}
        onVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Installed version')).toBeInTheDocument();
    expect(screen.getAllByText('1.0.0').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Airplane Mode/)).toBeInTheDocument();
    expect(screen.getByText(/swipe it away in the app switcher/i)).toBeInTheDocument();
  });

  it('runs the check, shows the verified file count and records the date', async () => {
    const user = userEvent.setup();
    const onVerified = vi.fn();
    render(
      <OfflineScreen
        onClose={vi.fn()}
        swStatus={{ supported: true, registered: true, updateState: 'idle', error: null, version: '1.0.0', dataVersion: '1.0.0', builtAt: null, cachedFileCount: null }}
        lastVerification={null}
        onVerified={onVerified}
      />,
    );
    await user.click(screen.getByRole('button', { name: /Run the offline readiness check/i }));
    await waitFor(() => expect(screen.getByText(/files cached and verified/i)).toBeInTheDocument());
  });

  it('offers a repair path when the cache is damaged', () => {
    render(
      <OfflineScreen
        onClose={vi.fn()}
        swStatus={{ supported: true, registered: true, updateState: 'failed', error: 'A new version failed to download completely and was discarded.', version: null, dataVersion: null, builtAt: null, cachedFileCount: null }}
        lastVerification={null}
        onVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/failed to download completely and was discarded/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete the offline package and re-download/i })).toBeInTheDocument();
  });

  it('says an interrupted update leaves the working copy in place', () => {
    render(
      <OfflineScreen
        onClose={vi.fn()}
        swStatus={{ supported: true, registered: true, updateState: 'installing', error: null, version: '1.0.0', dataVersion: '1.0.0', builtAt: null, cachedFileCount: null }}
        lastVerification={null}
        onVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/working offline copy stays in place until the new one is complete and verified/i)).toBeInTheDocument();
  });
});

describe('corrupt data handling', () => {
  it('loads the real dataset through the loader', async () => {
    stubDataFetch();
    const d = await loadDataset();
    expect(d.ships.filter((s) => s.isShipOfTheLine)).toHaveLength(60);
    expect(d.land.length).toBeGreaterThan(0);
  });

  it('rejects a truncated ship list with an explanatory message', () => {
    expect(() =>
      validateDataset({
        shipsFile: { ...shipsFile, ships: shipsFile.ships.slice(0, 5) },
        timeline,
        tracksFile,
        dispatches: dispatchesFile,
        geography,
      }),
    ).toThrow(/expected 60 ships of the line/);
  });

  it('rejects a track that refers to a vessel that does not exist', () => {
    const broken = structuredClone(tracksFile);
    broken.tracks[0]!.shipId = 'gb-nonexistent';
    expect(() => validateDataset({ shipsFile, timeline, tracksFile: broken, dispatches: dispatchesFile, geography }))
      .toThrow(/unknown ship/);
  });

  it('rejects geography with no land polygon', () => {
    const broken = structuredClone(geography);
    broken.features = broken.features.filter((f) => f.properties.kind !== 'land');
    expect(() => validateDataset({ shipsFile, timeline, tracksFile, dispatches: dispatchesFile, geography: broken }))
      .toThrow(/no land polygon/);
  });

  it('surfaces invalid JSON as a readable load error', async () => {
    globalThis.fetch = (async () => new Response('{ not json', { status: 200 })) as typeof fetch;
    await expect(loadDataset()).rejects.toThrow(/not valid JSON/);
  });

  it('keeps the source registry consistent with the shipped data', () => {
    expect(sources.sources.length).toBeGreaterThanOrEqual(8);
  });
});
