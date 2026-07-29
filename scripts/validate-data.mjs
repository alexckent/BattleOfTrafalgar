#!/usr/bin/env node
/**
 * npm run validate:data
 *
 * Rebuilds the processed dataset from the curated sources and then validates it
 * against formal JSON Schemas and against a set of historical and physical
 * invariants. Any critical failure exits non-zero, which fails the production
 * build and the CI workflow.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { distanceM, pointInMultiPolygon } from './lib/geo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CURATED = path.join(ROOT, 'data', 'curated');
const PROCESSED = path.join(ROOT, 'data', 'processed');
const SCHEMA = path.join(ROOT, 'data', 'schema');
const PUBLIC = path.join(ROOT, 'public');

const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const errors = [];
const warnings = [];
const checks = [];

function check(name, condition, detail = '') {
  checks.push({ name, ok: Boolean(condition) });
  if (!condition) errors.push(`${name}${detail ? `: ${detail}` : ''}`);
}
function warn(name, condition, detail = '') {
  if (!condition) warnings.push(`${name}${detail ? `: ${detail}` : ''}`);
}

/* Rebuild first, so the processed data can never drift from the curated data. */
console.log('Rebuilding processed data from curated sources…');
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-data.mjs')], { stdio: 'inherit' });

const ships = read(path.join(PROCESSED, 'ships.json'));
const timeline = read(path.join(PROCESSED, 'timeline.json'));
const tracks = read(path.join(PROCESSED, 'tracks.json'));
const dispatches = read(path.join(PROCESSED, 'dispatches.json'));
const sources = read(path.join(PROCESSED, 'sources.json'));
const geography = read(path.join(PROCESSED, 'geography.geojson'));

/* ------------------------------------------------------------------ */
/* 1. Schema validation                                                */
/* ------------------------------------------------------------------ */

console.log('\nSchema validation');
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

const schemaFiles = {
  'ships.schema.json': ships,
  'battle.schema.json': timeline,
  'event.schema.json': { events: timeline.events },
  'tracks.schema.json': tracks,
  'dispatch.schema.json': dispatches,
  'source.schema.json': sources,
};

