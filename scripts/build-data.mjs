#!/usr/bin/env node
/**
 * Builds the application-ready dataset in data/processed/ from
 *   - data/processed/wikipedia-import.json  (machine import, produced by sync:data)
 *   - data/curated/*.json                   (hand-authored research layer)
 *
 * Outputs
 *   data/processed/ships.json      every vessel, fully attributed
 *   data/processed/timeline.json   battle metadata + ordered events
 *   data/processed/tracks.json     geographic keyframes per vessel
 *   data/processed/dispatches.json the Battle Dispatches feed
 *   data/processed/sources.json    the source registry
 *
 * The position reconstruction model is documented in HISTORICAL_METHODOLOGY.md.
 * It is fully deterministic: the same inputs always produce byte-identical output.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeProjection, dirFromBearing } from './lib/geo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CURATED = path.join(ROOT, 'data', 'curated');
const RAW = path.join(ROOT, 'data', 'raw');
const PROCESSED = path.join(ROOT, 'data', 'processed');

const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (name, value, compact = false) => {
  const file = path.join(PROCESSED, name);
  fs.writeFileSync(file, `${JSON.stringify(value, null, compact ? 0 : 2)}\n`);
  console.log(`  wrote data/processed/${name} (${(fs.statSync(file).size / 1024).toFixed(1)} kB)`);
};

const importData = read(path.join(PROCESSED, 'wikipedia-import.json'));
const battle = read(path.join(CURATED, 'battle.json'));
const fleet = read(path.join(CURATED, 'fleet.json'));
const eventsFile = read(path.join(CURATED, 'events.json'));
const engagementsFile = read(path.join(CURATED, 'engagements.json'));
const sources = read(path.join(CURATED, 'sources.json'));
const armamentFile = read(path.join(CURATED, 'armament.json'));
const shipImagesFile = read(path.join(CURATED, 'ship-images.json'));
const shipImagesImport = read(path.join(RAW, 'wikimedia', 'ship-images.json'));
const curatedImageByShip = new Map(shipImagesFile.images.map((image) => [image.shipId, image]));
const importedImageByShip = new Map(shipImagesImport.images.map((image) => [image.shipId, image]));

const DATE = battle.date;
/** "13:15" -> epoch milliseconds on the battle date (treated as UTC for determinism). */
const t = (hhmm) => Date.parse(`${DATE}T${hhmm}:00Z`);
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
const MIN = 60_000;

/* ------------------------------------------------------------------ */
/* 1. Ships                                                            */
/* ------------------------------------------------------------------ */

const RATE_BANDS = fleet.rateRule.bands;
const rateFor = (guns) => RATE_BANDS.find((b) => guns >= b.minGuns)?.rate ?? 'Unrated';

const TYPE_MAP = {
  '2-decker': { category: 'ship-of-the-line', decks: 2, label: 'Two-decker ship of the line' },
  '3-decker': { category: 'ship-of-the-line', decks: 3, label: 'Three-decker ship of the line' },
  '4-decker': { category: 'ship-of-the-line', decks: 4, label: 'Four-decker ship of the line' },
  Frigate: { category: 'frigate', decks: 1, label: 'Frigate' },
  Brig: { category: 'brig', decks: 1, label: 'Brig' },
  Schooner: { category: 'schooner', decks: 1, label: 'Schooner' },
  Cutter: { category: 'cutter', decks: 1, label: 'Cutter' },
};

const UNKNOWN = 'Not established';

function depictionFor(shipId) {
  const curated = curatedImageByShip.get(shipId);
  if (!curated) return null;
  const imported = importedImageByShip.get(shipId);
  if (!imported) throw new Error(`Curated ship depiction has no Commons import: ${shipId}`);
  if (curated.fileTitle !== imported.fileTitle) {
    throw new Error(`Commons import for ${shipId} is ${imported.fileTitle}, expected ${curated.fileTitle}`);
  }
  return {
    thumbnailPath: imported.thumbnailPath,
    panelPath: imported.panelPath,
    alt: curated.alt,
    title: curated.title,
    creator: curated.creator,
    created: curated.created,
    kind: curated.kind,
    historicalNote: curated.historicalNote,
    fileTitle: curated.fileTitle,
    pageId: imported.pageId,
    sourcePageUrl: imported.sourcePageUrl,
    originalFileUrl: imported.originalFileUrl,
    retrievedAt: imported.retrievedAt,
    project: imported.project,
    rightsStatus: imported.rightsStatus,
    rightsBasis: imported.rightsBasis,
    licenseName: imported.licenseName,
    licenseUrl: imported.licenseUrl,
    attributionRequired: imported.attributionRequired,
  };
}

/** Parse Wikipedia's outcome strings, e.g. "Captured 21 Oct\nFoundered 23 Oct". */
function parseOutcome(outcome) {
  if (!outcome) return [];
  return outcome
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^([A-Za-z ]+?)\s*(\d{1,2}\s+[A-Za-z]{3,})?$/.exec(line);
      const action = (m?.[1] ?? line).trim().toLowerCase();
      const when = m?.[2]?.trim() ?? null;
      return { action, date: when, raw: line };
    });
}

const FATE_TERMS = {
  captured: 'captured',
  recaptured: 'recaptured',
  escaped: 'escaped',
  foundered: 'foundered',
  wrecked: 'wrecked',
  destroyed: 'destroyed',
  scuttled: 'scuttled',
};

const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const NATION_PREFIX = { British: 'gb', French: 'fr', Spanish: 'es' };

const alliedOrder = [
  ...battle.alliedDivisions.van,
  ...battle.alliedDivisions.centre,
  ...battle.alliedDivisions.rear,
];


/**
 * Nominal rating and mounted artillery were different concepts in 1805, so the
 * alternative-count list is assembled from three places: the dated mounted
 * configurations, any competing totals credible sources report, and a differing
 * nominal rating in the specialist literature. Every entry keeps its basis.
 */
function gunsAlternativesFor(id, nominal) {
  const entry = armamentFile.ships[id];
  if (!entry) return [];
  const out = [];
  for (const config of entry.armamentConfigurations ?? []) {
    if (config.mountedArtilleryCount === null || config.mountedArtilleryCount === undefined) continue;
    // A mounted total that happens to equal the rating is still a separate,
    // sourced fact — that the two were verified to coincide — so it is kept.
    out.push({
      guns: config.mountedArtilleryCount,
      basis: 'mounted artillery',
      effectiveDate: config.effectiveDate,
      relationshipToBattle: config.relationshipToBattle,
      confidence: config.confidence,
      established: entry.mountedTotalEstablished !== false,
      sources: config.sourceRefs,
    });
  }
  for (const alt of entry.alternativeReportedCounts ?? []) {
    out.push({
      guns: alt.count,
      basis: alt.author ? `reported by ${alt.author}` : 'alternative reported total',
      effectiveDate: alt.effectiveDate ?? null,
      relationshipToBattle: null,
      confidence: alt.confidence,
      established: true,
      note: alt.note ?? null,
      sources: alt.sourceRefs ?? [],
    });
  }
  if (entry.nominalGunCount !== null && entry.nominalGunCount !== undefined && entry.nominalGunCount !== nominal) {
    out.push({
      guns: entry.nominalGunCount,
      basis: `nominal rating (${entry.nominalCountBasis})`,
      effectiveDate: null,
      relationshipToBattle: null,
      confidence: 'medium',
      established: true,
      sources: ['tredrea-spanish'],
    });
  }
  return out;
}

const ships = [];
const byId = new Map();
let britishColumnCounters = { weather: 0, lee: 0, detached: 0 };

