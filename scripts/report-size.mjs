#!/usr/bin/env node
/** npm run size — package size breakdown from the integrity manifest. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(ROOT, 'dist', 'asset-manifest.json');
if (!fs.existsSync(manifestPath)) {
  console.error('No dist/asset-manifest.json. Run "npm run build" first.');
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;

const groups = new Map();
for (const f of manifest.files) {
  const key = f.url.startsWith('./ship-images/')
    ? 'ship artwork'
    : f.url.startsWith('./data/')
    ? 'historical data'
    : f.url.startsWith('./assets/')
      ? 'application code'
      : f.url.startsWith('./icons/')
        ? 'icons'
        : 'shell';
  groups.set(key, (groups.get(key) ?? 0) + f.bytes);
}

console.log(`Trafalgar 1805 — package size (version ${manifest.version}, data ${manifest.dataVersion})\n`);
for (const [name, bytes] of [...groups].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${name.padEnd(18)} ${mb(bytes).padStart(9)}`);
}
console.log(`  ${'—'.repeat(28)}`);
console.log(`  ${'core'.padEnd(18)} ${mb(manifest.sizes.coreBytes).padStart(9)}  budget ${mb(manifest.sizes.coreBudgetBytes)}`);
console.log(`  ${'total'.padEnd(18)} ${mb(manifest.sizes.totalBytes).padStart(9)}  budget ${mb(manifest.sizes.totalBudgetBytes)}`);

console.log('\nLargest files');
for (const f of [...manifest.files].sort((a, b) => b.bytes - a.bytes).slice(0, 12)) {
  console.log(`  ${kb(f.bytes).padStart(10)}  ${f.url}`);
}
