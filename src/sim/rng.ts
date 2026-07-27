/**
 * Deterministic pseudo-randomness for visual effects.
 *
 * Every "random" visual detail in this application — smoke puff shape, splash
 * placement, the small idle motion of sails — is derived from this hash rather
 * than from `Math.random()`. The inputs are always the effect's identity plus
 * the historical timestamp, never wall-clock time or a mutable counter, so
 * rewinding to the same historical moment reproduces exactly the same scene.
 *
 * The documented seed lives in `VISUAL_SEED` and is also recorded in
 * `data/processed/tracks.json` so that data and rendering agree.
 */

/** Documented seed. Changing it changes every procedural visual detail. */
export const VISUAL_SEED = 18051021;

/** 32-bit integer hash of three numbers. Fast, allocation-free, deterministic. */
export function hash3(a: number, b: number, c: number, seed: number = VISUAL_SEED): number {
  let h = seed ^ 0x9e3779b9;
  h = Math.imul(h ^ (a | 0), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h ^ (b | 0), 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h ^ (c | 0), 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Deterministic value in [0, 1). */
export function rand01(a: number, b: number, c: number, seed: number = VISUAL_SEED): number {
  return hash3(a, b, c, seed) / 4294967296;
}

/** Deterministic value in [-1, 1). */
export function randSigned(a: number, b: number, c: number, seed: number = VISUAL_SEED): number {
  return rand01(a, b, c, seed) * 2 - 1;
}

/** Stable 32-bit hash of a string, used to turn ship ids into numeric seeds. */
export function hashString(s: string, seed: number = VISUAL_SEED): number {
  let h = seed ^ 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    h ^= h >>> 15;
  }
  return h >>> 0;
}
