#!/usr/bin/env node
/**
 * npm run verify:offline
 *
 * A headless check that a freshly built `dist/` really is a self-contained
 * offline package. It does not need a browser: it reads the build output and
 * asserts the properties that make offline operation possible.
 *
 *   1. Every mandatory file exists and matches the SHA-256 digest in the
 *      integrity manifest.
 *   2. The service worker carries an injected manifest, not the placeholder.
 *   3. Every asset the service worker will precache actually exists on disk.
 *   4. The built HTML, CSS and JavaScript contain no reference to an external
 *      origin — no CDN script, stylesheet, font, map tile or image.
 *   5. The web app manifest is present, valid, and every icon it names exists.
 *   6. The complete historical dataset is present in dist/data/.
 *   7. The package is inside its documented size budget.
 *
 * Exits non-zero on any failure.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

const CORE_BUDGET_BYTES = 30 * 1024 * 1024;
const TOTAL_BUDGET_BYTES = 75 * 1024 * 1024;

const failures = [];
const notes = [];
let checks = 0;

function check(name, ok, detail = '') {
  checks += 1;
  if (ok) {
    console.log(`  ok    ${name}`);
  } else {
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
    failures.push(`${name}${detail ? `: ${detail}` : ''}`);
  }
}

if (!fs.existsSync(DIST)) {
  console.error('dist/ does not exist. Run "npm run build" first.');
  process.exit(1);
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const rel = (p) => path.relative(DIST, p);

/* 1 ------------------------------------------------------------------ */
console.log('\nIntegrity manifest');
const manifestPath = path.join(DIST, 'asset-manifest.json');
check('asset-manifest.json exists', fs.existsSync(manifestPath));
if (!fs.existsSync(manifestPath)) {
  console.error('\nCannot continue without the integrity manifest.');
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
check('manifest declares SHA-256', manifest.algorithm === 'SHA-256');
check('manifest declares an application version', /^\d+\.\d+\.\d+$/.test(manifest.version ?? ''));
check('manifest declares a historical data version', /^\d+\.\d+\.\d+$/.test(manifest.dataVersion ?? ''));
check('manifest records a build timestamp', Boolean(Date.parse(manifest.builtAt ?? '')));
const shipImageFiles = manifest.files.filter((entry) => entry.url.startsWith('./ship-images/'));
check(
  'all 12 ship depictions have a thumbnail and panel image',
  shipImageFiles.length === 24 &&
    shipImageFiles.filter((entry) => entry.url.endsWith('-thumb.jpg')).length === 12 &&
    shipImageFiles.filter((entry) => entry.url.endsWith('-panel.jpg')).length === 12,
  `found ${shipImageFiles.length} files`,
);

let verified = 0;
let missing = 0;
let mismatched = 0;
for (const entry of manifest.files) {
  const file = path.join(DIST, entry.url.replace(/^\.\//, ''));
  if (!fs.existsSync(file)) {
    missing += 1;
    failures.push(`manifest lists a file that does not exist: ${entry.url}`);
    continue;
  }
  const buf = fs.readFileSync(file);
  if (buf.length !== entry.bytes) {
    mismatched += 1;
    failures.push(`size mismatch for ${entry.url}: manifest ${entry.bytes}, actual ${buf.length}`);
    continue;
  }
  if (entry.sha256 && sha256(buf) !== entry.sha256) {
    mismatched += 1;
    failures.push(`digest mismatch for ${entry.url}`);
    continue;
  }
  verified += 1;
}
checks += 1;
console.log(`  ${missing + mismatched === 0 ? 'ok   ' : 'FAIL '} ${verified} of ${manifest.files.length} files verified against their digests`);
if (missing + mismatched > 0) failures.push(`${missing} missing, ${mismatched} corrupt`);

/* 2 ------------------------------------------------------------------ */
console.log('\nService worker');
const swPath = path.join(DIST, 'sw.js');
check('sw.js exists', fs.existsSync(swPath));
const sw = fs.existsSync(swPath) ? fs.readFileSync(swPath, 'utf8') : '';
check('the build manifest was injected into sw.js', !sw.includes("version: 'dev'") && sw.includes('__BUILD_MANIFEST__ = {'));
check('the service worker verifies digests during install', sw.includes("crypto.subtle.digest('SHA-256'"));
check('a failed install discards the partial cache', sw.includes('caches.delete(CACHE_NAME)'));
check(
  'each build gets its own cache, so an install never writes into the live one',
  /const CACHE_NAME = `trafalgar-\$\{MANIFEST\.version\}-\$\{MANIFEST\.buildId\}`/.test(sw) &&
    /"buildId":"[0-9a-f]{12}"/.test(sw),
);
check('obsolete caches are removed only on activate', sw.includes("addEventListener('activate'"));

let injected = null;
const injectedMatch = /self\.__BUILD_MANIFEST__ = (\{[\s\S]*?\});/.exec(sw);
if (injectedMatch) {
  try {
    injected = JSON.parse(injectedMatch[1]);
  } catch {
    failures.push('the injected service-worker manifest is not valid JSON');
  }
}
check('the injected manifest parses', injected !== null);
if (injected) {
  let swMissing = 0;
  for (const entry of injected.files) {
    if (!fs.existsSync(path.join(DIST, entry.url.replace(/^\.\//, '')))) swMissing += 1;
  }
  check('every file the worker will precache exists on disk', swMissing === 0, `${swMissing} missing`);
  check('the worker does not try to precache itself', !injected.files.some((f) => f.url.endsWith('sw.js')));
  check(
    'the worker precaches the historical dataset',
    ['ships.json', 'timeline.json', 'tracks.json', 'dispatches.json', 'sources.json', 'geography.geojson'].every(
      (n) => injected.files.some((f) => f.url.endsWith(n)),
    ),
  );
  check(
    'the worker precaches every ship depiction',
    shipImageFiles.every((image) => injected.files.some((entry) => entry.url === image.url)),
  );
  notes.push(`the service worker will precache ${injected.files.length} files`);
}

/* 3 ------------------------------------------------------------------ */
console.log('\nNo runtime network dependencies');
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
const textFiles = walk(DIST).filter((p) => /\.(html|css|js|webmanifest)$/.test(p));
const EXTERNAL = /(https?:)?\/\/(?!localhost|127\.0\.0\.1)[a-z0-9.-]+\.[a-z]{2,}/gi;
/**
 * Documentation and attribution legitimately contain URLs — a credits screen
 * must link to the OpenStreetMap copyright page. What must not exist is a URL
 * the browser will actually *load*: a script src, a stylesheet href, a font
 * source, an image source or a fetch.
 */
const LOADING = /(?:src|href)\s*[=:]\s*["'`](https?:)?\/\/(?!localhost|127\.0\.0\.1)[^"'`]+|url\(\s*["']?(https?:)?\/\/[^)]+\)|(?:fetch|importScripts|import)\s*\(\s*["'`](https?:)?\/\/[^"'`]+/gi;
let loadingRefs = [];
for (const file of textFiles) {
  const text = fs.readFileSync(file, 'utf8');
  const hits = text.match(LOADING) ?? [];
  for (const hit of hits) loadingRefs.push(`${rel(file)}: ${hit.slice(0, 90)}`);
}
check('nothing in the build loads a resource from another origin', loadingRefs.length === 0, loadingRefs.slice(0, 5).join(' | '));

const informational = new Set();
for (const file of textFiles) {
  for (const m of fs.readFileSync(file, 'utf8').match(EXTERNAL) ?? []) informational.add(m);
}
notes.push(`${informational.size} distinct external URL(s) appear as text — attribution and citation links, none of them loaded`);

/* 4 ------------------------------------------------------------------ */
console.log('\nWeb app manifest');
const wmPath = path.join(DIST, 'manifest.webmanifest');
check('manifest.webmanifest exists', fs.existsSync(wmPath));
if (fs.existsSync(wmPath)) {
  const wm = JSON.parse(fs.readFileSync(wmPath, 'utf8'));
  check('it declares a name and a short name', Boolean(wm.name && wm.short_name));
  check('it declares standalone display', wm.display === 'standalone');
  check('it declares theme and background colours', Boolean(wm.theme_color && wm.background_color));
  check('it declares at least one maskable icon', (wm.icons ?? []).some((i) => String(i.purpose).includes('maskable')));
  check('it declares 192 and 512 pixel icons', ['192x192', '512x512'].every((s) => (wm.icons ?? []).some((i) => i.sizes === s)));
  const iconsMissing = (wm.icons ?? []).filter((i) => !fs.existsSync(path.join(DIST, i.src.replace(/^\.\//, ''))));
  check('every icon it names exists', iconsMissing.length === 0, iconsMissing.map((i) => i.src).join(', '));
  const apple = path.join(DIST, 'icons', 'apple-touch-icon.png');
  check('an apple-touch-icon is present', fs.existsSync(apple));
}

/* 5 ------------------------------------------------------------------ */
console.log('\nHistorical dataset');
const dataDir = path.join(DIST, 'data');
check('dist/data exists', fs.existsSync(dataDir));
if (fs.existsSync(dataDir)) {
  for (const name of ['ships.json', 'timeline.json', 'tracks.json', 'dispatches.json', 'sources.json', 'geography.geojson']) {
    check(`dist/data/${name} exists`, fs.existsSync(path.join(dataDir, name)));
  }
  const ships = JSON.parse(fs.readFileSync(path.join(dataDir, 'ships.json'), 'utf8'));
  const line = ships.ships.filter((s) => s.isShipOfTheLine);
  check('the shipped dataset holds 60 ships of the line', line.length === 60, `found ${line.length}`);
  check('27 British', line.filter((s) => s.nationAtBattle === 'British').length === 27);
  check('18 French', line.filter((s) => s.nationAtBattle === 'French').length === 18);
  check('15 Spanish', line.filter((s) => s.nationAtBattle === 'Spanish').length === 15);
  const geo = JSON.parse(fs.readFileSync(path.join(dataDir, 'geography.geojson'), 'utf8'));
  check('geographic data carries its licence and attribution', Boolean(geo.metadata?.license && geo.metadata?.attribution));
}

/* 6 ------------------------------------------------------------------ */
console.log('\nPackage size');
let coreBytes = 0;
let totalBytes = 0;
for (const entry of manifest.files) {
  totalBytes += entry.bytes;
  if (!entry.optional) coreBytes += entry.bytes;
}
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;
check(`core package within ${mb(CORE_BUDGET_BYTES)}`, coreBytes <= CORE_BUDGET_BYTES, mb(coreBytes));
check(`total package within ${mb(TOTAL_BUDGET_BYTES)}`, totalBytes <= TOTAL_BUDGET_BYTES, mb(totalBytes));
notes.push(`core ${mb(coreBytes)}, total ${mb(totalBytes)}`);

/* --------------------------------------------------------------------- */
console.log('\n─────────────────────────────────────────────');
for (const n of notes) console.log(`  note: ${n}`);
console.log(`${checks - failures.length} of ${checks} offline checks passed`);
if (failures.length > 0) {
  console.error(`\n${failures.length} failure(s):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log('The build is a complete, self-contained offline package.');