for (const [file, data] of Object.entries(schemaFiles)) {
  const schemaPath = path.join(SCHEMA, file);
  if (!fs.existsSync(schemaPath)) {
    errors.push(`Missing schema ${file}`);
    continue;
  }
  const validate = ajv.compile(read(schemaPath));
  const ok = validate(data);
  check(`schema ${file}`, ok, ok ? '' : ajv.errorsText(validate.errors, { separator: '\n    ' }));
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${file}`);
}

/* ------------------------------------------------------------------ */
/* 2. Fleet composition                                                */
/* ------------------------------------------------------------------ */

console.log('\nFleet composition');
const line = ships.ships.filter((s) => s.isShipOfTheLine);
const byNation = (n) => line.filter((s) => s.nationAtBattle === n).length;
check('exactly 27 British ships of the line', byNation('British') === 27, `found ${byNation('British')}`);
check('exactly 18 French ships of the line', byNation('French') === 18, `found ${byNation('French')}`);
check('exactly 15 Spanish ships of the line', byNation('Spanish') === 15, `found ${byNation('Spanish')}`);
check('exactly 60 ships of the line in total', line.length === 60, `found ${line.length}`);
check(
  'the British fleet is not described as 27 vessels in total',
  ships.ships.filter((s) => s.nationAtBattle === 'British').length > 27,
  'support vessels are missing',
);
console.log(
  `  British ${byNation('British')} · French ${byNation('French')} · Spanish ${byNation('Spanish')} · total ${line.length}`,
);
console.log(`  support vessels: ${ships.ships.length - line.length}`);
const ids = new Set(ships.ships.map((s) => s.id));

/* ------------------------------------------------------------------ */
/* 2a. Curated ship depictions                                         */
/* ------------------------------------------------------------------ */

console.log('\nShip depictions');
const imageCatalog = read(path.join(CURATED, 'ship-images.json'));
const imageImport = read(path.join(ROOT, 'data', 'raw', 'wikimedia', 'ship-images.json'));
const depictedShips = ships.ships.filter((ship) => ship.depiction);
const depictedIds = new Set(depictedShips.map((ship) => ship.id));
const catalogIds = new Set(imageCatalog.images.map((image) => image.shipId));
const importedIds = new Set(imageImport.images.map((image) => image.shipId));
check('exactly 12 historically reviewed ship depictions are bundled', depictedShips.length === 12, `found ${depictedShips.length}`);
check('every curated depiction has a unique ship id', catalogIds.size === imageCatalog.images.length);
check('every Commons import has a unique ship id', importedIds.size === imageImport.images.length);
check(
  'every curated depiction names a real ship',
  imageCatalog.images.every((image) => ids.has(image.shipId)),
  imageCatalog.images.filter((image) => !ids.has(image.shipId)).map((image) => image.shipId).join(', '),
);
check(
  'processed, curated and imported depiction sets agree',
  [...catalogIds].every((id) => depictedIds.has(id) && importedIds.has(id)) &&
    depictedIds.size === catalogIds.size &&
    importedIds.size === catalogIds.size,
);
check(
  'every bundled depiction is public domain or CC0',
  depictedShips.every((ship) => ['public-domain', 'cc0'].includes(ship.depiction.rightsStatus)),
);
check(
  'every depiction has complete claim-level provenance',
  depictedShips.every(
    (ship) =>
      ship.depiction.title &&
      ship.depiction.creator &&
      ship.depiction.created &&
      ship.depiction.historicalNote &&
      ship.depiction.fileTitle.startsWith('File:') &&
      ship.depiction.sourcePageUrl.startsWith('https://commons.wikimedia.org/') &&
      ship.depiction.licenseUrl &&
      ship.depiction.retrievedAt,
  ),
);
check(
  'ship artwork paths are local rather than runtime network dependencies',
  depictedShips.every(
    (ship) =>
      !/^(?:https?:)?\/\//.test(ship.depiction.thumbnailPath) &&
      !/^(?:https?:)?\/\//.test(ship.depiction.panelPath) &&
      !ship.depiction.thumbnailPath.includes('..') &&
      !ship.depiction.panelPath.includes('..'),
  ),
);
const imagePaths = depictedShips.flatMap((ship) => [ship.depiction.thumbnailPath, ship.depiction.panelPath]);
check('every ship artwork path is unique', new Set(imagePaths).size === imagePaths.length);
const missingImages = imagePaths.filter((file) => !fs.existsSync(path.join(PUBLIC, file)));
check('every ship artwork file exists locally', missingImages.length === 0, missingImages.join(', '));
const bundledImageBytes = imagePaths.reduce(
  (sum, file) => sum + (fs.existsSync(path.join(PUBLIC, file)) ? fs.statSync(path.join(PUBLIC, file)).size : 0),
  0,
);
check(
  'bundled ship artwork remains inside its 8 MB budget',
  bundledImageBytes <= imageCatalog.policy.maximumBundledBytes,
  `${(bundledImageBytes / 1024 / 1024).toFixed(2)} MB`,
);
console.log(`  ${depictedShips.length} ships · ${(bundledImageBytes / 1024 / 1024).toFixed(2)} MB · local and rights-checked`);

const byIdShip = new Map(ships.ships.map((s) => [s.id, s]));
check('every ship id is unique', ids.size === ships.ships.length);
check(
  'every ship has a nationality',
  ships.ships.every((s) => ['British', 'French', 'Spanish'].includes(s.nationAtBattle)),
);
check('every ship has at least one source', ships.ships.every((s) => s.sources.length > 0));
check(
  'every ship distinguishes its vessel category',
  ships.ships.every((s) => ['ship-of-the-line', 'frigate', 'brig', 'schooner', 'cutter', 'other'].includes(s.vesselCategory)),
);
check(
  'no modern owner is invented for a vessel that no longer exists',
  ships.ships.every((s) => s.presentDay.custodian === null || /extant|survive|preserved/i.test(s.presentDay.status)),
);

console.log('\nArmament');
/*
 * Nominal rating and mounted artillery are different data concepts, and the
 * difference is real history: Royal Navy ratings excluded supplementary
 * carronades before 1817, and Spanish totals may or may not include obuses,
 * pedreros and esmeriles. These checks make sure the distinction is actually
 * carried in the data rather than collapsed into one number.
 */
const ARMAMENT_CONFIDENCE = ['high', 'medium-to-high', 'medium', 'low', 'disputed', 'not-established'];
check('every ship of the line records an armament block', line.every((s) => s.armament !== null));
check(
  'every armament block separates the nominal rating from the mounted total',
  line.every((s) => typeof s.armament?.nominalGunCount === 'number' && typeof s.armament?.nominalCountBasis === 'string'),
);
check(
  'every armament configuration states its counting scope',
  line.every((s) =>
    (s.armament?.armamentConfigurations ?? []).every(
      (c) =>
        c.countingScope &&
        ['longGuns', 'carronades', 'obuses', 'pedreros', 'esmeriles'].every((k) => typeof c.countingScope[k] === 'boolean'),
    ),
  ),
);
check(
  'every armament configuration states its effective date and its relationship to the battle',
  line.every((s) => (s.armament?.armamentConfigurations ?? []).every((c) => c.effectiveDate && c.relationshipToBattle)),
);
check(
  'every armament configuration carries at least one source and a confidence rating',
  line.every((s) =>
    (s.armament?.armamentConfigurations ?? []).every(
      (c) => (c.sourceRefs ?? []).length > 0 && ARMAMENT_CONFIDENCE.includes(c.confidence),
    ),
  ),
);

// Where the batteries are itemised, they must add up to the stated total.
let armamentMismatches = [];
for (const s of line) {
  for (const c of s.armament?.armamentConfigurations ?? []) {
    if (!c.weapons || c.weapons.length === 0) continue;
    // A partial transcription is declared, not silently tolerated.
    if (c.itemisationComplete === false) continue;
    const sum = c.weapons.reduce((a, w) => a + w.quantity, 0);
    if (sum !== c.mountedArtilleryCount) {
      armamentMismatches.push(`${s.id} ${c.effectiveDate}: itemised ${sum}, stated ${c.mountedArtilleryCount}`);
    }
  }
}
check('itemised batteries add up to the stated mounted total', armamentMismatches.length === 0, armamentMismatches.join('; '));

// A total that is not itemised must say why, rather than being silently empty.
const unexplainedEmpty = line.filter((s) =>
  (s.armament?.armamentConfigurations ?? []).some(
    (c) => (c.weapons ?? []).length === 0 || c.itemisationComplete === false,
  ) && !s.armament?.researchNote,
);
check(
  'an armament total that is not fully itemised carries a research note explaining why',
  unexplainedEmpty.length === 0,
  unexplainedEmpty.map((s) => s.id).join(', '),
);

// The three French-service vessels with no dependable 1805 total must be
// marked explicitly, not left to look like ordinary established values.
const unestablished = line.filter((s) => s.armament?.mountedTotalEstablished === false).map((s) => s.id).sort();
check(
  'vessels with no dependable 1805 mounted total are explicitly marked',
  JSON.stringify(unestablished) === JSON.stringify(['fr-berwick', 'fr-intrepide', 'fr-swiftsure']),
  unestablished.join(', '),
);
check(
  'every explicitly unestablished vessel explains itself in a research note',
  line.filter((s) => s.armament?.mountedTotalEstablished === false).every((s) => (s.armament?.researchNote ?? '').length > 30),
);
check(
  'every ship of the line carries at least one dated mounted or alternative count',
  line.every((s) => s.gunsAlternatives.length > 0),
  `${line.filter((s) => s.gunsAlternatives.length > 0).length} of ${line.length}`,
);
check(
  'San Juan Nepomuceno records both the 92 and the 86 counting scopes',
  (() => {
    const s = byIdShip.get('es-san-juan-nepomuceno');
    const counts = new Set(s.gunsAlternatives.map((a) => a.guns));
    return counts.has(92) && counts.has(86);
  })(),
);
check(
  "Belleisle records both the specialist 86 and William James's 90",
  (() => {
    const counts = new Set(byIdShip.get('gb-belleisle').gunsAlternatives.map((a) => a.guns));
    return counts.has(86) && counts.has(90);
  })(),
);
console.log(
  `  ${line.filter((s) => s.gunsAlternatives.length > 0).length} of ${line.length} ships of the line carry a mounted or alternative count`,
);
console.log(`  explicitly unestablished: ${unestablished.join(', ') || 'none'}`);

/* ------------------------------------------------------------------ */
/* 3. Events                                                           */
/* ------------------------------------------------------------------ */

console.log('\nEvents and state transitions');
const events = timeline.events;
check(
  'timeline events are in chronological order',
  events.every((e, i) => i === 0 || e.timeMs >= events[i - 1].timeMs),
);
check(
  'every event ship reference exists',
  events.every((e) => e.ships.every((id) => ids.has(id))),
);
check(
  'every event effect ship reference exists',
  events.every((e) => e.effects.every((eff) => ids.has(eff.shipId))),
);
check('every event has at least one source', events.every((e) => e.sources.length > 0));
check(
  'every event has a confidence rating',
  events.every((e) => ['documented', 'high-confidence-reconstruction', 'approximate', 'disputed'].includes(e.confidence)),
);

// Replay the state machine and assert the historical invariants.
const state = new Map(ships.ships.map((s) => [s.id, { status: 'active', captures: 0, recaptures: 0, active: true, flag: 'own-colours', control: s.nationAtBattle, sunkAt: null, activeAt: timeline.metadata.startMs }]));
for (const e of events) {
  for (const eff of e.effects) {
    const s = state.get(eff.shipId);
    if (!s) continue;
    if (eff.status === 'sunk' || eff.status === 'exploded') {
      check(
        `${eff.shipId} cannot sink before it becomes active`,
        s.activeAt <= e.timeMs,
        `sunk at ${e.time}`,
      );
      s.sunkAt = e.timeMs;
    }
    if (eff.status === 'captured') {
      s.captures += 1;
      check(
        `${eff.shipId} is not captured twice without an intervening recapture`,
        s.captures - s.recaptures <= 1,
        `captured ${s.captures} times, recaptured ${s.recaptures}`,
      );
      s.control = eff.controlledBy ?? s.control;
      // The crucial distinction: capture must not silently imply a flag change.
      check(
        `${eff.shipId}: capture does not implicitly hoist the captor's ensign`,
        eff.flagState === undefined || eff.flagState !== 'captor-colours',
        'the effect set captor-colours in the same effect as the capture',
      );
    }
    if (eff.status === 'recaptured') s.recaptures += 1;
    if (eff.flagState) s.flag = eff.flagState;
    if (s.sunkAt !== null && e.timeMs > s.sunkAt && eff.status && eff.status !== 'sunk') {
      warnings.push(`${eff.shipId}: state change after sinking at ${e.time}`);
    }
  }
}