for (const row of importData.ships) {
  const key = `${row.nation}:${row.name}`;
  const overlay = fleet.ships[key] ?? {};
  const id = overlay.id ?? `${NATION_PREFIX[row.nation]}-${slug(row.name)}`;
  const type = TYPE_MAP[row.typeRaw] ?? { category: 'other', decks: null, label: row.typeRaw || UNKNOWN };
  const isLine = !row.attached && type.category === 'ship-of-the-line';

  let division = null;
  let divisionOrder = null;
  if (row.nation === 'British' && isLine) {
    if (row.group === 'Weather column') division = 'weather-column';
    else if (row.group === 'Lee column') division = 'lee-column';
    else division = 'detached';
    const bucket = division === 'weather-column' ? 'weather' : division === 'lee-column' ? 'lee' : 'detached';
    britishColumnCounters[bucket] += 1;
    divisionOrder = britishColumnCounters[bucket];
  } else if (isLine) {
    const idx = alliedOrder.indexOf(row.name);
    if (idx < 0) throw new Error(`Combined Fleet ship missing from alliedDivisions: ${row.name}`);
    division = idx < battle.alliedDivisions.van.length
      ? 'van'
      : idx < battle.alliedDivisions.van.length + battle.alliedDivisions.centre.length
        ? 'centre'
        : 'rear';
    divisionOrder = idx + 1;
  }

  const outcomes = parseOutcome(row.outcome);
  const capturedOnDay = outcomes.find((o) => o.action === 'captured' && /21 Oct/i.test(o.date ?? ''));
  const finalOutcome = outcomes[outcomes.length - 1] ?? null;

  const casualtySources = ['wikipedia-oob', 'adkin-2005'];
  const attributionSources = ['wikipedia-oob'];

  const ship = {
    id,
    displayName: overlay.displayNameOverride ?? row.name,
    sortName: (overlay.displayNameOverride ?? row.name).normalize('NFD').replace(/[̀-ͯ]/g, ''),
    altNames: overlay.altNames ?? [],
    disambiguation: overlay.disambiguation ?? null,
    nationAtBattle: row.nation,
    fleet: row.nation === 'British' ? 'British' : 'Combined Fleet',
    division,
    divisionOrder,
    lineIndex: isLine && row.nation !== 'British' ? alliedOrder.indexOf(row.name) : null,
    isShipOfTheLine: isLine,
    vesselCategory: type.category,
    vesselTypeLabel: type.label,
    decks: type.decks,
    rate: type.category === 'ship-of-the-line' || type.category === 'frigate' ? rateFor(row.guns ?? 0) : 'Unrated',
    rateBasis: 'Derived from nominal gun count using the British rating system of 1805 (see data/curated/fleet.json rateRule).',
    guns: row.guns ?? null,
    gunsAlternatives: gunsAlternativesFor(id, row.guns ?? null),
    armament: armamentFile.ships[id] ?? null,
    commanders: row.commanders.map((c) => ({
      text: c.replace(/\s*\[(killed in action|died of wounds|wounded in action)\]/g, '').trim(),
      killedInAction: /\[killed in action\]/.test(c),
      diedOfWounds: /\[died of wounds\]/.test(c),
      wounded: /\[wounded in action\]/.test(c),
    })),
    flagOfficers: overlay.flagOfficers ?? [],
    complement: row.complement ?? null,
    complementNote: row.complement ? null : UNKNOWN,
    casualties: {
      killed: row.killed,
      wounded: row.wounded,
      total: row.casualtiesTotal,
      note:
        row.killed === null && row.casualtiesTotal === null
          ? UNKNOWN
          : row.wounded === null
            ? 'Wounded not separately established'
            : null,
      sources: casualtySources,
      confidence: 'high-confidence-reconstruction',
    },
    launchYear: row.launchYear ?? null,
    launchYearBasis: row.launchYearBasis ?? null,
    shipClass: row.infobox?.shipClass ?? UNKNOWN,
    placeOfConstruction: row.infobox?.builder ?? UNKNOWN,
    battleOutcomeRaw: row.outcome ?? null,
    outcomes,
    capturedDuringBattle: Boolean(capturedOnDay),
    immediatePostBattleFate:
      outcomes.length === 0
        ? row.nation === 'British'
          ? 'Survived the battle; no British ship of the line was lost.'
          : UNKNOWN
        : outcomes.map((o) => o.raw).join('; '),
    finalFateDuringCampaign: finalOutcome
      ? `${FATE_TERMS[finalOutcome.action] ?? finalOutcome.action}${finalOutcome.date ? ` on ${finalOutcome.date} 1805` : ''}`
      : row.nation === 'British'
        ? 'Survived the campaign'
        : UNKNOWN,
    laterHistory: row.extract ?? null,
    presentDay: overlay.presentDay ?? {
      status: fleet.defaults.presentDayStatus,
      custodian: fleet.defaults.presentDayCustodian,
      confidence: fleet.defaults.presentDayConfidence,
      sources: ['goodwin-2005'],
    },
    notes: overlay.notes ?? null,
    importance: overlay.importance ?? (isLine ? 4 : 5),
    depiction: depictionFor(id),
    attribution: row.attribution,
    wikidata: row.wikidata ? { id: row.wikidata.id, url: row.wikidata.url, license: row.wikidata.license } : null,
    sources: attributionSources,
    confidence: {
      identity: 'documented',
      guns: 'documented',
      commander: 'documented',
      casualties: 'high-confidence-reconstruction',
      division: isLine && row.nation !== 'British' ? battle.alliedDivisions.confidence : 'documented',
      fate: outcomes.length ? 'documented' : row.nation === 'British' ? 'documented' : 'approximate',
    },
  };
  if (byId.has(id)) throw new Error(`Duplicate ship id: ${id}`);
  byId.set(id, ship);
  ships.push(ship);
}

/* ------------------------------------------------------------------ */
/* 2. Timeline events                                                  */
/* ------------------------------------------------------------------ */

const allEventShipIds = new Set();
const events = eventsFile.events
  .map((e) => {
    const timeMs = t(e.time);
    for (const s of e.ships ?? []) allEventShipIds.add(s);
    for (const eff of e.effects ?? []) allEventShipIds.add(eff.shipId);
    return {
      ...e,
      timeMs,
      timeIso: iso(timeMs),
      rangeMs: e.range ? [t(e.range[0]), t(e.range[1])] : null,
      effects: (e.effects ?? []).map((eff, i) => ({ ...eff, seq: i })),
    };
  })
  .sort((a, b) => a.timeMs - b.timeMs || a.id.localeCompare(b.id));

for (const id of allEventShipIds) {
  if (!byId.has(id)) throw new Error(`Event refers to unknown ship id: ${id}`);
}

/* ------------------------------------------------------------------ */
/* 3. Position reconstruction                                          */
/* ------------------------------------------------------------------ */

const centre = battle.geography.theatre.centre;
const proj = makeProjection(centre.lat, centre.lon);

/** Deterministic hash-based jitter in [-1, 1]; documented seed. */
const RECONSTRUCTION_SEED = 18051021;
function jitter(key, salt = 0) {
  let h = RECONSTRUCTION_SEED ^ salt;
  for (let i = 0; i < key.length; i += 1) {
    h = Math.imul(h ^ key.charCodeAt(i), 2654435761);
    h ^= h >>> 15;
  }
  return ((h >>> 0) / 0xffffffff) * 2 - 1;
}

/* --- Model constants (see HISTORICAL_METHODOLOGY.md) --------------- */
const MODEL = {
  lineBearingDeg: 15,           // geographic orientation of the Combined Fleet's line
  lineSpacingM: 360,            // mean interval between ships in the line (~2 cables)
  lineStaggerM: 190,            // deterministic along-line straggle amplitude
  crescentBulgeM: 1150,         // leeward bow of the Combined Fleet's crescent
  alliedHeadingBeforeWear: 195,
  alliedHeadingAfterWear: 15,
  wearStart: '08:00',
  wearEnd: '10:00',
  columnSpacingM: 330,          // interval between ships in column at contact
  columnSpacingStartM: 520,     // and at first light, before they closed up
  columnSeparationM: 2000,      // between weather and lee columns
  approachBearingDeg: 92,       // British course during the run-in (wind WNW on the port quarter)
  meleeDriftBearingDeg: 75,     // slow drift of the whole action towards the shore
  meleeDriftKn: 0.45,
  alongsideOffsetM: 95,
  breakthroughGapM: 140,
};

const KN_TO_MS = 0.514444;

