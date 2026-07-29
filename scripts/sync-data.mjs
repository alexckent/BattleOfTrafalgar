#!/usr/bin/env node
/**
 * npm run sync:data
 *
 * Downloads every external source the project depends on, caches the raw
 * responses under data/raw/ and regenerates the machine-derived parts of
 * data/processed/.
 *
 * Sources
 *  - English Wikipedia, via the supported MediaWiki Action API (no HTML scraping)
 *  - Wikimedia Commons, via imageinfo (curated public-domain ship depictions)
 *  - Wikidata, via wbgetentities
 *  - OpenStreetMap, via the Overpass API (coastline + place nodes)
 *
 * The curated reconstruction (data/curated/*) is authored by hand from the
 * sources listed in SOURCES.md and is NOT overwritten by this script. This
 * script only refreshes machine-importable facts and the attribution records.
 *
 * The application never performs any of these requests at runtime.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchJson, politeFetch, USER_AGENT } from './lib/http.mjs';
import { extractOrderOfBattle, parseShipInfobox, plain } from './lib/parse-oob.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'data', 'raw');
const CURATED = path.join(ROOT, 'data', 'curated');
const PROCESSED = path.join(ROOT, 'data', 'processed');
const PUBLIC_SHIP_IMAGES = path.join(ROOT, 'public', 'ship-images');

const WIKI_API = 'https://en.wikipedia.org/w/api.php';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

const ARGS = new Set(process.argv.slice(2));
const OFFLINE = ARGS.has('--offline');
const IMAGES_ONLY = ARGS.has('--images-only');

const RETRIEVED = new Date().toISOString().slice(0, 10);

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  const kb = (fs.statSync(file).size / 1024).toFixed(1);
  console.log(`  wrote ${path.relative(ROOT, file)} (${kb} kB)`);
}

function readRaw(rel) {
  const file = path.join(RAW, rel);
  if (!fs.existsSync(file)) {
    throw new Error(`Missing raw cache ${rel}. Run "npm run sync:data" with network access.`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/* ------------------------------------------------------------------ */
/* Wikimedia Commons ship depictions                                  */
/* ------------------------------------------------------------------ */

async function fetchCommonsImageInfo(titles, width) {
  const query = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: String(width),
    titles: titles.join('|'),
  });
  return fetchJson(`${COMMONS_API}?${query}`, { label: `commons ship images ${width}px` });
}

