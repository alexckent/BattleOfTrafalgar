/**
 * Offline readiness.
 *
 * Verifies every mandatory file in the build's integrity manifest against its
 * SHA-256 digest, reading through the service-worker cache so the check tells
 * the user what will actually be available when the phone is offline.
 */

export interface ManifestEntry {
  url: string;
  bytes: number;
  sha256: string | null;
  optional: boolean;
  precache: boolean;
}

export interface AssetManifest {
  name: string;
  version: string;
  dataVersion: string;
  builtAt: string;
  algorithm: string;
  counts: { total: number; precached: number; optional: number };
  sizes: { totalBytes: number; coreBytes: number; coreBudgetBytes: number; totalBudgetBytes: number };
  files: ManifestEntry[];
}

export interface VerificationResult {
  ok: boolean;
  checked: number;
  verified: number;
  missing: string[];
  mismatched: string[];
  optionalMissing: string[];
  totalBytes: number;
  manifest: AssetManifest | null;
  error: string | null;
  finishedAt: string;
}

function baseUrl(): string {
  const base = import.meta.env.BASE_URL ?? '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function manifestUrl(): string {
  return `${baseUrl()}asset-manifest.json`;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function fetchManifest(): Promise<AssetManifest> {
  const res = await fetch(manifestUrl(), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`asset-manifest.json returned HTTP ${res.status}`);
  return (await res.json()) as AssetManifest;
}

/** Resolve a manifest URL (which is relative to the deployment root). */
function resolve(url: string): string {
  return new URL(url.replace(/^\.\//, ''), new URL(baseUrl(), location.href)).toString();
}

/** The offline package's caches, newest last, as one lookup. */
async function openPackageCache(): Promise<{ match(url: string, options?: CacheQueryOptions): Promise<Response | undefined> } | null> {
  if (typeof caches === 'undefined') return null;
  let names: string[];
  try {
    names = (await caches.keys()).filter((n) => n.startsWith('trafalgar-'));
  } catch {
    return null;
  }
  if (names.length === 0) return null;
  const opened = await Promise.all(names.map((n) => caches.open(n)));
  return {
    async match(url, options) {
      // Normally there is exactly one: the worker deletes its predecessors on
      // activation. During a changeover there can briefly be two, and a file
      // present in either really is on the device.
      for (const cache of opened) {
        const hit = await cache.match(url, options);
        if (hit) return hit;
      }
      return undefined;
    },
  };
}

export async function verifyOfflinePackage(
  onProgress?: (done: number, total: number) => void,
): Promise<VerificationResult> {
  const result: VerificationResult = {
    ok: false,
    checked: 0,
    verified: 0,
    missing: [],
    mismatched: [],
    optionalMissing: [],
    totalBytes: 0,
    manifest: null,
    error: null,
    finishedAt: new Date().toISOString(),
  };

  let manifest: AssetManifest;
  try {
    manifest = await fetchManifest();
  } catch (err) {
    result.error =
      err instanceof Error
        ? `The integrity manifest could not be read (${err.message}). This build may not have been deployed with its asset manifest.`
        : String(err);
    return result;
  }
  result.manifest = manifest;

  const entries = manifest.files.filter((f) => f.precache && f.sha256);
  const total = entries.length;
  let done = 0;

  /*
   * Read the offline package out of Cache Storage itself, never off the
   * network.
   *
   * A plain `fetch` — even with `cache: 'force-cache'` — falls through to the
   * network when the service worker has no entry for a file. The digest of the
   * downloaded copy then matches, and the check would report the package as
   * complete while the file it just verified is not actually stored on the
   * device. Only the cache can answer the question this screen asks: what will
   * be here when there is no signal?
   */
  const cache = await openPackageCache();
  if (!cache) {
    result.error =
      'This browser did not expose the offline cache, so what is stored on the device could not be inspected. Install the app to your Home Screen and try again.';
    return result;
  }

  for (const entry of entries) {
    done += 1;
    onProgress?.(done, total);
    result.checked += 1;
    try {
      const res = await cache.match(resolve(entry.url), { ignoreVary: true });
      if (!res?.ok) {
        (entry.optional ? result.optionalMissing : result.missing).push(entry.url);
        continue;
      }
      const buf = await res.arrayBuffer();
      result.totalBytes += buf.byteLength;
      /*
       * `globalThis.crypto`, not the bare `crypto` identifier: optional
       * chaining does not protect against an *undeclared* global, so
       * `crypto?.subtle` throws a ReferenceError wherever the global is absent
       * — which would be reported here as a missing file rather than as an
       * unavailable digest API.
       */
      const subtle = globalThis.crypto?.subtle;
      if (!subtle) {
        // Digest verification needs a secure context. Presence is still checked.
        result.verified += 1;
        continue;
      }
      const digest = toHex(await subtle.digest('SHA-256', buf));
      if (digest === entry.sha256) result.verified += 1;
      else result.mismatched.push(entry.url);
    } catch {
      (entry.optional ? result.optionalMissing : result.missing).push(entry.url);
    }
  }

  result.ok = result.missing.length === 0 && result.mismatched.length === 0 && result.verified > 0;
  result.finishedAt = new Date().toISOString();
  return result;
}

export interface StorageEstimate {
  usageBytes: number | null;
  quotaBytes: number | null;
  persisted: boolean | null;
  persistenceSupported: boolean;
}

export async function storageStatus(): Promise<StorageEstimate> {
  const supported = typeof navigator !== 'undefined' && !!navigator.storage;
  if (!supported) return { usageBytes: null, quotaBytes: null, persisted: null, persistenceSupported: false };
  const out: StorageEstimate = {
    usageBytes: null,
    quotaBytes: null,
    persisted: null,
    persistenceSupported: typeof navigator.storage.persist === 'function',
  };
  if (typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      out.usageBytes = est.usage ?? null;
      out.quotaBytes = est.quota ?? null;
    } catch {
      // Some browsers refuse; the display simply says "not reported".
    }
  }
  if (typeof navigator.storage.persisted === 'function') {
    try {
      out.persisted = await navigator.storage.persisted();
    } catch {
      out.persisted = null;
    }
  }
  return out;
}

/** Ask the browser to keep the offline package. Safe to call when unsupported. */
export async function requestPersistence(): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') {
    return null;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null) return 'not reported';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