/** Combined Fleet line-centre path (metres in the local projection). */
const alliedCentrePath = [
  { time: '05:30', x: 1400, y: 4200 },
  { time: '08:00', x: 1150, y: -600 },
  { time: '10:00', x: 1050, y: -1500 },
  { time: '11:50', x: 1500, y: 100 },
  { time: '13:00', x: 1900, y: 900 },
  { time: '15:00', x: 2700, y: 1500 },
  { time: '18:00', x: 3600, y: 2100 },
].map((p) => ({ ...p, ms: t(p.time) }));

function samplePath(pathPoints, ms) {
  if (ms <= pathPoints[0].ms) return { x: pathPoints[0].x, y: pathPoints[0].y };
  const last = pathPoints[pathPoints.length - 1];
  if (ms >= last.ms) return { x: last.x, y: last.y };
  for (let i = 1; i < pathPoints.length; i += 1) {
    const a = pathPoints[i - 1];
    const b = pathPoints[i];
    if (ms <= b.ms) {
      const f = (ms - a.ms) / (b.ms - a.ms);
      // Smoothstep keeps the reconstructed motion free of visible corners.
      const s = f * f * (3 - 2 * f);
      return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
    }
  }
  return { x: last.x, y: last.y };
}

const lineDir = dirFromBearing(MODEL.lineBearingDeg);
const lineNormal = dirFromBearing(MODEL.lineBearingDeg + 90);

const alliedLineShips = ships.filter((s) => s.isShipOfTheLine && s.nationAtBattle !== 'British');
const alliedCount = alliedLineShips.length;

function alliedFormationPos(ship, ms) {
  const c = samplePath(alliedCentrePath, ms);
  const idx = ship.lineIndex;
  const u = (Math.floor(alliedCount / 2) - idx) * MODEL.lineSpacingM + jitter(ship.id, 1) * MODEL.lineStaggerM;
  const tNorm = idx / (alliedCount - 1);
  const bulge = Math.sin(Math.PI * tNorm) * MODEL.crescentBulgeM + jitter(ship.id, 2) * 260;
  return {
    x: c.x + lineDir.x * u + lineNormal.x * bulge,
    y: c.y + lineDir.y * u + lineNormal.y * bulge,
  };
}

function alliedHeading(ms) {
  const a = t(MODEL.wearStart);
  const b = t(MODEL.wearEnd);
  if (ms <= a) return MODEL.alliedHeadingBeforeWear;
  if (ms >= b) return MODEL.alliedHeadingAfterWear;
  const f = (ms - a) / (b - a);
  const s = f * f * (3 - 2 * f);
  // Wearing turns the ship away from the wind: 195° -> 15° the long way round, through west.
  return (MODEL.alliedHeadingBeforeWear + 180 * s) % 360;
}

/* --- British column geometry --------------------------------------- */

const breakWeatherIdx = alliedOrder.indexOf('Bucentaure');
const breakLeeIdx = alliedOrder.indexOf('Santa Ana');
const VICTORY_BREAK = t('12:45');
const RS_BREAK = t('12:10');