// Flag state and control must never be treated as the same field.
const strikeEvents = events.filter((e) => e.type === 'strike');
check(
  'every strike sets the flag to struck rather than to the captor colours',
  strikeEvents.every((e) => e.effects.some((eff) => eff.flagState === 'struck')),
);
check(
  'a capture effect and a flag effect are separate fields',
  events.every((e) =>
    e.effects.every((eff) => !(eff.status === 'captured' && eff.flagState === 'captor-colours')),
  ),
);

// Named checks required by the historical baseline.
const byId = new Map(events.map((e) => [e.id, e]));
const rs = byId.get('ev-rs-breaks-line');
const vic = byId.get('ev-victory-breaks-line');
check('Royal Sovereign breaks the line before Victory', rs && vic && rs.timeMs < vic.timeMs);
check('Nelson shot is present', byId.has('ev-nelson-shot'));
check("Nelson's death is present", byId.has('ev-nelson-dies'));
check('Bucentaure striking is present', byId.has('ev-bucentaure-strikes'));
check(
  "Bucentaure's surrender is not described as a fleet-wide surrender",
  !/fleet (has )?surrender/i.test(byId.get('ev-bucentaure-strikes')?.dispatch ?? ''),
);
check('the action continues past 16:00', events.some((e) => e.timeMs > Date.parse('1805-10-21T16:00:00Z')));
check("Achille's explosion is present", byId.has('ev-achille-explodes'));
check("Dumanoir's withdrawal is present", byId.has('ev-dumanoir-withdraws'));
const required = [
  'ev-first-light', 'ev-two-columns', 'ev-first-fire', 'ev-rs-breaks-line', 'ev-victory-breaks-line',
  'ev-nelson-shot', 'ev-bucentaure-strikes', 'ev-nelson-dies', 'ev-achille-explodes', 'ev-dumanoir-withdraws',
];
for (const id of required) check(`timeline marker ${id} exists`, byId.has(id));
check('every required marker is flagged as a timeline marker', required.every((id) => byId.get(id)?.marker));

