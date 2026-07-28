#!/usr/bin/env node
/**
 * Draws the application's icon, and every raster size derived from it.
 *
 * There were two faults with the icons this replaces. The first is that the
 * PNGs were not made from the SVG: they had lost the `N` and the `1805` the
 * vector mark carried, so the icon on a home screen was not the icon in the
 * repository. The second is that the mark itself — a compass star on a sea —
 * could have belonged to any chart application ever written. Nothing about it
 * said Trafalgar.
 *
 * The mark is now a three-decker under her yards, standing on into the allied
 * line — the two things this application is about, in the order they can be
 * read at icon size. The hull outlines are generated from the same parametric
 * stations `src/render/shipArt.ts` uses to draw the ships on the chart, so the
 * icon is a picture of this application's own artwork rather than a separate
 * drawing that happens to sit beside it.
 *
 * Run it with `npm run build:icons`. The results are committed, so an ordinary
 * build needs neither a browser nor this script; regenerate them when the mark
 * changes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = path.join(ROOT, 'public', 'icons');

/* The chart's own colours, from src/render/palette.ts. */
const INK = '#e8dcc0';
const BRASS = '#c9a24a';
const BRITISH = '#e4453a';
const FRENCH = '#3f7fd8';
const SPANISH = '#f0c419';

/**
 * The hull stations from `shipArt.ts`: fine entry forward, full midships,
 * square tuck aft, as half-breadths from the stern (t = 0) to the bow (t = 1).
 */
const STATIONS = [
  [0.0, 0.62],
  [0.08, 0.82],
  [0.2, 0.96],
  [0.38, 1.0],
  [0.55, 0.97],
  [0.72, 0.84],
  [0.86, 0.58],
  [0.95, 0.3],
  [1.0, 0.0],
];

/** A hull outline of the given length and beam, bow towards -y (up). */
function hullPath(lengthM, beamM) {
  const halfL = lengthM / 2;
  const halfB = beamM / 2;
  const pt = (t, w, sign) => `${(sign * w * halfB).toFixed(2)},${(halfL - t * lengthM).toFixed(2)}`;
  const starboard = STATIONS.map(([t, w]) => pt(t, w, 1));
  const port = [...STATIONS].reverse().map(([t, w]) => pt(t, w, -1));
  return `M${[...starboard, ...port].join(' L')} Z`;
}

/**
 * A ship: hull, three masts and their yards.
 *
 * The yards are what make a vessel read as square-rigged rather than as a
 * leaf, so they are crossed well outside the hull — a main yard was about
 * twice the ship's beam, which is the proportion used on the chart too.
 */
function ship({ x, y, angle, length, colour, scale = 1 }) {
  const beam = length * 0.27;
  // Mizzen, main, fore: along the keel, and the relative length of each yard.
  const masts = [
    { along: 0.24, span: 1.5 },
    { along: -0.02, span: 2.1 },
    { along: -0.28, span: 1.8 },
  ];
  const spars = masts
    .map(({ along, span }) => {
      const half = beam * span;
      const cy = along * length;
      return `<line x1="${-half.toFixed(2)}" y1="${cy.toFixed(2)}" x2="${half.toFixed(2)}" y2="${cy.toFixed(2)}"/>`;
    })
    .join('');
  const keel = `<line x1="0" y1="${(-length * 0.4).toFixed(2)}" x2="0" y2="${(length * 0.34).toFixed(2)}"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">
      <path d="${hullPath(length, beam)}" fill="${colour}" stroke="#08181f" stroke-opacity="0.75" stroke-width="${(length * 0.022).toFixed(2)}"/>
      <g stroke="${INK}" stroke-opacity="0.85" stroke-width="${(length * 0.028).toFixed(2)}" stroke-linecap="round">${spars}${keel}</g>
    </g>`;
}

/**
 * The mark.
 *
 * `inset` pulls the artwork in for the maskable variants, where a launcher may
 * crop anything outside the middle 80% into a circle or a squircle.
 */