async function downloadImage(url, file, label) {
  const response = await politeFetch(url, {
    label,
    headers: { Accept: 'image/*' },
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!/^image\//.test(response.headers.get('content-type') ?? '')) {
    throw new Error(`${label}: Commons did not return an image`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
  console.log(`  wrote ${path.relative(ROOT, file)} (${(bytes.length / 1024).toFixed(1)} kB)`);
}

function imageInfoByTitle(response) {
  return new Map(
    (response.query?.pages ?? [])
      .filter((page) => !page.missing && page.imageinfo?.[0])
      .map((page) => [page.title, { pageId: page.pageid, ...page.imageinfo[0] }]),
  );
}

async function syncShipImages() {
  const catalog = JSON.parse(fs.readFileSync(path.join(CURATED, 'ship-images.json'), 'utf8'));
  const titles = catalog.images.map((image) => image.fileTitle);
  const [thumbnailResponse, panelResponse] = await Promise.all([
    fetchCommonsImageInfo(titles, 320),
    fetchCommonsImageInfo(titles, 1200),
  ]);

  // Keep the unmodified API evidence as well as the small normalized record
  // consumed by the build. If Commons metadata changes, the exact response
  // behind the previous checked-in attribution remains reviewable.
  writeJson(path.join(RAW, 'wikimedia', 'ship-images-api.json'), {
    retrievedAt: RETRIEVED,
    api: COMMONS_API,
    thumbnailResponse,
    panelResponse,
  });

  const thumbnails = imageInfoByTitle(thumbnailResponse);
  const panels = imageInfoByTitle(panelResponse);
  const normalized = [];
  fs.mkdirSync(PUBLIC_SHIP_IMAGES, { recursive: true });

  for (const curated of catalog.images) {
    const thumbnail = thumbnails.get(curated.fileTitle);
    const panel = panels.get(curated.fileTitle);
    if (!thumbnail || !panel) throw new Error(`Commons file not found: ${curated.fileTitle}`);

    const metadata = panel.extmetadata ?? {};
    const licenseName = metadata.LicenseShortName?.value ?? '';
    const copyrighted = metadata.Copyrighted?.value ?? '';
    const rightsStatus =
      /public domain/i.test(licenseName) && /^false$/i.test(copyrighted)
        ? 'public-domain'
        : /^cc0/i.test(licenseName)
          ? 'cc0'
          : 'restricted';
    if (!catalog.policy.allowedRightsStatuses.includes(rightsStatus)) {
      throw new Error(
        `${curated.fileTitle} is ${licenseName || 'unlicensed'} (${copyrighted || 'copyright unknown'}), ` +
          `which is outside the curated media policy`,
      );
    }

    const thumbnailPath = `ship-images/${curated.shipId}-thumb.jpg`;
    const panelPath = `ship-images/${curated.shipId}-panel.jpg`;
    await downloadImage(
      thumbnail.thumburl ?? thumbnail.url,
      path.join(ROOT, 'public', thumbnailPath),
      `commons thumbnail ${curated.shipId}`,
    );
    await downloadImage(
      panel.thumburl ?? panel.url,
      path.join(ROOT, 'public', panelPath),
      `commons panel image ${curated.shipId}`,
    );

    normalized.push({
      shipId: curated.shipId,
      fileTitle: curated.fileTitle,
      pageId: panel.pageId,
      sourcePageUrl: panel.descriptionurl,
      originalFileUrl: panel.url,
      thumbnailPath,
      panelPath,
      thumbnailBytes: fs.statSync(path.join(ROOT, 'public', thumbnailPath)).size,
      panelBytes: fs.statSync(path.join(ROOT, 'public', panelPath)).size,
      mimeType: panel.mime,
      retrievedAt: RETRIEVED,
      project: 'commons.wikimedia.org',
      rightsStatus,
      licenseName,
      licenseUrl:
        metadata.LicenseUrl?.value ??
        (rightsStatus === 'cc0'
          ? 'https://creativecommons.org/publicdomain/zero/1.0/'
          : 'https://creativecommons.org/publicdomain/mark/1.0/'),
      attributionRequired: /^true$/i.test(metadata.AttributionRequired?.value ?? ''),
      commonsCreator: metadata.Artist?.value ?? null,
      commonsCreated: metadata.DateTimeOriginal?.value ?? null,
      rightsBasis: (metadata.Categories?.value ?? '')
        .split('|')
        .filter((category) => /^(PD-|CC-PD-Mark|CC0)/i.test(category)),
    });
  }

  const bundledBytes = normalized.reduce((sum, image) => sum + image.thumbnailBytes + image.panelBytes, 0);
  if (bundledBytes > catalog.policy.maximumBundledBytes) {
    throw new Error(
      `Ship depictions total ${(bundledBytes / 1024 / 1024).toFixed(2)} MB; ` +
        `the curated limit is ${(catalog.policy.maximumBundledBytes / 1024 / 1024).toFixed(2)} MB`,
    );
  }
  writeJson(path.join(RAW, 'wikimedia', 'ship-images.json'), {
    metadata: {
      retrievedAt: RETRIEVED,
      api: COMMONS_API,
      project: 'commons.wikimedia.org',
      count: normalized.length,
      bundledBytes,
    },
    images: normalized,
  });
}

/* ------------------------------------------------------------------ */
/* Wikipedia                                                           */
/* ------------------------------------------------------------------ */

async function fetchArticle(title) {
  const url =
    `${WIKI_API}?action=query&prop=revisions|pageprops&rvprop=content|ids|timestamp` +
    `&rvslots=main&titles=${encodeURIComponent(title)}&format=json&formatversion=2`;
  const data = await fetchJson(url, { label: `wikipedia:${title}` });
  const page = data.query.pages[0];
  if (page.missing) throw new Error(`Wikipedia page not found: ${title}`);
  const rev = page.revisions[0];
  return {
    title: page.title,
    pageId: page.pageid,
    revisionId: rev.revid,
    revisionTimestamp: rev.timestamp,
    wikidataId: page.pageprops?.wikibase_item ?? null,
    retrievedAt: RETRIEVED,
    project: 'en.wikipedia.org',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    permanentUrl: `https://en.wikipedia.org/w/index.php?oldid=${rev.revid}`,
    wikitext: rev.slots.main.content,
  };
}

/** Batched metadata + lead-section extract for many titles. */
async function fetchPageSummaries(titles) {
  /** @type {Record<string, any>} */
  const out = {};
  const batchSize = 20;
  for (let i = 0; i < titles.length; i += batchSize) {
    const batch = titles.slice(i, i + batchSize);
    const url =
      `${WIKI_API}?action=query&prop=extracts|pageprops|info&exintro=1&explaintext=1` +
      `&exlimit=20&inprop=url&redirects=1&titles=${encodeURIComponent(batch.join('|'))}` +
      `&format=json&formatversion=2`;
    const data = await fetchJson(url, { label: `wikipedia summaries ${i}` });
    const redirects = new Map((data.query.redirects ?? []).map((r) => [r.to, r.from]));
    for (const page of data.query.pages ?? []) {
      if (page.missing) continue;
      const key = redirects.get(page.title) ?? page.title;
      out[key] = {
        title: page.title,
        requestedTitle: key,
        pageId: page.pageid,
        revisionId: page.lastrevid,
        wikidataId: page.pageprops?.wikibase_item ?? null,
        extract: (page.extract ?? '').trim(),
        url: page.fullurl,
        retrievedAt: RETRIEVED,
        project: 'en.wikipedia.org',
        license: 'CC BY-SA 4.0',
      };
    }
    process.stdout.write(`  wikipedia summaries ${Math.min(i + batchSize, titles.length)}/${titles.length}\r`);
  }
  process.stdout.write('\n');
  return out;
}

/** Batched full wikitext for many titles, used only for infobox fields. */
async function fetchArticleTexts(titles) {
  /** @type {Record<string, {title: string, pageId: number, revisionId: number, wikitext: string}>} */
  const out = {};
  const batchSize = 10;
  for (let i = 0; i < titles.length; i += batchSize) {
    const batch = titles.slice(i, i + batchSize);
    const url =
      `${WIKI_API}?action=query&prop=revisions&rvprop=content|ids&rvslots=main&redirects=1` +
      `&titles=${encodeURIComponent(batch.join('|'))}&format=json&formatversion=2`;
    const data = await fetchJson(url, { label: `wikipedia articles ${i}` });
    const redirects = new Map((data.query.redirects ?? []).map((r) => [r.to, r.from]));
    for (const page of data.query.pages ?? []) {
      if (page.missing || !page.revisions) continue;
      const key = redirects.get(page.title) ?? page.title;
      out[key] = {
        title: page.title,
        pageId: page.pageid,
        revisionId: page.revisions[0].revid,
        wikitext: page.revisions[0].slots.main.content,
      };
    }
    process.stdout.write(`  wikipedia articles ${Math.min(i + batchSize, titles.length)}/${titles.length}\r`);
  }
  process.stdout.write('\n');
  return out;
}

/* ------------------------------------------------------------------ */
/* Wikidata                                                            */
/* ------------------------------------------------------------------ */

const WD_PROPS = {
  P571: 'inception',
  P289: 'vesselClass',
  P1071: 'locationOfCreation',
  P137: 'operator',
  P31: 'instanceOf',
};

async function fetchWikidata(ids) {
  /** @type {Record<string, any>} */
  const out = {};
  const batchSize = 40;
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    const url =
      `${WIKIDATA_API}?action=wbgetentities&ids=${batch.join('|')}` +
      `&props=claims|labels&languages=en|fr|es&format=json&formatversion=2`;
    const data = await fetchJson(url, { label: `wikidata ${i}` });
    for (const [id, entity] of Object.entries(data.entities ?? {})) {
      /** @type {Record<string, any>} */
      const claims = {};
      for (const [prop, name] of Object.entries(WD_PROPS)) {
        const values = (entity.claims?.[prop] ?? [])
          .map((c) => c.mainsnak?.datavalue?.value)
          .filter(Boolean);
        if (values.length) claims[name] = values;
      }
      out[id] = {
        id,
        label: entity.labels?.en?.value ?? null,
        labelFr: entity.labels?.fr?.value ?? null,
        labelEs: entity.labels?.es?.value ?? null,
        claims,
        retrievedAt: RETRIEVED,
        license: 'CC0 1.0',
        url: `https://www.wikidata.org/wiki/${id}`,
      };
    }
    process.stdout.write(`  wikidata ${Math.min(i + batchSize, unique.length)}/${unique.length}\r`);
  }
  process.stdout.write('\n');
  return out;
}

/* ------------------------------------------------------------------ */
/* OpenStreetMap / Overpass                                            */
/* ------------------------------------------------------------------ */

/** Theatre bounding box: southern Cádiz province and the offshore battle area. */
const BBOX = { south: 35.9, west: -7.3, north: 37.1, east: -5.6 };

async function fetchOverpass(query, label) {
  const res = await politeFetch(OVERPASS, {
    method: 'POST',
    label,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
    body: new URLSearchParams({ data: query }).toString(),
  });
  return res.json();
}

async function syncGeography() {
  const { south, west, north, east } = BBOX;
  const bbox = `${south},${west},${north},${east}`;
  console.log('- OpenStreetMap coastline (Overpass)');
  const coast = await fetchOverpass(
    `[out:json][timeout:120];way["natural"="coastline"](${bbox});out geom;`,
    'overpass coastline',
  );
  writeJson(path.join(RAW, 'osm', 'coastline.json'), coast);

  console.log('- OpenStreetMap place names (Overpass)');
  const places = await fetchOverpass(
    `[out:json][timeout:120];(` +
      `node["place"~"^(city|town|village)$"](${bbox});` +
      `node["natural"="cape"](${bbox});` +
      `node["man_made"="lighthouse"](${bbox});` +
      `);out body;`,
    'overpass places',
  );
  writeJson(path.join(RAW, 'osm', 'places.json'), places);
}

/** Douglas–Peucker simplification on lon/lat, tolerance in degrees. */
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const sqTol = tolerance * tolerance;
  const sqSegDist = (p, a, b) => {
    let x = a[0];
    let y = a[1];
    let dx = b[0] - x;
    let dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) {
        x = b[0];
        y = b[1];
      } else if (t > 0) {
        x += dx * t;
        y += dy * t;
      }
    }
    dx = p[0] - x;
    dy = p[1] - y;
    return dx * dx + dy * dy;
  };
  const markers = new Uint8Array(points.length);
  markers[0] = 1;
  markers[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxSq = 0;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const sq = sqSegDist(points[i], points[first], points[last]);
      if (sq > maxSq) {
        maxSq = sq;
        index = i;
      }
    }
    if (maxSq > sqTol && index > -1) {
      markers[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => markers[i]);
}