/* ------------------------------------------------------------------ */
/* 4. Dispatches                                                       */
/* ------------------------------------------------------------------ */

console.log('\nDispatches');
check('every dispatch maps to an event', dispatches.dispatches.every((d) => byId.has(d.eventId)));
check(
  'every timeline marker has at least one dispatch',
  events.filter((e) => e.marker).every((e) => dispatches.dispatches.some((d) => d.eventId === e.id)),
);
check(
  'no dispatch invents a first-person quotation',
  dispatches.dispatches.every((d) => !/[“"][^”"]*\b(I|my|we)\b/.test(d.text) || d.quotation),
);
const longOnes = dispatches.dispatches.filter((d) => d.text.length > 320);
check('dispatches stay within the length budget', longOnes.length === 0, longOnes.map((d) => d.id).join(', '));
const overTweet = dispatches.dispatches.filter((d) => d.text.length > 280).length;
warn(
  'standard dispatches are around 280 characters or fewer',
  overTweet === 0,
  `${overTweet} dispatch(es) exceed 280 characters (hard limit is 320)`,
);
check(
  'every dispatch carries sources and a confidence rating',
  dispatches.dispatches.every((d) => d.sources.length > 0 && d.confidence),
);
check('dispatches are unique by id', new Set(dispatches.dispatches.map((d) => d.id)).size === dispatches.dispatches.length);

