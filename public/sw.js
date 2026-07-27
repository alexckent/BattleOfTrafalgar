/**
 * Trafalgar 1805 service worker.
 *
 * Behaviour that matters:
 *  - The complete application shell, data, icons, flags and sounds are
 *    precached during `install`.
 *  - Every precached file is verified against a SHA-256 digest from the build.
 *    If ANY mandatory file fails to download or fails its digest, installation
 *    is aborted, the new cache is discarded, and the previously installed
 *    working version keeps serving. A half-downloaded update can never replace
 *    a good one.
 *  - Obsolete caches are removed only after the replacement has activated.
 *  - There are no runtime network dependencies. Requests are served from the
 *    cache; the network is only consulted for same-origin assets that are not
 *    in the manifest, and a failure there never breaks the app.
 *
 * `self.__BUILD_MANIFEST__` is replaced at build time by scripts/build-manifest.mjs.
 */

self.__BUILD_MANIFEST__ = self.__BUILD_MANIFEST__ || {
  version: 'dev',
  dataVersion: 'dev',
  buildId: 'dev',
  builtAt: 'dev',
  files: [],
};

const MANIFEST = self.__BUILD_MANIFEST__;
/*
 * The cache name carries the build fingerprint, not just the package version.
 *
 * Two deployments can legitimately share a version — a data correction, a
 * typo fix, anything shipped without a version bump. If both used the same
 * cache, the installing worker would overwrite the live package file by file,
 * and a single failed download late in that pass would delete the cache the
 * running app is being served from. The fingerprint is derived from the
 * digests of the files themselves, so it changes exactly when the package
 * does, and an installing worker always fills a cache nobody is reading.
 */
const CACHE_NAME = `trafalgar-${MANIFEST.version}-${MANIFEST.buildId}`;
const MANIFEST_CACHE_KEY = './asset-manifest.json';

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function digestOf(response) {
  const buffer = await response.clone().arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return toHex(digest);
}

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  const failures = [];
  // Sequential in small batches: a phone on a weak connection copes better
  // with six parallel requests than with two hundred.
  const batchSize = 6;
  for (let i = 0; i < MANIFEST.files.length; i += batchSize) {
    const batch = MANIFEST.files.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (entry) => {
        try {
          const request = new Request(entry.url, { cache: 'reload' });
          const response = await fetch(request);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          if (entry.sha256) {
            const actual = await digestOf(response);
            if (actual !== entry.sha256) {
              throw new Error(`digest mismatch (expected ${entry.sha256.slice(0, 12)}…, got ${actual.slice(0, 12)}…)`);
            }
          }
          await cache.put(entry.url, response);
        } catch (err) {
          failures.push({ url: entry.url, reason: err && err.message ? err.message : String(err) });
        }
      }),
    );
  }
  if (failures.length > 0) {
    // Discard the partial cache so the previous working version is untouched.
    await caches.delete(CACHE_NAME);
    throw new Error(
      `Offline package incomplete: ${failures.length} of ${MANIFEST.files.length} files failed. ` +
        `First failure: ${failures[0].url} (${failures[0].reason})`,
    );
  }
  // Cache the real integrity manifest verbatim so the in-app readiness check
  // reads exactly the same document offline as it would online. It is NOT
  // replaced with the worker's own reduced copy, which lacks the per-file
  // `precache` and `optional` flags the check relies on.
  try {
    const manifestResponse = await fetch(new Request(MANIFEST_CACHE_KEY, { cache: 'reload' }));
    if (manifestResponse.ok) await cache.put(MANIFEST_CACHE_KEY, manifestResponse);
  } catch {
    // The manifest is a convenience for the readiness screen, not part of the
    // mandatory package: its absence must not fail an otherwise good install.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith('trafalgar-') && n !== CACHE_NAME).map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'GET_VERSION' && event.ports && event.ports[0]) {
    event.ports[0].postMessage({
      version: MANIFEST.version,
      dataVersion: MANIFEST.dataVersion,
      builtAt: MANIFEST.builtAt,
      fileCount: MANIFEST.files.length,
      cacheName: CACHE_NAME,
    });
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;

      if (request.mode === 'navigate') {
        const shell = await cache.match('./index.html', { ignoreSearch: true });
        if (shell) return shell;
      }

      try {
        return await fetch(request);
      } catch {
        return new Response(
          'This file is not in the offline package and the device is offline.',
          { status: 504, headers: { 'Content-Type': 'text/plain' } },
        );
      }
    })(),
  );
});
