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
  /**
   * A documented salvo, not a generated one.
   *
   * The model produces broadsides from an engagement's start plus a jitter, and
   * the placement then drops any the reconstructed geometry cannot support.
   * That is right for the thousands of rounds nobody recorded, and wrong for
   * the handful that are: the first shots of the battle are documented as
   * Fougueux at about ten to twelve, and left to itself the model opened
   * eleven minutes late with Royal Sovereign firing first. An anchored salvo
   * fires when the record says, from the ship the record names, and is not
   * subject to the range and firing-arc filters — the evidence outranks the
   * reconstruction that disagrees with it.
   */
  anchored?: boolean;
}

/** Shot index used for a documented salvo, so it can never collide with k >= 0. */
export const ANCHORED_SHOT_INDEX = -1;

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

    /*
     * The documented opening salvo comes first, and comes whatever the model
     * would otherwise have produced.
     */
    const salvo = eng.openingSalvo;
    if (salvo && salvo.atMs >= fromMs && salvo.atMs <= toMs) {
      const firerId = salvo.by;
      const targetId = firerId === eng.a ? eng.b : eng.a;
      const state = fleet.get(firerId);
      if (state && firepowerFactor(state) > 0) {
        out.push({
          engagementIndex: e,
          shotIndex: ANCHORED_SHOT_INDEX,
          firedAtMs: salvo.atMs,
          shipId: firerId,
          targetId,
          intensity: salvo.intensity,
          anchored: true,
        });
      }
    }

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
      // Nothing generated may precede a documented opening salvo.
      if (salvo && firedAtMs < salvo.atMs) continue;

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
  /**
   * How brightly the puff is lit from within, 0–1.
   *
   * Powder smoke is not a grey ball: for the moment the charge burns, the cloud
   * it is making is lit from inside by its own flash. This decays within a
   * second or so of firing, after which the puff is only smoke.
   */
  lit: number;
}

/** How long a puff of powder smoke stays lit from within by its own flash. */
export const SMOKE_LIT_MS = 1400;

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
      lit: Math.max(0, 1 - ageMs / SMOKE_LIT_MS) ** 2,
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
  const ageMs = nowMs - broadside.firedAtMs - SHOT_FLIGHT_MS;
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

/* ------------------------------------------------------------------ */
/* The rolling broadside                                              */
/* ------------------------------------------------------------------ */

/**
 * A broadside was not one bang.
 *
 * Gun captains fired in succession along the deck — usually from forward aft,
 * sometimes the other way — so what an observer saw was a ripple of flame
 * running the length of the ship over a few seconds, each port throwing its own
 * jet of flame and smoke. Drawing it as a single rectangle down the ship's side
 * was the one place in this renderer where a thing was shown as it never
 * looked.
 *
 * The ripple, like everything else here, is a pure function of the timestamp:
 * which port fires when comes from the broadside's own hash, so a scrub back
 * reproduces the same sequence of flashes.
 */

/** How long the ripple takes to run the length of the gun deck. */
export const BROADSIDE_ROLL_MS = 3400;
/** How long one gunport's flash lasts. */
export const GUNPORT_FLASH_MS = 620;

export interface GunportFlash {
  /** Hull-local metres: `offsetY` along the keel, `offsetX` across the beam. */
  offsetX: number;
  offsetY: number;
  radiusM: number;
  alpha: number;
  /** 1 = the white heart of the flash, 0 = its dull outer edge. */
  heat: number;
}

/** How many ports a side shows, from her length. Two-deckers show both tiers. */
export function gunportCount(lengthM: number, decks: number): number {
  return Math.max(4, Math.min(15, Math.round(lengthM / 4.6))) * Math.max(1, Math.min(2, decks - 1));
}

/**
 * The gunports alight at this instant, in hull-local metres.
 *
 * `side` is +1 to starboard, -1 to port.
 */
