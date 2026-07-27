import { hashString, rand01, randSigned } from '@/sim/rng';
import { firepowerFactor, type FleetState } from '@/sim/state';
import type { Engagement } from '@/types/data';

/**
 * Combat effects.
 *
 * The whole effect system is a **pure function of the historical timestamp**.
 * Nothing accumulates: there is no particle list that is stepped forward, no
 * emitter state, no counter. Given a timestamp we compute which broadsides have
 * been fired recently, and each broadside's smoke, flash and splashes are
 * derived from a hash of (engagement, broadside number, particle number). That
 * is what makes scrubbing backwards reproduce exactly the same scene, and what
 * makes the effects free of any historical influence — firing never decides an
 * outcome, it only illustrates a documented engagement.
 */

/** A well-drilled crew of 1805 could fire a full broadside roughly this often. */
export const BROADSIDE_INTERVAL_MS = 105_000;
/** Broadsides are staggered by up to this much so ships do not fire in lockstep. */
export const BROADSIDE_JITTER_MS = 45_000;
/** How long a puff of black-powder smoke stays visible. */
export const SMOKE_LIFETIME_MS = 165_000;
export const FLASH_LIFETIME_MS = 900;
export const SPLASH_LIFETIME_MS = 2600;

export interface Broadside {
  engagementIndex: number;
  shotIndex: number;
  /** Historical time the broadside was fired. */
  firedAtMs: number;
  /** Which ship fired. */
  shipId: string;
  targetId: string;
  intensity: number;
}

/**
 * Every broadside fired in `[fromMs, toMs]`.
 *
 * The set depends only on the engagement list and the window, so it is the same
 * whether the timeline arrived here forwards, backwards or by a scrub.
 */
export function broadsidesInWindow(
  engagements: readonly Engagement[],
  fleet: FleetState,
  fromMs: number,
  toMs: number,
): Broadside[] {
  const out: Broadside[] = [];
  for (let e = 0; e < engagements.length; e += 1) {
    const eng = engagements[e] as Engagement;
    const overlapStart = Math.max(eng.startMs, fromMs);
    const overlapEnd = Math.min(eng.endMs, toMs);
    if (overlapEnd < overlapStart) continue;

    const interval = BROADSIDE_INTERVAL_MS / Math.max(0.2, eng.intensity);
    const firstShot = Math.floor((overlapStart - eng.startMs) / interval) - 1;
    const lastShot = Math.ceil((overlapEnd - eng.startMs) / interval) + 1;

    for (let k = Math.max(0, firstShot); k <= lastShot; k += 1) {
      const jitter = randSigned(e, k, 0) * BROADSIDE_JITTER_MS * 0.5;
      const firedAtMs = eng.startMs + k * interval + jitter;
      if (firedAtMs < overlapStart || firedAtMs > overlapEnd) continue;

      // Both ships fire, on alternating half-intervals, if they still can.
      for (const [shipId, targetId, phase] of [
        [eng.a, eng.b, 0],
        [eng.b, eng.a, interval * 0.5],
      ] as const) {
        const state = fleet.get(shipId);
        if (!state) continue;
        const power = firepowerFactor(state);
        if (power <= 0) continue;
        const at = firedAtMs + phase;
        if (at < fromMs || at > toMs) continue;
        out.push({
          engagementIndex: e,
          shotIndex: k,
          firedAtMs: at,
          shipId,
          targetId,
          intensity: eng.intensity * power,
        });
      }
    }
  }
  return out;
}

export interface SmokePuff {
  /** Offset from the firing ship in metres, before wind drift. */
  offsetX: number;
  offsetY: number;
  /** Radius in metres. */
  radiusM: number;
  alpha: number;
  /** 0..1 through its life. */
  age: number;
  dark: number;
}

/**
 * Expand a broadside into smoke puffs at the current timestamp.
 * Wind drift uses the documented battle wind, so the smoke lies down-wind.
 */
export function smokeFor(
  broadside: Broadside,
  nowMs: number,
  windDirFromDeg: number,
  windSpeedMs: number,
  density: number,
): SmokePuff[] {
  const ageMs = nowMs - broadside.firedAtMs;
  if (ageMs < 0 || ageMs > SMOKE_LIFETIME_MS) return [];
  const age = ageMs / SMOKE_LIFETIME_MS;
  const count = Math.max(1, Math.round(4 * density * broadside.intensity));
  // Wind *from* WNW blows *towards* ESE.
  const towards = ((windDirFromDeg + 180) * Math.PI) / 180;
  const driftX = Math.sin(towards) * windSpeedMs * (ageMs / 1000);
  const driftY = Math.cos(towards) * windSpeedMs * (ageMs / 1000);

  const puffs: SmokePuff[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = rand01(broadside.engagementIndex, broadside.shotIndex, i) * Math.PI * 2;
    const r = 12 + rand01(broadside.engagementIndex, broadside.shotIndex, i + 200) * 34;
    const growth = 26 + age * 130;
    puffs.push({
      offsetX: Math.cos(a) * r + driftX,
      offsetY: Math.sin(a) * r + driftY,
      radiusM: growth * (0.7 + rand01(broadside.engagementIndex, broadside.shotIndex, i + 400) * 0.6),
      alpha: Math.max(0, (1 - age) ** 1.6) * 0.55,
      age,
      dark: rand01(broadside.engagementIndex, broadside.shotIndex, i + 600),
    });
  }
  return puffs;
}