/* ------------------------------------------------------------------ */
/* 5. Tracks                                                           */
/* ------------------------------------------------------------------ */

console.log('\nTracks and physical plausibility');
/** Documented plausibility threshold for a ship of the line in light airs. */
const MAX_PLAUSIBLE_KN = 4.5;
const KN = 0.514444;
const land = geography.features.find((f) => f.properties.kind === 'land');

check('every simulated ship has position data', ships.ships.every((s) => tracks.tracks.some((t) => t.shipId === s.id)));
check('every track refers to an existing ship', tracks.tracks.every((t) => ids.has(t.shipId)));
check('every keyframe has a confidence rating', tracks.tracks.every((t) => t.keyframes.every((k) => k.confidence)));
check('every keyframe has at least one source', tracks.tracks.every((t) => t.keyframes.every((k) => k.sources.length > 0)));
check(
  'every keyframe has an uncertainty radius',
  tracks.tracks.every((t) => t.keyframes.every((k) => typeof k.uncertaintyRadiusM === 'number' && k.uncertaintyRadiusM > 0)),
);

let maxKn = 0;
let maxWhere = '';
let onLand = 0;
let landWhere = '';
for (const t of tracks.tracks) {
  let prev = null;
  for (const k of t.keyframes) {
    if (land && pointInMultiPolygon(k.lon, k.lat, land.geometry.coordinates)) {
      onLand += 1;
      if (!landWhere) landWhere = `${t.shipId} at ${k.t}`;
    }
    if (prev) {
      const d = distanceM(prev.lat, prev.lon, k.lat, k.lon);
      const dt = (k.timeMs - prev.timeMs) / 1000;
      const kn = dt > 0 ? d / dt / KN : 0;
      if (kn > maxKn) {
        maxKn = kn;
        maxWhere = `${t.shipId} ${prev.t}→${k.t}`;
      }
      check(
        `no impossible jump between keyframes (${t.shipId} ${prev.t}→${k.t})`,
        d < 6000,
        `${Math.round(d)} m`,
      );
    }
    prev = k;
  }
}
check(
  `speed between keyframes stays below the documented ${MAX_PLAUSIBLE_KN} kn threshold`,
  maxKn <= MAX_PLAUSIBLE_KN,
  `worst leg ${maxKn.toFixed(2)} kn at ${maxWhere}`,
);
check('no vessel passes over land', onLand === 0, landWhere);
console.log(`  fastest reconstructed leg: ${maxKn.toFixed(2)} kn (${maxWhere})`);

// The battle theatre must be offshore, west to north-west of Cape Trafalgar.
const cape = timeline.battle.geography.capeTrafalgar;
const cadiz = timeline.battle.geography.cadiz;
const centre = timeline.battle.geography.theatre.centre;
const bearing = ((Math.atan2(
  Math.sin(((centre.lon - cape.lon) * Math.PI) / 180) * Math.cos((centre.lat * Math.PI) / 180),
  Math.cos((cape.lat * Math.PI) / 180) * Math.sin((centre.lat * Math.PI) / 180) -
    Math.sin((cape.lat * Math.PI) / 180) * Math.cos((centre.lat * Math.PI) / 180) * Math.cos(((centre.lon - cape.lon) * Math.PI) / 180),
) * 180) / Math.PI + 360) % 360;
check(
  'the battle theatre lies west to north-west of Cape Trafalgar',
  bearing > 265 && bearing < 330,
  `bearing ${bearing.toFixed(0)}°`,
);
check('Cape Trafalgar is south-east of Cádiz', cape.lat < cadiz.lat && cape.lon > cadiz.lon);
check(
  'Cádiz and Cape Trafalgar are on the same coastline (within 60 km)',
  distanceM(cape.lat, cape.lon, cadiz.lat, cadiz.lon) < 60_000,
);
let outsideTheatre = 0;
for (const t of tracks.tracks) {
  for (const k of t.keyframes) {
    if (distanceM(centre.lat, centre.lon, k.lat, k.lon) > timeline.battle.geography.theatre.radiusKm * 1000) {
      outsideTheatre += 1;
    }
  }
}
check('every reconstructed position falls inside the declared theatre', outsideTheatre === 0, `${outsideTheatre} outside`);