function breakthroughPoint(alliedIdx, ms) {
  const a = alliedLineShips.find((s) => s.lineIndex === alliedIdx);
  const b = alliedLineShips.find((s) => s.lineIndex === alliedIdx + 1);
  const pa = alliedFormationPos(a, ms);
  const pb = b ? alliedFormationPos(b, ms) : pa;
  return { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
}

const approachDir = dirFromBearing(MODEL.approachBearingDeg);
const columnNormal = dirFromBearing(MODEL.approachBearingDeg - 90);

/** Where a British column's leader starts at 05:30. */
function columnStart(breakPointAtBreakTime, offsetAcross) {
  /*
   * The length of the run-in.
   *
   * This was 21 km — about 11.3 nautical miles — and the speed governor could
   * not get Royal Sovereign to the line by the documented time from that far
   * out: at 12:10, the moment the dispatch announced her cutting the Combined
   * Fleet's line and raking Santa Ana's stern, the reconstruction had her 1.1 km
   * away, and she did not close to a cable until nearly a quarter to one. The
   * dispatch and the chart were describing different afternoons.
   *
   * 16 km is about 8.6 nautical miles, an average of some 1.3 knots over the
   * six hours and forty minutes from first light — well inside what the very
   * light airs of that morning allow, and inside the range at which the fleets
   * are recorded as sighting one another. It puts her 266 m from Santa Ana at
   * 12:10 and 72 m at 12:20, which is what breaking the line looks like.
   */
  const runM = 16000;
  return {
    x: breakPointAtBreakTime.x - approachDir.x * runM + columnNormal.x * offsetAcross,
    y: breakPointAtBreakTime.y - approachDir.y * runM + columnNormal.y * offsetAcross,
  };
}

const weatherBreakAt = breakthroughPoint(breakWeatherIdx, VICTORY_BREAK);
const leeBreakAt = breakthroughPoint(breakLeeIdx, RS_BREAK);
const weatherStart = columnStart(weatherBreakAt, +MODEL.columnSeparationM / 2);
const leeStart = columnStart(leeBreakAt, -MODEL.columnSeparationM / 2);

const START_MS = t('05:30');

/* --- Engagements ---------------------------------------------------- */

/**
 * Evidence, engagement by engagement.
 *
 * Every one of these pairings used to inherit one file-level confidence and
 * one file-level source list, which is a claim about the whole set rather than
 * about any pairing in it — and the set is not uniform. Some of these pairs are
 * named together in a documented event with its own citations; most are
 * attested only by the general narrative sources listed at the head of the
 * file; the start and end minutes are a reconstruction in every case, and the
 * intensity is a modelling choice in every case.
 *
 * Rather than write 81 citations by hand — which would mean inventing most of
 * them — the pairings that ARE separately attested are derived here from the
 * event record: where an event names both ships, that event's sources are
 * carried on to the pairing and it is marked as separately attested. Everything
 * else says plainly that it inherits, and says what it inherits.
 */
function attestationFor(a, b) {
  const naming = eventsFile.events.filter(
    (ev) => Array.isArray(ev.ships) && ev.ships.includes(a) && ev.ships.includes(b),
  );
  if (naming.length === 0) {
    return {
      pairingConfidence: engagementsFile.confidence,
      pairingSources: engagementsFile.sources,
      pairingBasis: 'inherited',
      attestedBy: [],
    };
  }
  const sources = [...new Set(naming.flatMap((ev) => ev.sources ?? []))];
  /*
   * The pairing takes the strongest confidence its attesting events actually
   * carry — and never a label none of them carries.
   *
   * This used to fall through to `approximate` for anything that was neither
   * `documented` nor `high-confidence-reconstruction`, which silently promoted
   * the two pairings whose only attestation is a *disputed* event: Monarca and
   * Bellerophon, and Santísima Trinidad. Saying "approximate" about a pairing
   * whose sources materially disagree claims more than the record does, which
   * is the exact fault this whole structure exists to prevent.
   */
  const ORDER = ['documented', 'high-confidence-reconstruction', 'approximate', 'disputed'];
  const carried = ORDER.find((level) => naming.some((ev) => ev.confidence === level));
  return {
    pairingConfidence: carried ?? engagementsFile.confidence,
    pairingSources: sources,
    pairingBasis: 'event',
    attestedBy: naming.map((ev) => ev.id),
  };
}

const engagements = engagementsFile.engagements.map((e, i) => {
  if (!byId.has(e.a)) throw new Error(`Engagement ${i}: unknown ship ${e.a}`);
  if (!byId.has(e.b)) throw new Error(`Engagement ${i}: unknown ship ${e.b}`);
  const derived = attestationFor(e.a, e.b);
  /*
   * A documented opening salvo, where there is one.
   *
   * The firing model generates broadsides from an engagement's start time plus
   * a hash-derived jitter, and the renderer then drops any whose geometry it
   * cannot support. For the first engagement of the day that combination put
   * the opening shots eleven minutes late and fired them from the wrong ship:
   * the jitter on the first candidate is negative so it falls outside the
   * engagement and is discarded, the next candidate is Royal Sovereign rather
   * than Fougueux, and every candidate before 12:01 is beyond the range at
   * which gunfire is drawn. What the record actually says — Fougueux fired
   * first, at about ten to twelve — is not a thing the model should be left to
   * rediscover, so it is stated.
   */
  const openingSalvo = e.openingSalvo ? { ...e.openingSalvo, atMs: t(e.openingSalvo.at) } : null;
  return {
    ...e,
    openingSalvo,
    startMs: t(e.start),
    endMs: t(e.end),
    index: i,
    /* What is claimed about the pairing itself. */
    pairingConfidence: e.confidence ?? derived.pairingConfidence,
    pairingSources: e.sources ?? derived.pairingSources,
    pairingBasis: e.sources ? 'curated' : derived.pairingBasis,
    attestedBy: derived.attestedBy,
    /*
     * And what is NOT claimed. The minute a pair opened and ceased fire is a
     * reconstruction bounded by the documented events, and the rate of fire is
     * a model of a well-drilled crew of the period. Neither is evidence, and
     * neither should be read as evidence because it sits beside some.
     */
    timingConfidence: 'approximate',
    intensityBasis: 'model',
  };
});

/** first moment a ship is under fire */
const firstContact = new Map();
for (const e of engagements) {
  for (const id of [e.a, e.b]) {
    firstContact.set(id, Math.min(firstContact.get(id) ?? Infinity, e.startMs));
  }
}

/** The engagement a British ship is holding at a given time, if any. */
function activeEngagement(shipId, ms) {
  let best = null;
  for (const e of engagements) {
    if (e.a !== shipId && e.b !== shipId) continue;
    if (ms < e.startMs || ms > e.endMs) continue;
    if (!best || (e.primary && !best.primary) || (e.primary === best.primary && e.index < best.index)) best = e;
  }
  return best;
}

/**
 * Movement vectors from the documented manoeuvres.
 *
 * A vessel can be given more than one in the course of the day — Dumanoir's van
 * wore round and stood south towards the action before it hauled off to the
 * south-west — so these are kept as an ordered list per ship and applied leg by
 * leg. The bearings live in `events.json` beside the manoeuvre they belong to,
 * with their own note and confidence, rather than being a rule in this script:
 * the direction the van left in is a historical claim, and it belongs with the
 * rest of the history.
 */
const movements = new Map();
for (const ev of events) {
  if (!ev.movement) continue;
  const ships = ev.movement.shipIds ?? ev.ships ?? [];
  for (const id of ships) {
    if (!movements.has(id)) movements.set(id, []);
    movements.get(id).push({
      fromMs: ev.timeMs,
      bearing: ev.movement.bearingDeg,
      speedKn: ev.movement.speedKn,
    });
  }
}
for (const legs of movements.values()) legs.sort((a, b) => a.fromMs - b.fromMs);

/**
 * Where a vessel's documented manoeuvres have carried her by `ms`, and the
 * heading she is on. Each leg runs until the next one begins, so a ship that
 * wears round ends up displaced along both bearings rather than teleporting on
 * to the second one.
 */
/** How long a vessel takes to come round onto a new course. */
const LEG_EASE_MS = 8 * 60_000;
const MOVEMENT_STEP_MS = 30_000;

function smoothstep(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

function movementOffset(shipId, ms) {
  const legs = movements.get(shipId);
  if (!legs) return null;
  const firstStart = legs[0].fromMs;
  if (ms <= firstStart) return null;

  /*
   * Integrated with the legs eased in and out, not switched between.
   *
   * A leg that begins the instant the last one ends reverses a vessel's course
   * in no time at all, and the chart then shows a hull spinning on the spot —
   * Dumanoir's van wearing round from north-east to south-west was the worst of
   * them. Each leg's contribution now fades in over eight minutes while the
   * previous one fades out, which is about what a ship of the line needs to
   * come round in these airs, and the path bends instead of breaking.
   */
  let x = 0;
  let y = 0;
  let heading = null;
  for (let at = firstStart; at < ms; at += MOVEMENT_STEP_MS) {
    const dt = Math.min(MOVEMENT_STEP_MS, ms - at) / 1000;
    let vx = 0;
    let vy = 0;
    let weight = 0;
    for (let i = 0; i < legs.length; i += 1) {
      const leg = legs[i];
      const next = legs[i + 1];
      const rising = smoothstep((at - leg.fromMs) / LEG_EASE_MS);
      const falling = next ? 1 - smoothstep((at - next.fromMs) / LEG_EASE_MS) : 1;
      const w = rising * falling;
      if (w <= 0) continue;
      const d = dirFromBearing(leg.bearing);
      vx += d.x * leg.speedKn * KN_TO_MS * w;
      vy += d.y * leg.speedKn * KN_TO_MS * w;
      weight += w;
      heading = leg.bearing;
    }
    if (weight === 0) continue;
    x += vx * dt;
    y += vy * dt;
  }
  return heading === null ? null : { x, y, heading };
}

/** Ships that are stationary wrecks or gone after a documented event. */
const immobilised = new Map();
for (const ev of events) {
  for (const eff of ev.effects) {
    if (['dismasted', 'captured', 'sunk', 'exploded'].includes(eff.status)) {
      if (!immobilised.has(eff.shipId)) immobilised.set(eff.shipId, ev.timeMs);
    }
  }
}
const sunkAt = new Map();
for (const ev of events) {
  for (const eff of ev.effects) {
    if (eff.status === 'sunk' && !sunkAt.has(eff.shipId)) sunkAt.set(eff.shipId, ev.timeMs);
  }
}

const driftDir = dirFromBearing(MODEL.meleeDriftBearingDeg);
const driftSpeed = MODEL.meleeDriftKn * KN_TO_MS;

/* --- British ship position ------------------------------------------ */

/**
 * When a British ship of the line reaches the enemy line.
 *
 * Hoisted out of the approach so that the order-of-sailing constraint below can
 * ask whether a vessel is still standing down in her column or has already
 * begun her own action — a ship in the approach must hold her station, and one
 * that has arrived is entitled to leave it.
 */
function arrivalOf(ship) {
  const detached = ship.division === 'detached';
  if (detached) return t('12:30');
  const weather = ship.division === 'weather-column';
  const leaderBreakMs = weather ? VICTORY_BREAK : RS_BREAK;
  const order = ship.divisionOrder ?? 1;
  // Each following ship reaches the enemy line progressively later.
  return leaderBreakMs + (order - 1) * 5.5 * MIN + jitter(ship.id, 3) * 2.5 * MIN;
}

function britishApproach(ship, ms) {
  const detached = ship.division === 'detached';
  const weather = ship.division === 'weather-column';
  const start = detached
    ? { x: weatherStart.x + 1500, y: weatherStart.y + 11000 }
    : weather
      ? weatherStart
      : leeStart;
  const breakIdx = weather || detached ? breakWeatherIdx : breakLeeIdx;
  const order = ship.divisionOrder ?? 1;
  const arriveMs = arrivalOf(ship);
  const target = breakthroughPoint(breakIdx, arriveMs);
  const across = jitter(ship.id, 4) * 150;
  /*
   * The columns exist from first light, not just at contact.
   *
   * Each ship used to interpolate from one shared column-start point to her own
   * station, which put the entire fleet on the same spot at 05:30 and left the
   * two lines lying through one another until well after six o'clock. The
   * British had in fact been in their order of sailing overnight; Nelson's
   * 06:10 signal was to bear up together, not to form up from a heap. So each
   * ship holds her station astern of her leader for the whole approach, at an
   * interval that closes from about two and a half cables at dawn to under two
   * by the time the leaders break the line — the columns did close up as they
   * ran down, and Collingwood was famously impatient about it.
   */
  const station = (spacing) => (order - 1) * spacing;
  const place = (origin, back) => ({
    x: origin.x - approachDir.x * back + columnNormal.x * across,
    y: origin.y - approachDir.y * back + columnNormal.y * across,
  });
  const startPoint = place(start, detached ? 0 : station(MODEL.columnSpacingStartM));
  const endPoint = place(target, detached ? 0 : station(MODEL.columnSpacingM));
  const f = Math.max(0, Math.min(1, (ms - START_MS) / (arriveMs - START_MS)));
  // Light airs: the approach accelerates slightly as the sea breeze fills in.
  const s = Math.pow(f, 1.15);
  return {
    pos: {
      x: startPoint.x + (endPoint.x - startPoint.x) * s,
      y: startPoint.y + (endPoint.y - startPoint.y) * s,
    },
    arriveMs,
  };
}

function positionOf(ship, ms) {
  const sunk = sunkAt.get(ship.id);
  if (sunk !== undefined && ms >= sunk) return null;

  const movement = movementOffset(ship.id, ms);
  const engagement = activeEngagement(ship.id, ms);

  if (ship.nationAtBattle === 'British') {
    const { pos, arriveMs } = britishApproach(ship, ms);
    if (ms <= arriveMs) return { ...pos, heading: MODEL.approachBearingDeg };
    if (engagement) {
      const opponentId = engagement.a === ship.id ? engagement.b : engagement.a;
      const opponent = byId.get(opponentId);
      const opp = positionOf(opponent, ms);
      if (opp) {
        const side = jitter(`${ship.id}|${opponentId}`, 5) > 0 ? 1 : -1;
        const off = dirFromBearing(opp.heading + 90 * side);
        return {
          x: opp.x + off.x * MODEL.alongsideOffsetM,
          y: opp.y + off.y * MODEL.alongsideOffsetM,
          heading: opp.heading + jitter(ship.id, 6) * 12,
        };
      }
    }
    // Through the line and drifting in the melee.
    const dt = (ms - arriveMs) / 1000;
    const through = MODEL.breakthroughGapM + Math.min(dt * 0.35, 900);
    return {
      x: pos.x + approachDir.x * through + driftDir.x * driftSpeed * dt,
      y: pos.y + approachDir.y * through + driftDir.y * driftSpeed * dt,
      heading: MODEL.approachBearingDeg + jitter(ship.id, 7) * 25,
    };
  }

  // Combined Fleet
  const contact = firstContact.get(ship.id) ?? Infinity;
  const freezeMs = Math.min(contact, immobilised.get(ship.id) ?? Infinity);
  const formationMs = Math.min(ms, freezeMs);
  const base = alliedFormationPos(ship, formationMs);
  let heading = alliedHeading(formationMs) + jitter(ship.id, 8) * 8;
  let x = base.x;
  let y = base.y;
  if (ms > freezeMs) {
    const dt = (ms - freezeMs) / 1000;
    x += driftDir.x * driftSpeed * dt;
    y += driftDir.y * driftSpeed * dt;
    heading += jitter(ship.id, 9) * 20 * Math.min(1, dt / 3600);
  }
  if (movement) {
    x += movement.x;
    y += movement.y;
    heading = movement.heading;
  }
  return { x, y, heading: ((heading % 360) + 360) % 360 };
}

/* --- Support vessels: standing off to windward ---------------------- */

const supportVessels = ships.filter((s) => !s.isShipOfTheLine);
function supportPosition(ship, ms) {
  const british = ship.nationAtBattle === 'British';
  const anchor = british ? leeStart : { x: 3000, y: 6500 };
  const idx = supportVessels.indexOf(ship);
  const c = samplePath(alliedCentrePath, ms);
  const standOffM = british ? 4200 : 6500;
  const bearing = british ? 250 : 30;
  const d = dirFromBearing(bearing);
  const f = Math.max(0, Math.min(1, (ms - START_MS) / (t('12:00') - START_MS)));
  const target = {
    x: c.x + d.x * standOffM + jitter(ship.id, 10) * 1400,
    y: c.y + d.y * standOffM + jitter(ship.id, 11) * 1400 + idx * 120,
  };
  /*
   * The frigates and small craft begin spread out, not piled on one mark: they
   * were repeating signals and shepherding the fleet, not moored in a line. A
   * deterministic offset per vessel gives each her own patch of sea from first
   * light, which also keeps the hull-separation pass from having to shove
   * thirteen coincident vessels apart.
   */
  const spread = {
    x: anchor.x + jitter(ship.id, 15) * 900 + idx * 140,
    y: anchor.y + jitter(ship.id, 16) * 900 - idx * 90,
  };
  return {
    x: spread.x + (target.x - spread.x) * f,
    y: spread.y + (target.y - spread.y) * f,
    heading: british ? MODEL.approachBearingDeg : alliedHeading(ms),
  };
}

/* --- Keyframe times ------------------------------------------------- */

const KEYFRAME_TIMES = [
  '05:30', '06:00', '06:10', '07:00', '08:00', '09:00', '10:00', '11:00', '11:30',
  '11:50', '12:00', '12:10', '12:20', '12:30', '12:45', '13:00', '13:15', '13:30',
  '13:45', '14:00', '14:15', '14:30', '14:45', '15:00', '15:15', '15:30', '15:45',
  '16:00', '16:15', '16:30', '16:45', '17:00', '17:15', '17:30', '17:45', '18:00',
];

const CONFIDENCE_BY_PHASE = (ms) => {
  if (ms <= t('10:00')) return 'high-confidence-reconstruction';
  if (ms <= t('12:45')) return 'high-confidence-reconstruction';
  return 'approximate';
};

const UNCERTAINTY_BY_PHASE = (ms) => {
  if (ms <= t('10:00')) return 2200;
  if (ms <= t('12:10')) return 1400;
  if (ms <= t('13:00')) return 900;
  return 1600;
};

/**
 * Plausibility governor.
 *
 * `positionOf` describes where the model *wants* a ship to be. A ship of the
 * line in the very light airs of 21 October could not exceed roughly three
 * knots, and an immobilised or dismasted ship far less. Each track is therefore
 * integrated forward in time with a per-step speed cap, which removes any
 * possibility of a vessel teleporting between keyframes when its engagement
 * changes, and keeps every reconstructed leg inside a defensible speed.
 */
const MAX_KN = { under_way: 3.2, engaged: 1.6, immobilised: 0.7 };
function speedCapKn(ship, ms) {
  const imm = immobilised.get(ship.id);
  if (imm !== undefined && ms >= imm) return MAX_KN.immobilised;
  const contact = firstContact.get(ship.id) ?? Infinity;
  if (ms >= contact) return MAX_KN.engaged;
  return MAX_KN.under_way;
}

/**
 * Heading reconciliation.
 *
 * The formation model produces a *desired* position and a *modelled* heading
 * independently, and the speed governor above then moves the ship somewhere
 * short of where the model wanted it. Nothing tied the two together, so a
 * capped or drifting vessel could be drawn broadside-on to its own track — a
 * third of all moving legs were more than 45° out, and some were sailing
 * stern-first. A ship under sail points, within a few degrees of leeway, where
 * it is going; that is the constraint applied here.
 *
 * Heading is therefore taken from the leg the vessel actually makes: the leg
 * ahead of each keyframe, or the leg behind it for the last one. A vessel that
 * barely moves between keyframes — under 150 m, about a third of a knot over a
 * quarter-hour, which in this reconstruction means dismasted, immobilised or
 * becalmed — has no course worth the name to take a heading from, and keeps the
 * heading it already had. Below that threshold the direction of the movement is
 * model noise, and following it made ships pirouette. That is deliberate: a wrecked hulk lies where the sea
 * leaves it and does drift sideways.
 *
 * A small deterministic leeway offset per vessel keeps the fleet from looking
 * mechanically aligned. It is presentational: no tack or leeway angle is
 * claimed for any individual ship, and none is recorded in the sources.
 */
const MIN_STEERAGE_M = 150;
const MAX_LEEWAY_DEG = 7;

function bearingOf(from, to) {
  return ((Math.atan2(to.x - from.x, to.y - from.y) * 180) / Math.PI + 360) % 360;
}

function reconcileHeadings(ship, points) {
  const leeway = jitter(ship.id, 12) * MAX_LEEWAY_DEG;
  /*
   * The course made good across a window, not the next leg alone.
   *
   * Taking the next leg made the plotted heading disagree with the direction
   * the vessel was actually travelling whenever a leg was short: Aigle was left
   * pointing due north while drifting south, and the runtime — which reads the
   * course over the surrounding three minutes — then had to swing between the
   * two. The window here is the same idea as the runtime's, so the two agree
   * and the hull sits still on its course.
   */
  const headings = points.map((here, i) => {
    let from = null;
    for (let j = i - 1; j >= 0; j -= 1) {
      if (Math.hypot(here.x - points[j].x, here.y - points[j].y) >= MIN_STEERAGE_M) {
        from = points[j];
        break;
      }
    }
    let to = null;
    for (let j = i + 1; j < points.length; j += 1) {
      if (Math.hypot(points[j].x - here.x, points[j].y - here.y) >= MIN_STEERAGE_M) {
        to = points[j];
        break;
      }
    }
    // Across the keyframe where possible; otherwise whichever side has way on.
    if (from && to) return bearingOf(from, to);
    if (to) return bearingOf(here, to);
    if (from) return bearingOf(from, here);
    return null;
  });

  // A vessel with no course of her own — becalmed, dismasted, a drifting hulk —
  // keeps the last heading anyone could establish for her.
  let carried = null;
  for (let i = 0; i < points.length; i += 1) {
    const course = headings[i] ?? carried;
    if (course === null) continue;
    carried = course;
    points[i].heading = (((course + leeway) % 360) + 360) % 360;
  }
}

/**
 * Engagement geometry.
 *
 * The engagement list is positional evidence, and until now it was thrown away.
 * Two ships of the line recorded as engaged at Trafalgar were firing at each
 * other across a few hundred yards — often less; several actions were fought
 * with the muzzles almost touching. The formation model, working only from the
 * fleet-level narrative, could leave a documented pair four or five kilometres
 * apart, which drew both of them firing broadsides into empty water.
 *
 * So the desired positions are relaxed toward each documented pairing before
 * the speed governor runs. The closing begins `ENGAGEMENT_LEAD_MS` before the
 * action does — ships closed to engage, they did not appear alongside — and the
 * pull is capped per step, so a ship is never dragged anywhere it could not
 * have sailed. Anything the relaxation asks for that exceeds three knots is
 * clipped by the same governor as everything else.
 */
const ENGAGEMENT_RANGE_M = 260;
/** Broadside to broadside: about a ship's length between the two hulls. */
const ENGAGEMENT_ABEAM_M = 110;

/** The average of two headings, the short way round. */
function meanHeading(a, b) {
  const rad = Math.PI / 180;
  const x = Math.cos(a * rad) + Math.cos(b * rad);
  const y = Math.sin(a * rad) + Math.sin(b * rad);
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return a;
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}
/*
 * How long before an engagement its two ships begin closing.
 *
 * This was forty minutes, which is most of the run-in — so a ship in the lee
 * column started crabbing sideways towards her intended opponent while she was
 * still a mile and a half from the line, and the column came apart before it
 * ever reached the enemy. At 12:10 Belleisle had been pulled 411 m out of the
 * column and 312 m *ahead* of Royal Sovereign, and Mars 568 m out; the weather
 * column, whose engagements start later, was still within 145 m throughout.
 * Twenty minutes is enough for a pair to be lying properly abeam by the time
 * the record has them engaged — shorten it much further and they arrive still
 * end-on to one another — and the column no longer comes apart, because the
 * order of sailing is now held by a constraint of its own rather than by
 * hoping the relaxation is gentle enough.
 */
const ENGAGEMENT_LEAD_MS = 20 * 60_000;
const RELAXATION_PASSES = 3;
const RELAXATION_RATE = 0.45;

function engagementWeight(engagement, ms) {
  if (ms > engagement.endMs) return 0;
  if (ms >= engagement.startMs) return 1;
  const lead = engagement.startMs - ms;
  if (lead > ENGAGEMENT_LEAD_MS) return 0;
  return 1 - lead / ENGAGEMENT_LEAD_MS;
}

/** Pull documented opponents into gun range of one another. */
function closeWithOpponents(positions, ms) {
  const active = engagements
    .map((e) => ({ e, w: engagementWeight(e, ms) }))
    .filter(({ e, w }) => w > 0 && positions.has(e.a) && positions.has(e.b));
  if (active.length === 0) return;

  for (let pass = 0; pass < RELAXATION_PASSES; pass += 1) {
    const shift = new Map();
    for (const { e, w } of active) {
      const a = positions.get(e.a);
      const b = positions.get(e.b);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist === 0) continue;
      const push = (id, sx, sy) => {
        const acc = shift.get(id) ?? { x: 0, y: 0, n: 0 };
        acc.x += sx;
        acc.y += sy;
        acc.n += 1;
        shift.set(id, acc);
      };

      /*
       * Two ships in action lay *alongside* one another.
       *
       * Closing them to within gun range was not enough: they could be bow to
       * bow, or end to end, neither of which is how the battle was fought.
       * Ships of the line fought broadside to broadside — often, as the phrase
       * has it, yardarm to yardarm — because that is where the guns point.
       * So the pair is not merely pulled together but placed abeam: the line
       * between them is turned perpendicular to the course they are on, at a
       * separation of about a ship's length.
       *
       * Where the two are still far apart the pull is straight along the line
       * between them, as before; the abeam placement only takes over as they
       * come within reach of one another.
       */
      const mean = meanHeading(a.heading, b.heading);
      const abeam = dirFromBearing(mean + 90);
      const closing = Math.max(0, Math.min(1, (ENGAGEMENT_ABEAM_M * 4 - dist) / (ENGAGEMENT_ABEAM_M * 3)));
      const half = ENGAGEMENT_ABEAM_M / 2;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      // Whichever side each already lies on, so nobody is swapped across.
      const side = (b.x - a.x) * abeam.x + (b.y - a.y) * abeam.y >= 0 ? 1 : -1;
      const wantAx = midX - abeam.x * half * side;
      const wantAy = midY - abeam.y * half * side;
      const wantBx = midX + abeam.x * half * side;
      const wantBy = midY + abeam.y * half * side;

      const rate = RELAXATION_RATE * w;
      if (dist > ENGAGEMENT_RANGE_M) {
        const move = ((dist - ENGAGEMENT_RANGE_M) / 2) * rate * (1 - closing);
        const ux = dx / dist;
        const uy = dy / dist;
        push(e.a, ux * move, uy * move);
        push(e.b, -ux * move, -uy * move);
      }
      if (closing > 0) {
        const pose = rate * closing;
        push(e.a, (wantAx - a.x) * pose, (wantAy - a.y) * pose);
        push(e.b, (wantBx - b.x) * pose, (wantBy - b.y) * pose);
      }
    }
    // A ship engaged on both sides answers to the average of her opponents.
    for (const [id, acc] of shift) {
      const p = positions.get(id);
      p.x += acc.x / acc.n;
      p.y += acc.y / acc.n;
    }
  }
}

/** Nudge documented opponents into a broadside-to-broadside pose. */
function poseEngagements(positions, ms) {
  for (const engagement of engagements) {
    if (engagementWeight(engagement, ms) < 1) continue;
    const a = positions.get(engagement.a);
    const b = positions.get(engagement.b);
    if (!a || !b) continue;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    // Only once they are already in company: this poses, it does not close.
    if (dist === 0 || dist > ENGAGEMENT_ABEAM_M * 4) continue;
    const abeam = dirFromBearing(meanHeading(a.heading, b.heading) + 90);
    const half = ENGAGEMENT_ABEAM_M / 2;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const side = (b.x - a.x) * abeam.x + (b.y - a.y) * abeam.y >= 0 ? 1 : -1;
    const rate = 0.5;
    a.x += (midX - abeam.x * half * side - a.x) * rate;
    a.y += (midY - abeam.y * half * side - a.y) * rate;
    b.x += (midX + abeam.x * half * side - b.x) * rate;
    b.y += (midY + abeam.y * half * side - b.y) * rate;
  }
}

/**
 * Hulls do not occupy the same water.
 *
 * Two ships drawn on top of one another is not a reconstruction of anything.
 * After the formation model and the engagement relaxation have had their say, a
 * short repulsion pass pushes apart any pair closer than their two half-lengths
 * plus a boat's width of margin.
 *
 * The exceptions are the pairs that genuinely were touching: Redoutable fell
 * aboard Victory and was then boarded from Téméraire, which Fougueux in turn
 * ran into; Algésiras drove her bowsprit into Tonnant's mizzen rigging; Aigle
 * fell aboard Bellerophon and was later carried by boarders from Defiance. Those
 * are marked `locked` in the engagement data and are left alone — hulls in
 * contact is exactly what they were.
 *
 * The hull sizes mirror `hullDimensions` in the renderer, so the separation the
 * data guarantees is the separation the chart draws.
 */
const HULL_MARGIN_M = 22;

function hullLengthM(ship) {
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
}

const hullLength = new Map(ships.map((s) => [s.id, hullLengthM(s)]));

/** Pairs documented as physically in contact, keyed both ways round. */
const lockedPairs = new Set();
for (const e of engagements) {
  if (e.locked) {
    lockedPairs.add(`${e.a}|${e.b}`);
    lockedPairs.add(`${e.b}|${e.a}`);
  }
}

function separateHulls(positions) {
  const ids = [...positions.keys()];
  for (let pass = 0; pass < 4; pass += 1) {
    let moved = false;
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = ids[i];
        const b = ids[j];
        if (lockedPairs.has(`${a}|${b}`)) continue;
        const pa = positions.get(a);
        const pb = positions.get(b);
        const need = (hullLength.get(a) + hullLength.get(b)) / 2 + HULL_MARGIN_M;
        let dx = pb.x - pa.x;
        let dy = pb.y - pa.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= need) continue;
        if (dist < 1e-6) {
          // Exactly coincident: part them along a deterministic bearing rather
          // than dividing by zero.
          const a0 = jitter(`${a}|${b}`, 14) * Math.PI;
          dx = Math.sin(a0);
          dy = Math.cos(a0);
          dist = 1;
        }
        const push = (need - dist) / 2 / dist;
        pa.x -= dx * push;
        pa.y -= dy * push;
        pb.x += dx * push;
        pb.y += dy * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
}

/*
 * Positions are now solved for the whole fleet at each keyframe time rather
 * than ship by ship, because the engagement relaxation above is a constraint
 * *between* ships and cannot be evaluated one track at a time.
 */
const desiredByTime = [];
for (const hhmm of KEYFRAME_TIMES) {
  const ms = t(hhmm);
  const positions = new Map();
  const formation = new Map();
  for (const ship of ships) {
    const desired = ship.isShipOfTheLine ? positionOf(ship, ms) : supportPosition(ship, ms);
    if (!desired) continue;
    positions.set(ship.id, { x: desired.x, y: desired.y, heading: desired.heading });
    formation.set(ship.id, { x: desired.x, y: desired.y });
  }
  closeWithOpponents(positions, ms);
  desiredByTime.push({ hhmm, ms, positions, formation });
}

/*
 * Smooth the closing, in time.
 *
 * A ship engaged by several opponents in turn gets pulled a different way at
 * every keyframe, and the raw relaxation made her yaw through ninety degrees
 * each quarter-hour — a ship of the line under topsails in a two-knot breeze
 * does no such thing. Only the *displacement* produced by the relaxation is
 * smoothed, over one keyframe either side, so the formation model itself stays
 * exactly as sharp as it was and the closing becomes a turn rather than a jerk.
 */
for (const ship of ships) {
  const deltas = desiredByTime.map(({ positions, formation }) => {
    const p = positions.get(ship.id);
    const f = formation.get(ship.id);
    return p && f ? { x: p.x - f.x, y: p.y - f.y } : null;
  });
  for (let i = 0; i < desiredByTime.length; i += 1) {
    const here = deltas[i];
    if (!here) continue;
    const before = deltas[i - 1] ?? here;
    const after = deltas[i + 1] ?? here;
    const p = desiredByTime[i].positions.get(ship.id);
    const f = desiredByTime[i].formation.get(ship.id);
    p.x = f.x + before.x * 0.25 + here.x * 0.5 + after.x * 0.25;
    p.y = f.y + before.y * 0.25 + here.y * 0.5 + after.y * 0.25;
  }
}

/*
 * The order of sailing is an order.
 *
 * The closing relaxation pulls a ship towards the opponent she is recorded as
 * engaging, and nothing stopped that pull carrying her out of — or past — her
 * own column. At 12:10 it had put Belleisle 312 m *ahead* of Royal Sovereign,
 * whom she was following, and Mars 568 m off the column's axis: Collingwood's
 * lee column had dissolved before it reached the enemy, and the ship
 * celebrated for going in alone and a good way ahead of her division was being
 * overtaken by her next astern.
 *
 * A ship standing down in column holds her station. This walks each British
 * column from its leader astern and keeps every vessel behind her next-ahead
 * along the column's course, and within a reasonable distance of its axis.
 * Once a ship has reached the enemy line she is in her own action and the
 * constraint lifts — the columns *did* dissolve, but on arrival, not a mile and
 * a half short of it.
 */
const MIN_STATION_M = 300;
const MAX_OFF_AXIS_M = 260;

/** True once a documented engagement of this ship has actually opened. */
function engagedAt(shipId, ms) {
  return engagements.some((e) => (e.a === shipId || e.b === shipId) && ms >= e.startMs && ms <= e.endMs);
}

const columnsOfSailing = ['weather-column', 'lee-column'].map((division) =>
  ships
    .filter((s) => s.division === division && s.isShipOfTheLine)
    .sort((a, b) => (a.divisionOrder ?? 0) - (b.divisionOrder ?? 0)),
);

function keepStationInColumn(positions, formation, ms) {
  // The column's axis is the course the British steered on the run-in, and the
  // anchor for each ship is her own formation station — so the clamp measures
  // how far the closing relaxation has dragged her out of the line, not where
  // the leader happens to be once the leader is fighting.
  const ax = approachDir.x;
  const ay = approachDir.y;
  const alongOf = (p, o) => (p.x - o.x) * ax + (p.y - o.y) * ay;
  const acrossOf = (p, o) => (p.x - o.x) * ay - (p.y - o.y) * ax;

  for (const column of columnsOfSailing) {
    const anchorShip = column[0];
    const anchor = anchorShip ? formation.get(anchorShip.id) : null;
    if (!anchor) continue;
    let aheadAlong = null;

    for (const ship of column) {
      const p = positions.get(ship.id);
      const f = formation.get(ship.id);
      if (!p || !f) continue;
      let along = alongOf(p, anchor);

      /*
       * A ship that has reached the enemy line — or whose own engagement has
       * begun, whichever comes first — is in her own action and may go where it
       * takes her. She still counts as the ship ahead for whoever is astern of
       * her, though: the follower must not pass her.
       */
      const inAction = ms > arrivalOf(ship) || engagedAt(ship.id, ms);
      if (!inAction) {
        if (aheadAlong !== null && along > aheadAlong - MIN_STATION_M) {
          along = aheadAlong - MIN_STATION_M;
        }
        // And she stays near her own station across the column's axis.
        let across = acrossOf(p, anchor);
        const stationAcross = acrossOf(f, anchor);
        const drift = across - stationAcross;
        if (Math.abs(drift) > MAX_OFF_AXIS_M) {
          across = stationAcross + Math.sign(drift) * MAX_OFF_AXIS_M;
        }
        p.x = anchor.x + ax * along + ay * across;
        p.y = anchor.y + ay * along - ax * across;
      }
      aheadAlong = along;
    }
  }
}

for (const { positions, formation, ms } of desiredByTime) keepStationInColumn(positions, formation, ms);

// Last word on geometry: no two hulls in the same water.
for (const { positions } of desiredByTime) separateHulls(positions);

/*
 * Integration, time-step by time-step across the whole fleet.
 *
 * Ship by ship would be simpler, but the speed governor moves a vessel away
 * from the position the separation pass chose for her, so the hulls have to be
 * parted again *after* the cap has been applied — which needs every ship's
 * capped position for the same instant at once.
 */
const integrated = new Map(ships.map((s) => [s.id, []]));
const current = new Map();
let prevMs = null;
for (const { hhmm, ms, positions } of desiredByTime) {
  const step = new Map();
  for (const ship of ships) {
    const desired = positions.get(ship.id);
    if (!desired) continue;
    const was = current.get(ship.id);
    let p = { x: desired.x, y: desired.y, heading: desired.heading };
    if (was && prevMs !== null) {
      const dt = (ms - prevMs) / 1000;
      const capM = speedCapKn(ship, ms) * KN_TO_MS * dt;
      const dx = desired.x - was.x;
      const dy = desired.y - was.y;
      const dist = Math.hypot(dx, dy);
      if (dist > capM && dist > 0) {
        p = { x: was.x + (dx / dist) * capM, y: was.y + (dy / dist) * capM, heading: desired.heading };
      }
    }
    step.set(ship.id, p);
  }
  separateHulls(step);
  for (const [id, p] of step) {
    current.set(id, { x: p.x, y: p.y });
    integrated.get(id).push({ hhmm, ms, x: p.x, y: p.y, heading: p.heading });
  }
  prevMs = ms;
}

/*
 * Take the kinks out, then part the hulls again.
 *
 * The formation model can reverse a vessel's course between one keyframe and
 * the next — an engagement changing, a column wearing — and a reversal in the
 * plotted positions is a hull spinning on the chart however carefully the
 * heading is derived afterwards. A light three-point average removes the kink
 * while leaving every position well inside the uncertainty the reconstruction
 * claims; the separation pass then runs again, because smoothing two tracks
 * towards each other can put their hulls together.
 */
for (let round = 0; round < 3; round += 1) {
  for (const points of integrated.values()) {
    if (points.length < 3) continue;
    const smoothed = points.map((p, i) => {
      const before = points[i - 1] ?? p;
      const after = points[i + 1] ?? p;
      return { x: before.x * 0.25 + p.x * 0.5 + after.x * 0.25, y: before.y * 0.25 + p.y * 0.5 + after.y * 0.25 };
    });
    // The ends are left where they were: they are the start and the finish.
    for (let i = 1; i < points.length - 1; i += 1) {
      points[i].x = smoothed[i].x;
      points[i].y = smoothed[i].y;
    }
  }
  for (let i = 0; i < desiredByTime.length; i += 1) {
    const step = new Map();
    for (const [id, points] of integrated) {
      const p = points[i];
      if (p) step.set(id, p);
    }
    /*
     * The pose has to be applied here as well as to the desired positions,
     * because the speed governor and the smoothing above both move ships out of
     * it. This is the same abeam placement, nudging the integrated positions
     * rather than the wanted ones, so that two ships in action are actually
     * drawn broadside to broadside instead of merely near each other.
     */
    /*
     * Station-keeping applies here as well as to the desired positions, and for
     * the same reason the pose does: the speed governor and the smoothing both
     * move ships out of it. Clamping only what was *wanted* left the integrated
     * track free to put Belleisle ahead of Royal Sovereign anyway — the leader
     * is the ship the governor holds back hardest, because she has furthest to
     * go, so her next astern catches her up in exactly the place it matters.
     *
     * It runs *before* the pose, so that a ship who has reached her opponent is
     * laid alongside afterwards rather than being dragged back into a column
     * she has already left.
     */
    keepStationInColumn(step, desiredByTime[i].formation, desiredByTime[i].ms);
    poseEngagements(step, desiredByTime[i].ms);
    separateHulls(step);
  }
  /*
   * And the governor has the last word, as it must: smoothing a corner can
   * lengthen the leg either side of it, and no amount of tidying is allowed to
   * sail a ship of the line faster than she could go.
   */
  for (const ship of ships) {
    const points = integrated.get(ship.id) ?? [];
    for (let i = 1; i < points.length; i += 1) {
      const was = points[i - 1];
      const here = points[i];
      const capM = speedCapKn(ship, here.ms) * KN_TO_MS * ((here.ms - was.ms) / 1000);
      const dx = here.x - was.x;
      const dy = here.y - was.y;
      const dist = Math.hypot(dx, dy);
      if (dist > capM && dist > 0) {
        here.x = was.x + (dx / dist) * capM;
        here.y = was.y + (dy / dist) * capM;
      }
    }
  }
}

const tracks = [];
for (const ship of ships) {
  const points = integrated.get(ship.id) ?? [];
  if (points.length === 0) continue;

  // Headings are settled against the integrated track, not the desired one.
  reconcileHeadings(ship, points);

  const keyframes = points.map((p) => {
    const ll = proj.inverse(p.x, p.y);
    return {
      t: p.hhmm,
      timeMs: p.ms,
      lat: Math.round(ll.lat * 1e5) / 1e5,
      lon: Math.round(ll.lon * 1e5) / 1e5,
      headingDeg: Math.round((((p.heading % 360) + 360) % 360) * 10) / 10,
      uncertaintyRadiusM: UNCERTAINTY_BY_PHASE(p.ms),
      confidence: CONFIDENCE_BY_PHASE(p.ms),
      sources: ['nelson-dispatch', 'adkin-2005', 'rmg-timeline'],
    };
  });
  tracks.push({ shipId: ship.id, keyframes });
}

/* ------------------------------------------------------------------ */
/* 4. Dispatches                                                       */
/* ------------------------------------------------------------------ */

const NATION_OF = (id) => byId.get(id)?.nationAtBattle ?? null;

const dispatches = events
  .filter((e) => e.dispatch)
  .map((e) => ({
    id: `dsp-${e.id}`,
    eventId: e.id,
    timeMs: e.timeMs,
    time: e.time,
    precision: e.precision,
    category: e.category,
    type: e.type,
    text: e.dispatch,
    detail: e.detail ?? null,
    quotation: e.quotation ?? null,
    // Readings the sources disagree on, carried through so the dispatch can
    // show the disagreement rather than presenting one reading as settled.
    alternatives: e.alternatives ?? null,
    shipIds: e.ships ?? [],
    primaryShipId: e.primaryShip ?? null,
    primaryShipNation: e.primaryShip ? NATION_OF(e.primaryShip) : null,
    sources: e.sources,
    confidence: e.confidence,
    marker: Boolean(e.marker),
  }));

for (const d of dispatches) {
  if (d.text.length > 320) {
    throw new Error(`Dispatch ${d.id} is ${d.text.length} characters; the limit is 320.`);
  }
}

/* ------------------------------------------------------------------ */
/* 5. Write                                                            */
/* ------------------------------------------------------------------ */

const counts = {
  british: ships.filter((s) => s.isShipOfTheLine && s.nationAtBattle === 'British').length,
  french: ships.filter((s) => s.isShipOfTheLine && s.nationAtBattle === 'French').length,
  spanish: ships.filter((s) => s.isShipOfTheLine && s.nationAtBattle === 'Spanish').length,
  shipsOfTheLine: ships.filter((s) => s.isShipOfTheLine).length,
  supportVessels: ships.filter((s) => !s.isShipOfTheLine).length,
};

console.log('Building processed dataset');
write('ships.json', {
  metadata: {
    dataVersion: battle.dataVersion,
    generatedBy: 'scripts/build-data.mjs',
    counts,
    unknownPlaceholder: UNKNOWN,
    sourceArticle: importData.metadata.sourceArticle,
  },
  ships,
});

write('timeline.json', {
  metadata: {
    dataVersion: battle.dataVersion,
    date: battle.date,
    startMs: t('05:30'),
    endMs: t('18:00'),
    confidenceLevels: eventsFile.confidenceLevels,
  },
  battle,
  events,
  aftermathEvents: eventsFile.aftermathEvents,
  engagements: engagements.map((e) => {
    const copy = { ...e };
    delete copy.index;
    return copy;
  }),
});

write('tracks.json', {
  metadata: {
    dataVersion: battle.dataVersion,
    projection: battle.geography.projection,
    reconstructionSeed: RECONSTRUCTION_SEED,
    model: MODEL,
    keyframeTimes: KEYFRAME_TIMES,
    note:
      'Keyframe positions are an evidence-based reconstruction, not a record. Fleet order, division, ' +
      'engagement pairings and the documented events are historical; the metre-level position of any ' +
      'vessel at any minute is not, and every keyframe carries an uncertainty radius and confidence rating.',
  },
  tracks,
}, true);

write('dispatches.json', { metadata: { dataVersion: battle.dataVersion, count: dispatches.length }, dispatches });
write('sources.json', sources);

console.log('  ship counts:', JSON.stringify(counts));
console.log(`  events: ${events.length}, dispatches: ${dispatches.length}, engagements: ${engagements.length}`);
console.log(`  keyframes: ${tracks.reduce((a, x) => a + x.keyframes.length, 0)}`);