export interface Splash {
  offsetX: number;
  offsetY: number;
  radiusM: number;
  alpha: number;
}

/** Near-miss splashes around the target. Purely visual; never damages anything. */
export function splashesFor(broadside: Broadside, nowMs: number, density: number): Splash[] {
  const ageMs = nowMs - broadside.firedAtMs - 700; // shot flight time
  if (ageMs < 0 || ageMs > SPLASH_LIFETIME_MS) return [];
  const age = ageMs / SPLASH_LIFETIME_MS;
  const count = Math.max(1, Math.round(3 * density));
  const out: Splash[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      offsetX: randSigned(broadside.engagementIndex, broadside.shotIndex, i + 800) * 55,
      offsetY: randSigned(broadside.engagementIndex, broadside.shotIndex, i + 900) * 55,
      radiusM: 4 + age * 9,
      alpha: (1 - age) * 0.55,
    });
  }
  return out;
}

/** Muzzle-flash intensity for a broadside, 0 when it has passed. */
export function flashFor(broadside: Broadside, nowMs: number): number {
  const ageMs = nowMs - broadside.firedAtMs;
  if (ageMs < 0 || ageMs > FLASH_LIFETIME_MS) return 0;
  return (1 - ageMs / FLASH_LIFETIME_MS) ** 2 * broadside.intensity;
}

/**
 * Firing arc check.
 *
 * A ship of the line fires from her broadside batteries, not through her bow or
 * stern. The target must lie between 25° and 155° from the bow on either side.
 */
export function withinFiringArc(shipHeadingDeg: number, bearingToTargetDeg: number): 'port' | 'starboard' | null {
  let rel = (bearingToTargetDeg - shipHeadingDeg) % 360;
  if (rel < 0) rel += 360;
  if (rel >= 25 && rel <= 155) return 'starboard';
  if (rel >= 205 && rel <= 335) return 'port';
  return null;
}

export const EFFECT_DENSITY: Record<'low' | 'medium' | 'high', number> = {
  low: 0.35,
  medium: 1,
  high: 1.7,
};

/** Hard cap on simultaneously drawn smoke puffs so the chart stays usable. */
export const MAX_SMOKE_PUFFS = 900;

/* ------------------------------------------------------------------ */
/* Fire                                                                */
/* ------------------------------------------------------------------ */

export interface FlameParticle {
  /**
   * Offset from the vessel's position in **hull-local** metres: `offsetY` runs
   * along the keel from stern to bow, `offsetX` across her beam. A renderer
   * must rotate these by the vessel's heading before placing them, or the fire
   * will lie across a ship that is not heading north. (The smoke offsets are
   * world-relative: they are wind drift, which does not care which way she
   * points.)
   */
  offsetX: number;
  offsetY: number;
  radiusM: number;
  alpha: number;
  /** 1 = white-hot core, 0 = the dull red edge of the flame. */
  heat: number;
}

export interface FireEffect {
  /** The burning hull itself: a flickering pool of flame. */
  flames: FlameParticle[];
  /** The column of smoke going up and away downwind. */
  smoke: SmokePuff[];
  /** Overall glow on the water around the hull, 0–1. */
  glow: number;
}

/** How often the flame re-seeds. Slow enough to read, fast enough to look alive. */
const FLICKER_MS = 110;
/** How long a puff of the fire's own smoke lives. */
const FIRE_SMOKE_LIFETIME_MS = 30_000;

/**
 * A burning ship.
 *
 * Like every other effect here this is a pure function of the historical
 * timestamp: the flicker comes from hashing a quantised frame number rather
 * than from any accumulated emitter state, so scrubbing back to 16:20 shows the
 * same flames it showed on the way forward. Only one vessel in this
 * reconstruction burns — Achille, from about four o'clock until she blew up —
 * and the fire is drawn from her documented state, not invented.
 *
 * `intensity` runs 0→1 as the fire takes hold, so it can be faded up from the
 * moment the fire is first recorded rather than appearing at full blaze.
 */