/*
 * No two hulls in the same water.
 *
 * Two ships drawn on top of one another is not a reconstruction of anything, so
 * the position model parts them. The only exceptions are the pairs recorded as
 * physically in contact — fallen aboard one another, lashed together, or foul
 * in the rigging — which carry `locked` in the engagement data.
 */
const hullLengthOf = (ship) => {
  switch (ship.vesselCategory) {
    case 'ship-of-the-line':
      return 47 + ((ship.guns ?? 74) - 60) * 0.19;
    case 'frigate':
      return 43;
    case 'brig':
      return 27;
    case 'schooner':
      return 22;
    case 'cutter':
      return 18;
    default:
      return 25;
  }
};
const shipById = new Map(ships.ships.map((s) => [s.id, s]));
const lockedTogether = new Set();
for (const e of timeline.engagements) {
  if (e.locked) {
    lockedTogether.add(`${e.a}|${e.b}`);
    lockedTogether.add(`${e.b}|${e.a}`);
  }
}
let overlapping = 0;
let worstOverlap = '';
const keyframeTimes = tracks.tracks[0]?.keyframes.map((k) => k.t) ?? [];
for (const time of keyframeTimes) {
  const here = tracks.tracks
    .map((t) => ({ id: t.shipId, k: t.keyframes.find((k) => k.t === time) }))
    .filter((p) => p.k);
  for (let i = 0; i < here.length; i += 1) {
    for (let j = i + 1; j < here.length; j += 1) {
      const a = here[i];
      const b = here[j];
      if (lockedTogether.has(`${a.id}|${b.id}`)) continue;
      const need = (hullLengthOf(shipById.get(a.id)) + hullLengthOf(shipById.get(b.id))) / 2;
      const apart = distanceM(a.k.lat, a.k.lon, b.k.lat, b.k.lon);
      if (apart < need) {
        overlapping += 1;
        if (!worstOverlap) worstOverlap = `${a.id}/${b.id} at ${time}: ${Math.round(apart)} m, needs ${Math.round(need)} m`;
      }
    }
  }
}
check(
  'no two hulls overlap except pairs documented as locked together',
  overlapping === 0,
  overlapping ? `${overlapping} overlapping pairs; first ${worstOverlap}` : '',
);

/* ------------------------------------------------------------------ */
/* 6. Sources                                                          */
/* ------------------------------------------------------------------ */

/*
 * Evidence, engagement by engagement.
 *
 * All 81 pairings used to inherit one confidence and one source list from the
 * head of the file, so a pair named in Collingwood's despatch made exactly the
 * same claim as a pair carried only by a general narrative. Each pairing now
 * states its own, states where it got it, and states separately that the
 * minutes and the rate of fire are not evidence at all.
 */
/*
 * The dispatch and the chart must describe the same afternoon.
 *
 * An event that says two named ships are alongside — breaking the line, raking
 * a stern, opening fire — is a claim the reconstruction has to be able to
 * support at the moment it is made. Two have been caught disagreeing: the first
 * shots, announced eleven minutes before any gunfire was drawn, and Royal
 * Sovereign cutting the line, announced while the reconstruction had her 1.1 km
 * from the ship she was said to be raking. Both were visible on screen and
 * neither was visible to any check, so this is the check.
 */
console.log('\nDispatches against the reconstruction');
const CONTACT_LIMIT_M = 600;
/** The outside edge of aimed fire, matching `GUNNERY_LIMIT_M` in the renderer. */
const GUNNERY_LIMIT_M = 1200;
const trackOf = new Map(tracks.tracks.map((tr) => [tr.shipId, tr]));
function positionAt(shipId, ms) {
  const tr = trackOf.get(shipId);
  if (!tr) return null;
  const kf = tr.keyframes;
  if (kf.length === 0) return null;
  if (ms <= kf[0].timeMs) return kf[0];
  if (ms >= kf[kf.length - 1].timeMs) return kf[kf.length - 1];
  for (let i = 0; i < kf.length - 1; i += 1) {
    if (ms <= kf[i + 1].timeMs) {
      const a = kf[i];
      const b = kf[i + 1];
      const f = (ms - a.timeMs) / (b.timeMs - a.timeMs);
      return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
    }
  }
  return kf[kf.length - 1];
}

