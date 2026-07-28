#!/usr/bin/env node
/**
 * Draws the link-preview image — the picture Facebook, WhatsApp, Slack, iMessage
 * and the rest show when the address is shared.
 *
 * It is rendered from the application's own palette and its own reconstructed
 * data: the fleets in this picture are the real 12:10 keyframes, drawn with the
 * same original artwork the chart uses. Nothing here comes from anywhere else.
 *
 * Run it with `npm run build:og`. The result is committed, so an ordinary build
 * needs neither a browser nor this script; regenerate it when the artwork or
 * the reconstruction changes.
 *
 *   1200 × 630 is the size Facebook asks for, and the one everything else
 *   crops from sensibly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'og-image.png');
const WIDTH = 1200;
const HEIGHT = 630;
const AT = Date.parse('1805-10-21T12:10:00Z');

const tracks = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/processed/tracks.json'), 'utf8'));
const ships = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/processed/ships.json'), 'utf8'));
const geography = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/processed/geography.geojson'), 'utf8'));

const nationOf = new Map(ships.ships.map((s) => [s.id, s.nationAtBattle]));
const NATION_COLOUR = { British: '#e4453a', French: '#3f7fd8', Spanish: '#f0c419' };

/** Linear interpolation along a track, matching the runtime's own. */
function positionAt(track, ms) {
  const kf = track.keyframes;
  if (kf.length === 0) return null;
  if (ms <= kf[0].timeMs) return kf[0];
  if (ms >= kf[kf.length - 1].timeMs) return kf[kf.length - 1];
  for (let i = 0; i < kf.length - 1; i += 1) {
    if (ms <= kf[i + 1].timeMs) {
      const a = kf[i];
      const b = kf[i + 1];
      const f = (ms - a.timeMs) / (b.timeMs - a.timeMs);
      const turn = ((((b.headingDeg - a.headingDeg) % 360) + 540) % 360) - 180;
      return {
        lat: a.lat + (b.lat - a.lat) * f,
        lon: a.lon + (b.lon - a.lon) * f,
        headingDeg: a.headingDeg + turn * f,
      };
    }
  }
  return kf[kf.length - 1];
}

const vessels = tracks.tracks
  .map((t) => ({ id: t.shipId, pos: positionAt(t, AT) }))
  .filter((v) => v.pos)
  .map((v) => ({ ...v, colour: NATION_COLOUR[nationOf.get(v.id)] ?? '#e8dcc0' }));

const land = geography.features.filter((f) => f.properties.kind === 'land');

// A local projection, as in the app: metres east and north of the theatre.
const R = 6371008.8;
const rad = Math.PI / 180;
const REF = { lat: 36.285, lon: -6.305 };
const project = (lon, lat) => ({
  x: (lon - REF.lon) * rad * R * Math.cos(REF.lat * rad),
  y: (lat - REF.lat) * rad * R,
});

const points = vessels.map((v) => project(v.pos.lon, v.pos.lat));
const minX = Math.min(...points.map((p) => p.x));
const maxX = Math.max(...points.map((p) => p.x));
const minY = Math.min(...points.map((p) => p.y));
const maxY = Math.max(...points.map((p) => p.y));
// The fleets sit in the right-hand two-thirds; the title has the left.
const padX = (maxX - minX) * 0.25;
const padY = (maxY - minY) * 0.3;
const scale = Math.min((WIDTH * 0.62) / (maxX - minX + padX * 2), (HEIGHT * 0.9) / (maxY - minY + padY * 2));
const cx = (minX + maxX) / 2;
const cy = (minY + maxY) / 2;
const toScreen = (world) => ({
  x: WIDTH * 0.63 + (world.x - cx) * scale,
  y: HEIGHT / 2 - (world.y - cy) * scale,
});

const hulls = vessels
  .map((v) => {
    const s = toScreen(project(v.pos.lon, v.pos.lat));
    return `<g transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${v.pos.headingDeg.toFixed(1)})">
      <path d="M0,-11 L3.4,-4 L3.4,7 L0,11 L-3.4,7 L-3.4,-4 Z" fill="${v.colour}" stroke="#07161c" stroke-width="0.7"/>
    </g>`;
  })
  .join('\n');

const coast = land
  .map((f) =>
    f.geometry.coordinates
      .map((polygon) => {
        const ring = polygon[0] ?? [];
        const d = ring
          .map((c, i) => {
            const s = toScreen(project(c[0], c[1]));
            return `${i === 0 ? 'M' : 'L'}${s.x.toFixed(1)},${s.y.toFixed(1)}`;
          })
          .join(' ');
        return `<path d="${d} Z" fill="#c8b58a" opacity="0.85"/>`;
      })
      .join('\n'),
  )
  .join('\n');

const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden;
    font-family: Georgia, 'Times New Roman', serif; color: #e9dcbe;
    background: radial-gradient(ellipse at 72% 45%, #1a3d4c, #0a1a21 78%); }
  .frame { position: absolute; inset: 0; }
  .rule { position: absolute; inset: 18px; border: 1px solid rgba(201,162,74,0.45); border-radius: 6px; }
  .copy { position: absolute; left: 66px; top: 50%; transform: translateY(-50%); width: 430px; }
  .eyebrow { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; font-size: 19px; letter-spacing: 0.22em;
    text-transform: uppercase; color: #c9a24a; margin-bottom: 18px; }
  h1 { font-size: 74px; line-height: 0.98; color: #e8dcc0; letter-spacing: -0.01em; }
  .sub { font-size: 25px; letter-spacing: 0.3em; text-transform: uppercase; color: #c9a24a; margin-top: 16px; }
  .lede { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; font-size: 19px; line-height: 1.5;
    color: #9db3ba; margin-top: 26px; }
  svg { position: absolute; inset: 0; }
</style></head><body>
  <div class="frame">
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
      <g opacity="0.5">${coast}</g>
      ${hulls}
    </svg>
  </div>
  <div class="rule"></div>
  <div class="copy">
    <p class="eyebrow">21 October 1805</p>
    <h1>Trafalgar 1805</h1>
    <p class="sub">Live Battle Map</p>
    <p class="lede">An animated, sourced reconstruction of the battle — with your own position on the same chart.
      Works entirely offline.</p>
  </div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await page.screenshot({ path: OUT });
await browser.close();

const bytes = fs.statSync(OUT).size;
console.log(`  wrote public/og-image.png (${WIDTH}×${HEIGHT}, ${(bytes / 1024).toFixed(1)} kB)`);
console.log(`  ${vessels.length} vessels drawn from the 12:10 reconstruction`);