export function fireFor(
  shipId: string,
  nowMs: number,
  options: {
    lengthM: number;
    beamM: number;
    density: number;
    windDirFromDeg: number;
    windSpeedMs: number;
    intensity?: number;
    reducedMotion?: boolean;
  },
): FireEffect {
  const { lengthM, beamM, density, windDirFromDeg, windSpeedMs } = options;
  const intensity = Math.max(0, Math.min(1, options.intensity ?? 1));
  const seed = hashString(shipId);
  if (intensity <= 0) return { flames: [], smoke: [], glow: 0 };

  // Reduced motion keeps the fire — it is historical information — but holds it
  // still: a steady glow and a single plume rather than anything that flickers.
  const still = options.reducedMotion === true;
  const frame = still ? 0 : Math.floor(nowMs / FLICKER_MS);

  const flameCount = Math.max(2, Math.round((still ? 3 : 9) * density * intensity));
  const flames: FlameParticle[] = [];
  for (let i = 0; i < flameCount; i += 1) {
    // Each flame keeps its station along the hull and flickers in place.
    const along = (rand01(seed, i, 11) - 0.5) * lengthM * 0.8;
    const across = (rand01(seed, i, 12) - 0.5) * beamM * 0.9;
    const flicker = still ? 0.5 : rand01(seed, frame, i);
    const heat = 0.25 + 0.75 * rand01(seed, i, 13);
    flames.push({
      offsetX: across + (still ? 0 : randSigned(seed, frame, i + 40) * beamM * 0.2),
      offsetY: along + (still ? 0 : randSigned(seed, frame, i + 80) * lengthM * 0.06),
      radiusM: (beamM * 0.32 + flicker * beamM * 0.5) * (0.6 + intensity * 0.6),
      alpha: (0.45 + flicker * 0.45) * intensity,
      heat,
    });
  }

  /*
   * The smoke column. Each puff has a fixed phase offset, so as the timestamp
   * advances they march downwind in a continuous stream instead of appearing
   * and vanishing together.
   */
  const towards = ((windDirFromDeg + 180) * Math.PI) / 180;
  const puffCount = Math.max(2, Math.round((still ? 3 : 10) * density * intensity));
  const smoke: SmokePuff[] = [];
  for (let i = 0; i < puffCount; i += 1) {
    const phase = still
      ? (i + 0.5) / puffCount
      : ((nowMs / FIRE_SMOKE_LIFETIME_MS + rand01(seed, i, 21)) % 1 + 1) % 1;
    const driftS = phase * (FIRE_SMOKE_LIFETIME_MS / 1000);
    const wander = randSigned(seed, i, 22) * 30 * phase;
    smoke.push({
      offsetX: Math.sin(towards) * windSpeedMs * driftS + wander,
      offsetY: Math.cos(towards) * windSpeedMs * driftS + randSigned(seed, i, 23) * 20 * phase,
      radiusM: (beamM * 0.6 + phase * 240) * (0.7 + rand01(seed, i, 24) * 0.6),
      alpha: (1 - phase) ** 1.3 * 0.5 * intensity,
      age: phase,
      dark: 0.8, // A ship on fire makes far blacker smoke than her guns do.
    });
  }

  const pulse = still ? 0.7 : 0.7 + 0.3 * Math.sin((nowMs / 700) * Math.PI * 2);
  return { flames, smoke, glow: intensity * pulse };
}

/**
 * How far a fire has taken hold, 0→1 over four minutes from the moment it was
 * recorded, so a ship catches fire rather than igniting all at once.
 */
export const FIRE_TAKE_HOLD_MS = 240_000;

export function fireIntensity(state: { status: string; lastChangeMs: number | null }, nowMs: number): number {
  if (state.status !== 'on-fire') return 0;
  if (state.lastChangeMs === null) return 1;
  return Math.max(0, Math.min(1, (nowMs - state.lastChangeMs) / FIRE_TAKE_HOLD_MS));
}

/**
 * Point-blank range, and the outside edge of it.
 *
 * Trafalgar was fought at appallingly close quarters — Victory raked
 * Bucentaure's stern from a few yards, and much of the action was inside a
 * cable. A 32-pounder could throw a ball well over a mile at extreme
 * elevation, but nothing aimed. `POINT_BLANK_M` is the range within which a
 * broadside is drawn at full weight; beyond `GUNNERY_LIMIT_M` no gunfire is
 * drawn at all.
 */
export const POINT_BLANK_M = 500;
export const GUNNERY_LIMIT_M = 1200;

/** 1 within point-blank range, tapering to 0 at the limit of aimed fire. */
export function gunneryCarry(rangeM: number): number {
  if (rangeM <= POINT_BLANK_M) return 1;
  if (rangeM >= GUNNERY_LIMIT_M) return 0;
  return 1 - (rangeM - POINT_BLANK_M) / (GUNNERY_LIMIT_M - POINT_BLANK_M);
}