/*
 * Events whose text asserts a distance between two named ships, and what it
 * asserts. Listed explicitly rather than inferred from the prose: a machine
 * reading "passing under the stern of" is a worse idea than naming the handful
 * of events that say it.
 *
 * The two claims are not the same. Breaking the line means passing within a
 * ship's length of a stern; the first shots of the day were fired at long
 * range, as the lee column came down, and the reconstruction should *not* be
 * made to put those two hulls alongside at ten to twelve.
 */
const RANGE_CLAIMS = [
  { id: 'ev-first-fire', limitM: GUNNERY_LIMIT_M, claim: 'within long gunshot' },
  { id: 'ev-rs-breaks-line', limitM: CONTACT_LIMIT_M, claim: 'alongside' },
  { id: 'ev-victory-breaks-line', limitM: CONTACT_LIMIT_M, claim: 'alongside' },
];
const tooFarApart = [];
for (const { id, limitM, claim } of RANGE_CLAIMS) {
  const ev = events.find((e) => e.id === id);
  if (!ev) continue;
  const [a, b] = ev.ships;
  if (!a || !b) continue;
  const pa = positionAt(a, ev.timeMs);
  const pb = positionAt(b, ev.timeMs);
  if (!pa || !pb) continue;
  const apart = distanceM(pa.lat, pa.lon, pb.lat, pb.lon);
  console.log(`  ${ev.time} ${ev.title}: ${apart.toFixed(0)} m apart (needs ${claim}, ≤ ${limitM} m)`);
  if (apart > limitM) tooFarApart.push(`${id} ${apart.toFixed(0)} m, needs ${claim}`);
}
check(
  'a dispatch that places two ships at a distance is supported by the reconstruction',
  tooFarApart.length === 0,
  tooFarApart.join(', '),
);

console.log('\nEngagement evidence');
const CONFIDENCE_LEVELS = ['documented', 'high-confidence-reconstruction', 'approximate', 'disputed'];
check(
  'every engagement carries its own confidence in the pairing',
  timeline.engagements.every((e) => CONFIDENCE_LEVELS.includes(e.pairingConfidence)),
);
check(
  'every engagement cites at least one source for the pairing',
  timeline.engagements.every((e) => Array.isArray(e.pairingSources) && e.pairingSources.length > 0),
);
check(
  'every engagement says where its evidence came from',
  timeline.engagements.every((e) => ['curated', 'event', 'inherited'].includes(e.pairingBasis)),
);
check(
  'no engagement claims its start and end minutes as evidence',
  timeline.engagements.every((e) => e.timingConfidence === 'approximate'),
);
check(
  'no engagement claims its rate of fire as evidence',
  timeline.engagements.every((e) => e.intensityBasis === 'model'),
);
check(
  'a pairing attested by an event cites that event and not the file default',
  timeline.engagements
    .filter((e) => e.pairingBasis === 'event')
    .every((e) => Array.isArray(e.attestedBy) && e.attestedBy.length > 0),
);
/*
 * And it claims no more than those events do.
 *
 * Accepting any valid confidence label is not a check: the derivation used to
 * fall through to `approximate` for anything that was neither `documented` nor
 * `high-confidence-reconstruction`, which quietly promoted the pairings whose
 * only attestation is a *disputed* event, and every one of these checks still
 * passed. A pairing must carry a confidence one of its own attesting events
 * actually carries.
 */
const engagementsCurated = read(path.join(CURATED, 'engagements.json'));
const eventById = new Map(events.map((e) => [e.id, e]));
const overclaimed = timeline.engagements
  .filter((e) => e.pairingBasis === 'event')
  .filter((e) => !e.attestedBy.some((id) => eventById.get(id)?.confidence === e.pairingConfidence));
check(
  'no pairing claims a confidence none of its attesting events carries',
  overclaimed.length === 0,
  overclaimed.map((e) => `${e.a}|${e.b} claims ${e.pairingConfidence}`).join(', '),
);
const wronglyInherited = timeline.engagements
  .filter((e) => e.pairingBasis === 'inherited')
  .filter((e) => e.pairingConfidence !== engagementsCurated.confidence);