function markup({ maskable }) {
  const inset = maskable ? 0.74 : 1;
  const lettering = maskable
    ? ''
    : `<g fill="${INK}" font-family="Georgia, 'Times New Roman', serif" text-anchor="middle">
        <text x="256" y="58" font-size="36" letter-spacing="6">N</text>
        <text x="256" y="482" font-size="30" letter-spacing="8" fill="${BRASS}">1805</text>
      </g>`;

  /*
   * The mark is one three-decker, seen from above as the chart itself draws
   * her, with the allied line she is bearing down on behind her.
   *
   * A full diagram of the breakthrough was tried first and abandoned: at 48
   * pixels on a home screen, nine hulls at two bearings are a smudge. One ship
   * large enough to show her yards is recognisable as a ship of the line at
   * any size, and the three hulls behind her are enough to say that she is
   * about to go through something.
   */
  const rad = (d) => (d * Math.PI) / 180;
  const LINE_DEG = 118;
  const along = { x: Math.sin(rad(LINE_DEG)), y: -Math.cos(rad(LINE_DEG)) };

  // The line she is going through: small, low-contrast, well behind her.
  const line = [
    { t: -1.35, nation: FRENCH },
    { t: -0.1, nation: SPANISH },
    { t: 1.2, nation: FRENCH },
  ]
    .map(({ t, nation }) =>
      ship({
        x: 256 + along.x * t * 108,
        y: 134 + along.y * t * 108,
        angle: LINE_DEG,
        length: 62,
        colour: nation,
      }),
    )
    .join('');

  // Victory herself, bow up and standing on into them.
  const columns = ship({ x: 256, y: 316, angle: 4, length: 210, colour: BRITISH });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Trafalgar 1805">
  <!--
    A flat sea rather than a gradient. The gradient looked marginally better and
    cost 130 kB per icon once rasterised, because a smooth ramp is the one thing
    PNG cannot compress; on a package that is meant to work offline in full,
    that is a poor trade for a 48-pixel square.
  -->
  <rect width="512" height="512" fill="#12313d"/>
  <circle cx="256" cy="256" r="248" fill="#0b1f28" opacity="0.55"/>
  <circle cx="256" cy="230" r="176" fill="#1a4152" opacity="0.5"/>
  <g fill="none" stroke="${BRASS}" stroke-opacity="0.22" stroke-width="2">
    <circle cx="256" cy="256" r="196"/>
    <circle cx="256" cy="256" r="150"/>
    <path d="M256 60 V452 M60 256 H452"/>
  </g>
  <g transform="translate(256 256) scale(${inset}) translate(-256 -256)">
    ${line}
    ${columns}
  </g>
  ${lettering}
</svg>
`;
}

const SVG = markup({ maskable: false });
const MASKABLE_SVG = markup({ maskable: true });

fs.writeFileSync(path.join(ICONS, 'icon.svg'), SVG);

const OUTPUTS = [
  { file: 'icon-192.png', size: 192, svg: SVG },
  { file: 'icon-512.png', size: 512, svg: SVG },
  { file: 'maskable-192.png', size: 192, svg: MASKABLE_SVG },
  { file: 'maskable-512.png', size: 512, svg: MASKABLE_SVG },
  { file: 'apple-touch-icon.png', size: 180, svg: SVG },
];

/*
 * Playwright's own download is used when it is there. A machine that already
 * has a Chromium — a CI image, or a sandbox that ships one — can point at it
 * with CHROMIUM_PATH rather than fetching a second copy.
 */
const executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  for (const { file, size, svg } of OUTPUTS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<!doctype html><html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
    );
    await page.screenshot({ path: path.join(ICONS, file), omitBackground: false });
    await page.close();
    const bytes = fs.statSync(path.join(ICONS, file)).size;
    console.log(`  wrote public/icons/${file} (${size}×${size}, ${(bytes / 1024).toFixed(1)} kB)`);
  }
} finally {
  await browser.close();
}
console.log('  wrote public/icons/icon.svg');
