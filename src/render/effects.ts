import { rand01, randSigned } from '@/sim/rng';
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
