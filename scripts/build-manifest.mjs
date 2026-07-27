#!/usr/bin/env node
/**
 * Post-build step.
 *
 *  1. Walks dist/ and records every file's path, byte size and SHA-256 digest.
 *  2. Writes dist/asset-manifest.json (the integrity manifest the app checks).
 *  3. Injects the manifest into dist/sw.js so the service worker can precache
 *     and verify without an extra round trip.
 *  4. Reports the package size and fails the build if the mandatory core
 *     exceeds its documented budget.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

/** Documented budgets, in bytes. */
export const CORE_BUDGET_BYTES = 30 * 1024 * 1024;
export const TOTAL_BUDGET_BYTES = 75 * 1024 * 1024;

/** Files that are optional and excluded from the "core" figure. */
const OPTIONAL_PATTERNS = [/^sounds\//];

const EXCLUDE = new Set(['asset-manifest.json']);

function walk(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(abs, rel));
    else out.push(rel);
  }
  return out;
}

function main() {
  if (!fs.existsSync(DIST)) {
    console.error('dist/ does not exist. Run "npm run build" first.');
    process.exit(1);
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const battle = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'curated', 'battle.json'), 'utf8'));

  const relPaths = walk(DIST).filter((p) => !EXCLUDE.has(p)).sort();
  const files = [];
  let coreBytes = 0;
  let totalBytes = 0;

  for (const rel of relPaths) {
    const abs = path.join(DIST, rel);
    const buf = fs.readFileSync(abs);
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const optional = OPTIONAL_PATTERNS.some((re) => re.test(rel));
    // sw.js is rewritten below, so its digest is recorded as null and it is
    // excluded from precaching (a service worker never caches itself).
    const isServiceWorker = rel === 'sw.js';
    totalBytes += buf.length;
    if (!optional) coreBytes += buf.length;
    files.push({
      url: `./${rel}`,
      bytes: buf.length,
      sha256: isServiceWorker ? null : sha256,
      optional,
      precache: !isServiceWorker,
    });
  }

  const precacheFiles = files.filter((f) => f.precache).map((f) => ({ url: f.url, sha256: f.sha256, bytes: f.bytes }));

  /*
   * A fingerprint of the package contents. The service worker's cache is named
   * with it so that two deployments sharing a package version can never share
   * a cache: an installing worker must never write into the cache the running
   * app is being served from. Derived from the file digests, so it is stable
   * across rebuilds of identical content and changes whenever anything ships.
   */
  const buildId = crypto
    .createHash('sha256')
    .update(precacheFiles.map((f) => `${f.url}:${f.sha256}`).sort().join('\n'))
    .digest('hex')
    .slice(0, 12);

  const manifest = {
    name: 'Trafalgar 1805: Live Battle Map',
    version: pkg.version,
    buildId,
    dataVersion: battle.dataVersion,
    builtAt: new Date().toISOString(),
    algorithm: 'SHA-256',
    counts: { total: files.length, precached: precacheFiles.length, optional: files.filter((f) => f.optional).length },
    sizes: { totalBytes, coreBytes, coreBudgetBytes: CORE_BUDGET_BYTES, totalBudgetBytes: TOTAL_BUDGET_BYTES },
    files,
  };

  fs.writeFileSync(path.join(DIST, 'asset-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const swPath = path.join(DIST, 'sw.js');
  const sw = fs.readFileSync(swPath, 'utf8');
  const injected = sw.replace(
    /self\.__BUILD_MANIFEST__ = self\.__BUILD_MANIFEST__ \|\| \{[\s\S]*?\};/,
    `self.__BUILD_MANIFEST__ = ${JSON.stringify({
      version: manifest.version,
      buildId: manifest.buildId,
      dataVersion: manifest.dataVersion,
      builtAt: manifest.builtAt,
      files: precacheFiles,
    })};`,
  );
  if (injected === sw) {
    console.error('Failed to inject the build manifest into dist/sw.js — the placeholder was not found.');
    process.exit(1);
  }
  fs.writeFileSync(swPath, injected);

  // Injecting the manifest changes sw.js, so its recorded size must be updated
  // to the post-injection byte count. Its digest stays null on purpose: a
  // service worker is never precached by itself, and the browser fetches it
  // through its own update mechanism rather than through the cache.
  const swEntry = manifest.files.find((f) => f.url === './sw.js');
  if (swEntry) {
    const before = swEntry.bytes;
    swEntry.bytes = Buffer.byteLength(injected);
    manifest.sizes.totalBytes += swEntry.bytes - before;
    if (!swEntry.optional) manifest.sizes.coreBytes += swEntry.bytes - before;
  }
  fs.writeFileSync(path.join(DIST, 'asset-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;
  console.log(`Asset manifest: ${files.length} files, core ${mb(coreBytes)}, total ${mb(totalBytes)}`);
  console.log(`  core budget  ${mb(CORE_BUDGET_BYTES)}  ${coreBytes <= CORE_BUDGET_BYTES ? 'OK' : 'EXCEEDED'}`);
  console.log(`  total budget ${mb(TOTAL_BUDGET_BYTES)} ${totalBytes <= TOTAL_BUDGET_BYTES ? 'OK' : 'EXCEEDED'}`);

  if (coreBytes > CORE_BUDGET_BYTES || totalBytes > TOTAL_BUDGET_BYTES) {
    console.error('Package size budget exceeded — failing the build.');
    process.exit(1);
  }
}

main();
