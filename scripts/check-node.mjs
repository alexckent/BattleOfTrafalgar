#!/usr/bin/env node
/**
 * Is this copy of Node.js new enough to build and test the project?
 *
 * The requirement lives in one place — `engines.node` in package.json — and
 * this reads it from there, so the answer can never drift from what npm itself
 * enforces. build.cmd and preview.cmd call it before they do anything, because
 * a clear sentence here is worth more than a wall of npm warnings later.
 *
 * Exits 0 when the running version satisfies the range, 1 when it does not.
 * It deliberately understands only the two forms the range actually uses —
 * `^X.Y.Z` and `>=X.Y.Z`, joined by `||` — rather than pulling in a semver
 * library for a check that has to work before anything is installed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { engines } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const range = engines?.node ?? '*';

const parse = (v) => v.replace(/^v/, '').split('.').map(Number);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const current = parse(process.versions.node);

/** One `^X.Y.Z` or `>=X.Y.Z` term. Anything else is treated as unsatisfiable. */
function satisfiesTerm(term) {
  const caret = /^\^(\d+)\.(\d+)\.(\d+)$/.exec(term);
  if (caret) {
    const floor = caret.slice(1).map(Number);
    // ^ on a released major means "this major, at or above this point".
    return current[0] === floor[0] && compare(current, floor) >= 0;
  }
  const atLeast = /^>=\s*(\d+)\.(\d+)\.(\d+)$/.exec(term);
  if (atLeast) return compare(current, atLeast.slice(1).map(Number)) >= 0;
  const atLeastMajor = /^>=\s*(\d+)$/.exec(term);
  if (atLeastMajor) return current[0] >= Number(atLeastMajor[1]);
  return false;
}

const ok = range === '*' || range.split('||').some((term) => satisfiesTerm(term.trim()));

if (ok) {
  console.log(`  Node.js v${process.versions.node} - supported.`);
  process.exit(0);
}

/*
 * Say what to install, not just what is wrong. The lowest floor in the range is
 * the least disruptive upgrade, and for anyone without a reason to prefer an
 * older line the current LTS is the simpler answer.
 */
const floors = range
  .split('||')
  .map((t) => /(\d+)\.(\d+)\.(\d+)/.exec(t.trim()))
  .filter(Boolean)
  .map((m) => m.slice(1).map(Number))
  .sort(compare);
const nearest = floors.find((f) => f[0] === current[0]) ?? floors[floors.length - 1];

console.error(`  Node.js v${process.versions.node} is too old for this project.`);
console.error('');
console.error(`  It needs:  ${range}`);
console.error(`  You have:  v${process.versions.node}`);
console.error('');
console.error(`  Install v${nearest.join('.')} or later from https://nodejs.org/ — the LTS download on`);
console.error('  the front page is always new enough. Close this window afterwards, open a');
console.error('  new one so it picks up the new version, and run the script again.');
process.exit(1);
