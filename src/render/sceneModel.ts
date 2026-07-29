import type { Projection } from '@/geo/projection';
import { interpolateTrack, trackAfter, trackUpTo } from '@/sim/timeline';
import { isAfloat, isDeadInTheWater, type ShipRuntimeState } from '@/sim/state';
import type { Dataset } from '@/data/load';
import type { Ship } from '@/types/data';
import {
  EFFECT_DENSITY,
  MAX_SMOKE_PUFFS,
  placeGunnery,
  shipRoll,
  SMOKE_LIFETIME_MS,
  wreckFor,
  type Broadside,
} from './effects';
import { detailLevel, type CameraState } from './camera';
import { detailBudget, type DetailBudget } from './detail';
import { hullDimensions, sailSet } from './shipArt';
import type { RenderFrame } from './types';

/**
 * Builds the per-frame description of the scene, in world metres.
 *
 * This is shared by both rendering backends: the WebGL renderer and the Canvas
 * fallback consume the same model, so the fallback shows the same battle, only
 * with fewer effects.
 */

export interface VesselVisual {
  ship: Ship;
  state: ShipRuntimeState;
  x: number;
  y: number;
  headingDeg: number;
  speedMs: number;
  uncertaintyRadiusM: number;
  lengthM: number;
  beamM: number;
  decks: number;
  standingMasts: number;
  /** How much canvas she is showing, 0–1. */
  sailSet: number;
  /** Her roll from the swell, -1 to 1. */
  roll: number;
  /**
   * How long ago she was destroyed, in historical milliseconds, or `null` for a
   * vessel still afloat. A destroyed vessel stays in the scene while she blows
   * up and settles, and only then leaves it.
   */
  destroyedAgeMs: number | null;
  destroyedBy: 'explosion' | 'foundering' | null;
  selected: boolean;
  /** The camera is holding this vessel in view. */
  followed: boolean;
  important: boolean;
  /** The engagement side currently bearing on a target, for the gun flashes. */
  firingSide: 'port' | 'starboard' | null;
}

/**
 * A broadside placed against the two ships involved.
 *
 * `firerSide` is the side she fired from and `targetSide` the side of the
 * target that was struck, both as +1 for starboard and -1 for port, so the
 * renderers can put the gunport flashes and the splinters on the right side of
 * each hull without repeating the geometry.
 */
export interface GunneryEvent {
  broadside: Broadside;
  firerSide: 1 | -1;
  targetSide: 1 | -1;
}

export interface SceneModel {
  vessels: VesselVisual[];
  broadsides: Broadside[];
  gunnery: GunneryEvent[];
  vesselById: Map<string, VesselVisual>;
  selectedPast: { x: number; y: number }[];
  selectedFuture: { x: number; y: number }[];
  userWorld: { x: number; y: number } | null;
  userAccuracyM: number | null;
  userTrackWorld: { x: number; y: number }[];
  detail: ReturnType<typeof detailLevel>;
  /**
   * How much per-vessel detail is worth drawing at this zoom, 0–1 per feature.
   * Both backends read it rather than deciding for themselves, so the fallback
   * thins out at exactly the same distances as the WebGL chart.
   */
  budget: DetailBudget;
  smokeBudget: number;
}