const round6 = (p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5];

/**
 * Stitch OSM coastline ways into continuous chains.
 *
 * OSM models a coastline as directed ways with *land on the left*. Closed
 * chains are islands; the single open chain crossing our bounding box is the
 * mainland shore, which we close along the inland (north-east) bbox edges to
 * obtain a land polygon. That polygon is what the runtime uses to fill land and
 * what `validate-data.mjs` uses for the "no vessel passes over land" check.
 */
function stitchCoastline(elements) {
  const ways = elements.filter((e) => e.type === 'way' && Array.isArray(e.geometry) && e.geometry.length > 1);
  const key = (p) => `${p.lon.toFixed(7)},${p.lat.toFixed(7)}`;
  const byStart = new Map();
  for (const w of ways) byStart.set(key(w.geometry[0]), w);
  const used = new Set();
  /** @type {{points: [number,number][], closed: boolean}[]} */
  const chains = [];
  for (const w of ways) {
    if (used.has(w.id)) continue;
    used.add(w.id);
    let points = w.geometry.map((g) => [g.lon, g.lat]);
    let cur = w;
    for (;;) {
      const next = byStart.get(key(cur.geometry[cur.geometry.length - 1]));
      if (!next || used.has(next.id)) break;
      used.add(next.id);
      points = points.concat(next.geometry.slice(1).map((g) => [g.lon, g.lat]));
      cur = next;
    }
    const first = points[0];
    const last = points[points.length - 1];
    const closed = Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9;
    chains.push({ points, closed });
  }

  // Join open chains whose endpoints nearly meet (ways clipped at the bbox edge).
  const open = chains.filter((c) => !c.closed);
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < open.length; i += 1) {
      for (let j = 0; j < open.length; j += 1) {
        if (i === j) continue;
        const a = open[i].points;
        const b = open[j].points;
        const gap = Math.hypot(a[a.length - 1][0] - b[0][0], a[a.length - 1][1] - b[0][1]);
        if (gap < 0.02) {
          open[i].points = a.concat(b);
          open.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  return { closed: chains.filter((c) => c.closed), open };
}

function buildLandPolygons(elements, bbox) {
  const { closed, open } = stitchCoastline(elements);
  const polygons = [];

  // Mainland: the longest open chain, closed along the inland bbox edges.
  open.sort((a, b) => b.points.length - a.points.length);
  const mainland = open[0];
  if (mainland) {
    const pts = simplify(mainland.points, 0.0006).map(round6);
    const start = pts[0];
    const end = pts[pts.length - 1];
    // The Atlantic shore runs NW→SE with land to the north-east.
    const ring = [
      ...pts,
      [bbox.east, end[1]],
      [bbox.east, bbox.north],
      [start[0], bbox.north],
      start,
    ];
    polygons.push([ring]);
  }
  for (const island of closed) {
    if (island.points.length < 8) continue;
    const ring = simplify(island.points, 0.0004).map(round6);
    if (ring.length < 4) continue;
    if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]);
    polygons.push([ring]);
  }
  return polygons;
}