check(
  'a pairing that says it inherits carries exactly what it inherits',
  wronglyInherited.length === 0,
  wronglyInherited.map((e) => `${e.a}|${e.b}`).join(', '),
);
/*
 * A disputed event must not leave its pairing looking settled, which is the
 * specific way the promotion above went wrong.
 */
const disputedPairings = timeline.engagements.filter(
  (e) =>
    e.pairingBasis === 'event' &&
    e.attestedBy.length > 0 &&
    e.attestedBy.every((id) => eventById.get(id)?.confidence === 'disputed'),
);
check(
  'a pairing attested only by disputed events says so',
  disputedPairings.every((e) => e.pairingConfidence === 'disputed'),
  disputedPairings
    .filter((e) => e.pairingConfidence !== 'disputed')
    .map((e) => `${e.a}|${e.b}`)
    .join(', '),
);
const separatelyAttested = timeline.engagements.filter((e) => e.pairingBasis !== 'inherited').length;
console.log(
  `  ${separatelyAttested} of ${timeline.engagements.length} pairings are separately attested; ` +
    `the rest state that they inherit the file's narrative sources`,
);

/*
 * And where the records disagree.
 *
 * An event that plays one reading of a contested moment must carry the others,
 * or the reconstruction is presenting a disputed minute as a settled one.
 */
const disputed = events.filter((e) => e.confidence === 'disputed');
check(
  'every disputed event records the reading it is not playing',
  disputed.every((e) => Array.isArray(e.alternatives) && e.alternatives.length > 0),
  disputed
    .filter((e) => !e.alternatives?.length)
    .map((e) => e.id)
    .join(', '),
);
check(
  'every alternative reading cites a source and says what it claims',
  events
    .flatMap((e) => e.alternatives ?? [])
    .every((a) => a.sources?.length > 0 && typeof a.claim === 'string' && a.claim.length > 10),
);
check(
  'a destroyed vessel is not exploded and sunk in the same instant',
  events
    .flatMap((e) => e.effects.map((f) => ({ e, f })))
    .filter(({ f }) => f.status === 'exploded')
    .every(({ e, f }) => {
      const sinking = events.find((other) =>
        other.effects.some((g) => g.shipId === f.shipId && g.status === 'sunk'),
      );
      return !sinking || sinking.timeMs > e.timeMs;
    }),
);

console.log('\nSources');
const sourceIds = new Set(sources.sources.map((s) => s.id));
const allRefs = new Set();
for (const s of ships.ships) for (const id of s.sources) allRefs.add(id);
for (const s of ships.ships) for (const id of s.casualties.sources) allRefs.add(id);
for (const e of events) for (const id of e.sources) allRefs.add(id);
for (const d of dispatches.dispatches) for (const id of d.sources) allRefs.add(id);
for (const t of tracks.tracks) for (const k of t.keyframes) for (const id of k.sources) allRefs.add(id);
for (const e of timeline.engagements) for (const id of e.pairingSources ?? []) allRefs.add(id);
for (const e of events) for (const a of e.alternatives ?? []) for (const id of a.sources) allRefs.add(id);
for (const d of dispatches.dispatches) for (const a of d.alternatives ?? []) for (const id of a.sources) allRefs.add(id);
const unknownRefs = [...allRefs].filter((id) => !sourceIds.has(id));
check('every source reference resolves to a source record', unknownRefs.length === 0, unknownRefs.join(', '));
check('every source record declares a tier', sources.sources.every((s) => [1, 2, 3].includes(s.tier)));
check(
  'Wikipedia attribution records the page id, revision id and retrieval date',
  Boolean(
    ships.metadata.sourceArticle?.pageId &&
      ships.metadata.sourceArticle?.revisionId &&
      ships.metadata.sourceArticle?.retrievedAt,
  ),
);
check(
  'geographic data carries its licence and attribution',
  Boolean(geography.metadata?.license && geography.metadata?.attribution && geography.metadata?.licenseUrl),
);

/* ------------------------------------------------------------------ */

console.log('\n─────────────────────────────────────────────');
console.log(`${checks.filter((c) => c.ok).length} of ${checks.length} checks passed`);
for (const w of warnings) console.log(`  warning: ${w}`);
if (errors.length > 0) {
  console.error(`\n${errors.length} validation error(s):`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log('All data validation checks passed.');