export function buildScene(dataset: Dataset, proj: Projection, frame: RenderFrame): SceneModel {
  const { timeMs, fleet, options, camera } = frame;
  const detail = detailLevel(camera);
  const budget = detailBudget(camera, {
    preference: options.detailPreference,
    reducedMotion: options.reducedMotion,
  });
  const vessels: VesselVisual[] = [];
  const vesselById = new Map<string, VesselVisual>();

  for (const ship of dataset.ships) {
    const state = fleet.get(ship.id);
    if (!state) continue;
    /*
     * A destroyed vessel is not struck from the chart the instant the record
     * says she was lost. Achille blew up and then took several minutes to go,
     * and the reconstruction used to show that as a ship disappearing between
     * one frame and the next. She now stays in the scene, as a wreck, for as
     * long as the destruction sequence lasts, and leaves it when the sequence
     * ends.
     */
    let destroyedAgeMs: number | null = null;
    if (!isAfloat(state)) {
      if (state.destroyedAtMs === null) continue;
      const age = timeMs - state.destroyedAtMs;
      if (wreckFor(age) === null) continue;
      destroyedAgeMs = age;
    }
    const track = dataset.tracksById.get(ship.id);
    if (!track) continue;
    const pos = interpolateTrack(track, timeMs);
    if (!pos) continue;
    const world = proj.forward(pos.lon, pos.lat);
    const dims = hullDimensions(ship);
    const visual: VesselVisual = {
      ship,
      state,
      x: world.x,
      y: world.y,
      headingDeg: pos.headingDeg,
      speedMs: pos.speedMs,
      uncertaintyRadiusM: pos.uncertaintyRadiusM,
      lengthM: dims.lengthM,
      beamM: dims.beamM,
      decks: ship.decks ?? 2,
      standingMasts: Math.max(0, dims.masts - state.mastsLost),
      /*
       * Canvas and heel are both faded out with the zoom: at the width where
       * a hull is a few pixels long neither can be made out, and computing
       * them for seventy-three vessels is the work that costs frames in the
       * melee. Zero here means the renderers skip the geometry entirely.
       */
      sailSet: budget.sails <= 0 ? 0 : sailSet(state.status, state.damage, Math.max(0, dims.masts - state.mastsLost)),
      roll:
        budget.roll <= 0
          ? 0
          : shipRoll(ship.id, timeMs, options.reducedMotion) *
            budget.roll *
            (destroyedAgeMs !== null || isDeadInTheWater(state) ? 1.8 : 1),
      destroyedAgeMs,
      destroyedBy: state.destroyedBy,
      selected: options.selectedShipId === ship.id,
      followed: options.followedShipId === ship.id,
      important: ship.importance <= 2,
      firingSide: null,
    };
    vessels.push(visual);
    vesselById.set(ship.id, visual);
  }

  /*
   * Broadsides currently visible: any fired within the smoke lifetime, checked
   * against the geometry. The check lives in `placeGunnery` rather than here so
   * that the sound applies exactly the same one — it used to work from the raw
   * engagement list, and could therefore be heard firing at a ship the chart
   * had ruled out as out of range or dead astern.
   */
  const density = EFFECT_DENSITY[options.effectsDensity] * (options.lowPower ? 0.4 : 1);
  const windowStart = timeMs - SMOKE_LIFETIME_MS;

  const placed = placeGunnery(dataset.timeline.engagements, fleet, windowStart, timeMs, (id) => {
    const v = vesselById.get(id);
    return v ? { x: v.x, y: v.y, headingDeg: v.headingDeg } : null;
  });

  const broadsides: Broadside[] = [];
  const gunnery: GunneryEvent[] = [];
  for (const p of placed) {
    broadsides.push(p.broadside);
    gunnery.push({ broadside: p.broadside, firerSide: p.firerSide, targetSide: p.targetSide });
    if (timeMs - p.broadside.firedAtMs < 1200) {
      const firer = vesselById.get(p.broadside.shipId);
      if (firer) firer.firingSide = p.firerSide === 1 ? 'starboard' : 'port';
    }
  }

  let selectedPast: { x: number; y: number }[] = [];
  let selectedFuture: { x: number; y: number }[] = [];
  if (options.selectedShipId) {
    const track = dataset.tracksById.get(options.selectedShipId);
    if (track) {
      selectedPast = trackUpTo(track, timeMs).map((p) => proj.forward(p.lon, p.lat));
      if (options.showProjectedTrack) {
        selectedFuture = trackAfter(track, timeMs).map((p) => proj.forward(p.lon, p.lat));
      }
    }
  }

  const userWorld = frame.userFix ? proj.forward(frame.userFix.lon, frame.userFix.lat) : null;
  const userTrackWorld = options.showUserTrack
    ? frame.userTrack.map((p) => proj.forward(p.lon, p.lat))
    : [];

  return {
    vessels,
    broadsides,
    gunnery,
    budget,
    vesselById,
    selectedPast,
    selectedFuture,
    userWorld,
    userAccuracyM: frame.userFix?.accuracyM ?? null,
    userTrackWorld,
    detail,
    smokeBudget: Math.round(MAX_SMOKE_PUFFS * density),
  };
}

/** Which vessel labels to draw, prioritising selection and importance. */
export function labelledVessels(scene: SceneModel, camera: CameraState, showAll: boolean): VesselVisual[] {
  const detail = detailLevel(camera);
  if (detail === 'overview' && !showAll) {
    return scene.vessels.filter((v) => v.selected || v.ship.importance === 1);
  }
  if (showAll) return scene.vessels;
  if (detail === 'ship') return scene.vessels;
  if (detail === 'squadron') return scene.vessels.filter((v) => v.selected || v.important || v.ship.importance <= 3);
  return scene.vessels.filter((v) => v.selected || v.important);
}