function buildGeography() {
  console.log('- building processed geography');
  const coast = readRaw(path.join('osm', 'coastline.json'));
  const places = readRaw(path.join('osm', 'places.json'));

  const features = [];
  for (const el of coast.elements ?? []) {
    if (el.type !== 'way' || !el.geometry) continue;
    const pts = el.geometry.map((g) => [g.lon, g.lat]);
    const simplified = simplify(pts, 0.00035).map(round6);
    if (simplified.length < 2) continue;
    features.push({
      type: 'Feature',
      properties: { kind: 'coastline', osmId: `way/${el.id}` },
      geometry: { type: 'LineString', coordinates: simplified },
    });
  }

  const wanted = new Set(['Cádiz', 'Conil de la Frontera', 'Barbate', 'Chiclana de la Frontera',
    'Vejer de la Frontera', 'Rota', 'Sanlúcar de Barrameda', 'Tarifa', 'El Puerto de Santa María',
    'San Fernando', 'Zahara de los Atunes', 'Chipiona']);
  const placeFeatures = [];
  for (const el of places.elements ?? []) {
    const name = el.tags?.name;
    if (!name) continue;
    const isCape = el.tags?.natural === 'cape';
    const isTrafalgar = /trafalgar/i.test(name);
    if (!isTrafalgar && !wanted.has(name)) continue;
    placeFeatures.push({
      type: 'Feature',
      properties: {
        kind: isCape || isTrafalgar ? 'cape' : 'settlement',
        name,
        rank: name === 'Cádiz' ? 1 : isTrafalgar ? 1 : 2,
        osmId: `node/${el.id}`,
      },
      geometry: { type: 'Point', coordinates: round6([el.lon, el.lat]) },
    });
  }

  const landPolygons = buildLandPolygons(coast.elements ?? [], BBOX);
  const landFeature = {
    type: 'Feature',
    properties: { kind: 'land' },
    geometry: { type: 'MultiPolygon', coordinates: landPolygons },
  };

  const collection = {
    type: 'FeatureCollection',
    metadata: {
      title: 'Southern Cádiz province coastline and place names',
      source: 'OpenStreetMap contributors',
      sourceUrl: 'https://www.openstreetmap.org/copyright',
      license: 'Open Database License (ODbL) 1.0',
      licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
      attribution: '© OpenStreetMap contributors',
      retrievedAt: RETRIEVED,
      api: 'Overpass API (https://overpass-api.de/)',
      bbox: [BBOX.west, BBOX.south, BBOX.east, BBOX.north],
      simplification: 'Douglas–Peucker, tolerance 0.00035° (~30 m)',
      crs: 'WGS84 (EPSG:4326), lon/lat decimal degrees',
    },
    features: [landFeature, ...features, ...placeFeatures],
  };
  writeJson(path.join(PROCESSED, 'geography.geojson'), collection);
  console.log(`  land polygons: ${landPolygons.length}, coastline ways: ${features.length}, places: ${placeFeatures.length}`);
}