export function gunportFlashesFor(
  broadside: Broadside,
  nowMs: number,
  options: { lengthM: number; beamM: number; decks: number; side: 1 | -1; density: number },
): GunportFlash[] {
  const { lengthM, beamM, decks, side, density } = options;
  const sinceMs = nowMs - broadside.firedAtMs;
  if (sinceMs < 0 || sinceMs > BROADSIDE_ROLL_MS + GUNPORT_FLASH_MS) return [];

  const e = broadside.engagementIndex;
  const k = broadside.shotIndex;
  const ports = Math.max(2, Math.round(gunportCount(lengthM, decks) * Math.min(1, 0.5 + density * 0.5)));
  // Half the time she fires from forward aft, half the time from aft forward.
  const forwardAft = rand01(e, k, 31) < 0.5;

  const out: GunportFlash[] = [];
  for (let p = 0; p < ports; p += 1) {
    const along = ports === 1 ? 0.5 : p / (ports - 1);
    const order = forwardAft ? 1 - along : along;
    const jitter = rand01(e, k, p + 300) * 0.12;
    const firedAt = (order + jitter) * BROADSIDE_ROLL_MS;
    const age = sinceMs - firedAt;
    if (age < 0 || age > GUNPORT_FLASH_MS) continue;
    const fade = (1 - age / GUNPORT_FLASH_MS) ** 2;
    // Ports run between the bow and stern chase positions, not right to the ends.
    const keelM = (-0.36 + along * 0.72) * lengthM;
    // The jet of flame stands out from the ship's side.
    const reach = beamM * (0.55 + fade * 0.5);
    out.push({
      offsetX: side * reach,
      offsetY: keelM,
      radiusM: beamM * (0.16 + 0.2 * fade) * (0.8 + rand01(e, k, p + 500) * 0.4),
      alpha: fade * 0.9 * Math.min(1, broadside.intensity + 0.35),
      heat: 0.55 + 0.45 * fade,
    });
  }
  return out;
}

/**
 * How lit the ship's own side is by her guns, 0–1: the glow that washes over
 * the hull while the ripple is running.
 */
export function broadsideGlow(broadside: Broadside, nowMs: number): number {
  const sinceMs = nowMs - broadside.firedAtMs;
  if (sinceMs < 0 || sinceMs > BROADSIDE_ROLL_MS + GUNPORT_FLASH_MS) return 0;
  const through = sinceMs / (BROADSIDE_ROLL_MS + GUNPORT_FLASH_MS);
  return Math.sin(through * Math.PI) * Math.min(1, broadside.intensity);
}

/* ------------------------------------------------------------------ */
/* Hull impacts                                                        */
/* ------------------------------------------------------------------ */

/**
 * What a ball did when it arrived.
 *
 * Round shot killed mostly by the splinters it drove out of the ship's own
 * timbers, and that — not fire and flame — is what the men who wrote about it
 * described. Splashes were already drawn for the shot that missed; nothing at
 * all was drawn for the shot that hit, which left the target looking untouched
 * through five hours of close action.
 *
 * These are illustration only. Nothing here decides an outcome: how badly a
 * ship was hurt comes from the documented damage events and nowhere else. No
 * tracer or flight path is drawn, because a round shot in flight was not
 * visible.
 */

/** Flight time of a ball at these ranges, matching the splashes. */
export const SHOT_FLIGHT_MS = 700;
export const IMPACT_LIFETIME_MS = 1500;

export interface HullImpact {
  /** Hull-local metres on the *target*. */
  offsetX: number;
  offsetY: number;
  radiusM: number;
  alpha: number;
  /** Splinters thrown out of the timbers, as hull-local vectors from the hit. */
  splinters: { dx: number; dy: number; alpha: number }[];
}

/**
 * The strikes on the target from one broadside, at this instant.
 *
 * `side` is which side of the target was struck: +1 starboard, -1 port.
 */