/* ------------------------------------------------------------------ */
/* Ship import                                                         */
/* ------------------------------------------------------------------ */

function buildShipImport() {
  console.log('- building processed Wikipedia ship import');
  const oob = readRaw(path.join('wikipedia', 'order-of-battle.json'));
  const summaries = readRaw(path.join('wikipedia', 'ship-summaries.json'));
  const wikidata = readRaw(path.join('wikidata', 'ships.json'));
  const articles = readRaw(path.join('wikipedia', 'ship-articles.json'));
  const rows = extractOrderOfBattle(oob.wikitext);

  const ships = rows.map((row) => {
    const summary = row.wikipediaTitle ? summaries[row.wikipediaTitle] : null;
    const wd = summary?.wikidataId ? wikidata[summary.wikidataId] : null;
    const inception = wd?.claims?.inception?.[0]?.time ?? null;
    const article = row.wikipediaTitle ? articles[row.wikipediaTitle] : null;
    const infobox = article ? parseShipInfobox(article.wikitext) : null;
    // Wikipedia disambiguates vessel articles by launch year, e.g.
    // "HMS Victory (1765)". Used only as a last-resort fallback and flagged.
    const titleYear = /\((1[5-9]\d{2})\)\s*$/.exec(row.wikipediaTitle ?? '');
    const launchYear =
      infobox?.launchYear ??
      (inception ? Number(String(inception).slice(1, 5)) : null) ??
      (titleYear ? Number(titleYear[1]) : null);
    const launchYearBasis = infobox?.launchYear
      ? 'wikipedia-infobox'
      : inception
        ? 'wikidata-P571'
        : titleYear
          ? 'wikipedia-article-title-disambiguator'
          : null;
    return {
      ...row,
      attribution: summary
        ? {
            title: summary.title,
            pageId: summary.pageId,
            revisionId: summary.revisionId,
            url: summary.url,
            retrievedAt: summary.retrievedAt,
            project: summary.project,
            license: summary.license,
          }
        : null,
      extract: summary?.extract ? plain(summary.extract).split('\n')[0] : null,
      infobox,
      launchYear,
      launchYearBasis,
      wikidata: wd
        ? {
            id: wd.id,
            url: wd.url,
            license: wd.license,
            launchYear: inception ? Number(String(inception).slice(1, 5)) : null,
            vesselClassIds: (wd.claims?.vesselClass ?? []).map((v) => v.id),
            locationOfCreationIds: (wd.claims?.locationOfCreation ?? []).map((v) => v.id),
          }
        : null,
    };
  });

  writeJson(path.join(PROCESSED, 'wikipedia-import.json'), {
    metadata: {
      generatedAt: RETRIEVED,
      generator: 'scripts/sync-data.mjs',
      sourceArticle: {
        title: oob.title,
        pageId: oob.pageId,
        revisionId: oob.revisionId,
        permanentUrl: oob.permanentUrl,
        retrievedAt: oob.retrievedAt,
        project: oob.project,
        license: oob.license,
        licenseUrl: oob.licenseUrl,
      },
      counts: {
        shipsOfTheLine: ships.filter((s) => !s.attached).length,
        british: ships.filter((s) => !s.attached && s.nation === 'British').length,
        french: ships.filter((s) => !s.attached && s.nation === 'French').length,
        spanish: ships.filter((s) => !s.attached && s.nation === 'Spanish').length,
        attached: ships.filter((s) => s.attached).length,
      },
    },
    ships,
  });
  console.log('  counts:', JSON.stringify(
    ships.reduce((acc, s) => {
      const k = `${s.nation}/${s.attached ? 'attached' : 'line'}`;
      acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {}),
  ));
}

/* ------------------------------------------------------------------ */

async function main() {
  console.log(`Trafalgar data sync (${OFFLINE ? 'offline rebuild' : IMAGES_ONLY ? 'ship images only' : 'network'})`);
  if (IMAGES_ONLY) {
    await syncShipImages();
    console.log('Done. Curated image choices are unchanged; run "npm run validate:data".');
    return;
  }
  if (!OFFLINE) {
    console.log('- Wikipedia: Battle of Trafalgar order of battle');
    const oob = await fetchArticle('Battle of Trafalgar order of battle');
    writeJson(path.join(RAW, 'wikipedia', 'order-of-battle.json'), oob);

    console.log('- Wikipedia: Battle of Trafalgar');
    const main = await fetchArticle('Battle of Trafalgar');
    writeJson(path.join(RAW, 'wikipedia', 'battle-of-trafalgar.json'), {
      ...main,
      wikitext: undefined, // only attribution metadata is needed
    });

    const rows = extractOrderOfBattle(oob.wikitext);
    const titles = [...new Set(rows.map((r) => r.wikipediaTitle).filter(Boolean))];
    console.log(`- Wikipedia: ${titles.length} vessel articles`);
    const summaries = await fetchPageSummaries(titles);
    writeJson(path.join(RAW, 'wikipedia', 'ship-summaries.json'), summaries);

    console.log(`- Wikipedia: full text of ${titles.length} vessel articles (infobox fields)`);
    const articles = await fetchArticleTexts(titles);
    writeJson(path.join(RAW, 'wikipedia', 'ship-articles.json'), articles);

    const wikidataIds = Object.values(summaries).map((s) => s.wikidataId);
    console.log(`- Wikidata: ${wikidataIds.filter(Boolean).length} entities`);
    const entities = await fetchWikidata(wikidataIds);
    writeJson(path.join(RAW, 'wikidata', 'ships.json'), entities);

    console.log('- Wikimedia Commons: curated public-domain ship depictions');
    await syncShipImages();

    await syncGeography();
  }

  buildShipImport();
  buildGeography();
  console.log('Done. Curated data in data/curated/ is unchanged; run "npm run validate:data".');
}

main().catch((err) => {
  console.error(`\nsync:data failed: ${err.message}`);
  process.exit(1);
});