export function impactsFor(
  broadside: Broadside,
  nowMs: number,
  options: { lengthM: number; beamM: number; side: 1 | -1; density: number },
): HullImpact[] {
  const { lengthM, beamM, side, density } = options;
  const ageMs = nowMs - broadside.firedAtMs - SHOT_FLIGHT_MS;
  if (ageMs < 0 || ageMs > IMPACT_LIFETIME_MS) return [];
  const age = ageMs / IMPACT_LIFETIME_MS;
  const fade = (1 - age) ** 1.5;

  const e = broadside.engagementIndex;
  const k = broadside.shotIndex;
  const count = Math.max(1, Math.round(3 * density * Math.min(1, broadside.intensity + 0.3)));
  const out: HullImpact[] = [];
  for (let i = 0; i < count; i += 1) {
    const along = (rand01(e, k, i + 700) - 0.5) * lengthM * 0.75;
    const splinters: { dx: number; dy: number; alpha: number }[] = [];
    const splinterCount = Math.max(2, Math.round(4 * density));
    for (let s = 0; s < splinterCount; s += 1) {
      // Splinters are driven inboard and outward from the strike, and travel
      // furthest just after the hit.
      const a = (rand01(e, k, i * 13 + s + 1100) - 0.5) * Math.PI * 1.1;
      const reach = beamM * (0.5 + rand01(e, k, i * 13 + s + 1300) * 1.4) * Math.min(1, age * 3.5);
      splinters.push({
        dx: side * Math.cos(a) * reach,
        dy: Math.sin(a) * reach,
        alpha: fade * 0.7,
      });
    }
    out.push({
      offsetX: side * beamM * 0.42,
      offsetY: along,
      radiusM: beamM * (0.1 + 0.12 * fade),
      alpha: fade * 0.85,
      splinters,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Achille: the magazine, and the wreck                                */
/* ------------------------------------------------------------------ */

/**
 * The one ship destroyed outright on 21 October.
 *
 * The French Achille burned from about four o'clock, and at about half past
 * five the fire reached her magazine and she blew up; boats from the British
 * ships and the frigates picked perhaps a quarter of her people out of the
 * water. Previously the reconstruction applied `exploded` and `sunk` at the
 * same instant and the renderer dropped her on the spot, so the whole event was
 * a ship vanishing between two frames.
 *
 * The sequence below is drawn from the moment of the explosion and runs on the
 * historical clock like everything else, so it plays at whatever rate the
 * timeline is running and rewinds exactly. The timings are visual: the flash
 * and the fireball are of the order of the seconds such a thing takes, and the
 * wreck is given the few minutes it took her to go.
 */

/** The white flash of the magazine going up. */
export const MAGAZINE_FLASH_MS = 2_600;
/** Fireball, shock ring and the fall of the spars. */
export const EXPLOSION_MS = 75_000;
/** From the explosion to the last of her under water. */
export const WRECK_SETTLE_MS = 420_000;

export interface Debris {
  /** World-relative metres from the wreck: debris does not turn with a hull. */
  offsetX: number;
  offsetY: number;
  radiusM: number;
  alpha: number;
  /** A spar or a length of yard, drawn as a tumbling line rather than a dot. */
  spar: boolean;
  /** Rotation of a spar, radians. */
  angle: number;
}

export interface ExplosionEffect {
  /** The white of the magazine itself, 0–1. */
  flash: number;
  /** The fireball, as flame particles in world-relative metres. */
  fireball: FlameParticle[];
  /** Radius of the expanding ring of disturbed water, metres; 0 when past. */
  shockRingM: number;
  shockAlpha: number;
  debris: Debris[];
  smoke: SmokePuff[];
  /** Light thrown on to everything around her, 0–1. */
  glow: number;
}

/**
 * The explosion at `ageMs` after the magazine went up.
 *
 * Returns `null` once there is nothing left to draw.
 */
export function explosionFor(
  shipId: string,
  ageMs: number,
  options: {
    lengthM: number;
    beamM: number;
    density: number;
    windDirFromDeg: number;
    windSpeedMs: number;
    reducedMotion?: boolean;
  },
): ExplosionEffect | null {
  const { lengthM, beamM, density, windDirFromDeg, windSpeedMs } = options;
  if (ageMs < 0 || ageMs > EXPLOSION_MS) return null;
  const seed = hashString(shipId);
  const still = options.reducedMotion === true;
  const t = ageMs / EXPLOSION_MS;

  const flash = Math.max(0, 1 - ageMs / MAGAZINE_FLASH_MS) ** 2;

  // The fireball climbs and spreads, then burns out.
  const fireball: FlameParticle[] = [];
  const ballLife = Math.max(0, 1 - t * 2.6);
  const ballCount = ballLife > 0 ? Math.max(3, Math.round((still ? 6 : 18) * density)) : 0;
  for (let i = 0; i < ballCount; i += 1) {
    const a = rand01(seed, i, 41) * Math.PI * 2;
    const spread = lengthM * (0.3 + t * 4.5) * (0.4 + rand01(seed, i, 42) * 0.8);
    fireball.push({
      offsetX: Math.cos(a) * spread,
      offsetY: Math.sin(a) * spread,
      radiusM: lengthM * (0.22 + t * 0.9) * (0.5 + rand01(seed, i, 43) * 0.9),
      alpha: ballLife * (0.5 + rand01(seed, i, 44) * 0.5),
      heat: Math.max(0, 1 - t * 3) * (0.5 + rand01(seed, i, 45) * 0.5),
    });
  }

  // A ring of disturbed water running out from the hull.
  const shockT = Math.min(1, ageMs / 9_000);
  const shockRingM = shockT < 1 ? lengthM * (0.5 + shockT * 9) : 0;
  const shockAlpha = shockT < 1 ? (1 - shockT) ** 1.5 * 0.5 : 0;

  /*
   * Spars, boats, gratings and men were thrown up and came down over the next
   * minute. Each piece keeps a fixed bearing and initial speed and is brought
   * back down on a parabola, so the fall is the same every time it is watched.
   */
  const debris: Debris[] = [];
  const debrisCount = Math.max(4, Math.round((still ? 8 : 26) * density));
  for (let i = 0; i < debrisCount; i += 1) {
    const flightMs = 12_000 + rand01(seed, i, 51) * 34_000;
    const f = ageMs / flightMs;
    if (f > 1) continue;
    const a = rand01(seed, i, 52) * Math.PI * 2;
    const reach = lengthM * (1.2 + rand01(seed, i, 53) * 9);
    // Height is not drawn directly; it lifts the piece and makes it larger.
    const lift = Math.sin(Math.min(1, f) * Math.PI);
    const spar = rand01(seed, i, 54) < 0.4;
    debris.push({
      offsetX: Math.cos(a) * reach * f,
      offsetY: Math.sin(a) * reach * f,
      radiusM: (spar ? beamM * 0.55 : beamM * 0.16) * (0.6 + lift * 0.8),
      alpha: Math.max(0, 1 - f) ** 0.8 * 0.85,
      spar,
      angle: a + (still ? 0 : f * (2 + rand01(seed, i, 55) * 5)),
    });
  }

  // The column of smoke she left, which stood over the fleet afterwards.
  const towards = ((windDirFromDeg + 180) * Math.PI) / 180;
  const smoke: SmokePuff[] = [];
  const puffCount = Math.max(4, Math.round((still ? 8 : 22) * density));
  for (let i = 0; i < puffCount; i += 1) {
    const born = rand01(seed, i, 61) * EXPLOSION_MS * 0.35;
    const life = ageMs - born;
    if (life < 0) continue;
    const phase = Math.min(1, life / (EXPLOSION_MS * 1.2));
    const driftS = life / 1000;
    smoke.push({
      offsetX: Math.sin(towards) * windSpeedMs * driftS + randSigned(seed, i, 62) * lengthM * 3 * phase,
      offsetY: Math.cos(towards) * windSpeedMs * driftS + randSigned(seed, i, 63) * lengthM * 3 * phase,
      radiusM: lengthM * (0.6 + phase * 6) * (0.6 + rand01(seed, i, 64) * 0.7),
      alpha: (1 - phase) ** 1.2 * 0.6,
      age: phase,
      dark: 0.9,
      lit: Math.max(0, 1 - life / 6_000) * 0.9,
    });
  }

  return {
    flash,
    fireball,
    shockRingM,
    shockAlpha,
    debris,
    smoke,
    glow: Math.max(flash, Math.max(0, 1 - t * 2.2) * 0.8),
  };
}

export interface WreckState {
  /** How much of her is still above water, 1 → 0. */
  afloat: number;
  /** Opacity of the hull as she goes. */
  alpha: number;
  /** She went down by the head and heeled as she went. */
  listDeg: number;
  /** She was still burning as she settled. */
  burning: number;
}

/**
 * A destroyed hull settling, `ageMs` after she was destroyed.
 *
 * Returns `null` once she is gone, which is when the renderer stops drawing her
 * at all — the same moment the reconstruction has always considered her sunk.
 */
export function wreckFor(ageMs: number): WreckState | null {
  if (ageMs < 0) return null;
  if (ageMs > WRECK_SETTLE_MS) return null;
  const t = ageMs / WRECK_SETTLE_MS;
  return {
    afloat: (1 - t) ** 0.7,
    alpha: Math.min(1, (1 - t) ** 0.55),
    listDeg: Math.min(38, t * 46),
    burning: Math.max(0, 1 - t * 1.6),
  };
}

/* ------------------------------------------------------------------ */
/* Water and weather                                                   */
/* ------------------------------------------------------------------ */

/**
 * The swell.
 *
 * There was almost no wind at Trafalgar and a heavy westerly swell — the
 * forerunner of the gale that wrecked most of the prizes over the following
 * week — and it is the one part of the sea state that every account mentions.
 * The crests are drawn as a slow procession running with the swell.
 *
 * The period below is in *historical* time, and is far longer than a real
 * ocean swell. That is deliberate: every effect in this renderer is a function
 * of the historical clock, which normally runs at 120× to 300×, so a nine-second
 * swell would be a flicker. At these periods the sea reads correctly at
 * playback speed, and at 1× it is simply a calm sea, which is also correct.
 */
export const SWELL_PERIOD_MS = 300_000;
export const SWELL_SPACING_M = 260;

/** How far the crests have travelled, in metres, at this instant. */
export function swellPhaseM(nowMs: number): number {
  return ((nowMs % SWELL_PERIOD_MS) / SWELL_PERIOD_MS) * SWELL_SPACING_M;
}

/**
 * A vessel's roll, -1 to 1, from the swell passing under her.
 *
 * Each hull has her own phase, so a line of ships rolls raggedly rather than
 * together. A wreck or a dismasted hulk rolls more heavily than a ship under
 * command, which is why the caller passes a factor.
 */
export function shipRoll(shipId: string, nowMs: number, reducedMotion = false): number {
  if (reducedMotion) return 0;
  const phase = (hashString(shipId) % 1000) / 1000;
  return Math.sin(((nowMs / SWELL_PERIOD_MS) * 2 + phase) * Math.PI * 2);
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

/* ------------------------------------------------------------------ */
/* Placing a broadside                                                 */
/* ------------------------------------------------------------------ */

/**
 * A broadside that has been checked against the geometry.
 *
 * `firerSide` is the side she fired from and `targetSide` the side of the
 * target that was struck, both +1 for starboard and -1 for port.
 *
 * This test used to live inside the scene builder, so the renderer applied it
 * and the sound did not: the audio worked straight from `broadsidesInWindow`,
 * and a pairing the chart had ruled out — out of range, or bearing through her
 * own bow — was still heard firing, and still heard hitting something that
 * was never drawn being hit. One placement, consumed by both, is the fix.
 */
export interface PlacedBroadside {
  broadside: Broadside;
  firerSide: 1 | -1;
  targetSide: 1 | -1;
  /** Range in metres at the moment of firing. */
  rangeM: number;
}

/** Where a vessel is and which way she is pointing, in world metres. */
export interface VesselPlacement {
  x: number;
  y: number;
  headingDeg: number;
}

/**
 * Every broadside in the window that the geometry actually supports.
 *
 * A ship does not fire through her own bow or stern, and she does not fire at
 * a ship that is not there: the engagement list is documented, the positions
 * are reconstructed, and where the two disagree — usually a pairing recorded as
 * fighting all afternoon that this chart has several kilometres apart — the
 * broadside is dropped rather than drawn, or sounded, into empty water.
 */
export function placeGunnery(
  engagements: readonly Engagement[],
  fleet: FleetState,
  fromMs: number,
  toMs: number,
  locate: (shipId: string) => VesselPlacement | null,
): PlacedBroadside[] {
  const out: PlacedBroadside[] = [];
  for (const b of broadsidesInWindow(engagements, fleet, fromMs, toMs)) {
    const firer = locate(b.shipId);
    const target = locate(b.targetId);
    if (!firer || !target) continue;
    const dx = target.x - firer.x;
    const dy = target.y - firer.y;
    const bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
    const rangeM = Math.hypot(dx, dy);
    /*
     * A documented salvo is drawn and sounded whatever the geometry says. At
     * 11:50 this reconstruction has Fougueux and Royal Sovereign about 1 560 m
     * apart — beyond the range at which generated gunfire is drawn — and the
     * record says she fired. The record wins; the reconstruction is what is
     * uncertain here, not the event.
     */
    const side = withinFiringArc(firer.headingDeg, bearing) ?? (b.anchored ? 'starboard' : null);
    if (!side) continue;
    const carry = b.anchored ? 1 : gunneryCarry(rangeM);
    if (carry <= 0) continue;

    /*
     * Which side of the target took it. A ship lying square to her opponent is
     * hit on the side that bears; a ship being raked from ahead or astern is
     * hit on whichever side the shot came from, which is what the sign of the
     * relative bearing gives.
     */
    let rel = (bearing + 180 - target.headingDeg) % 360;
    if (rel < 0) rel += 360;

    out.push({
      broadside: carry === 1 ? b : { ...b, intensity: b.intensity * carry },
      firerSide: side === 'starboard' ? 1 : -1,
      targetSide: rel < 180 ? 1 : -1,
      rangeM,
    });
  }
  return out;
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
      // Only the foot of the column is lit by the fire under it.
      lit: Math.max(0, 1 - phase * 4) * intensity,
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
