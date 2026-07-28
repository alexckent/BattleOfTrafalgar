import type { Projection } from '@/geo/projection';
import { interpolateTrack, trackAfter, trackUpTo } from '@/sim/timeline';
import { isAfloat, type ShipRuntimeState } from '@/sim/state';
import type { Dataset } from '@/data/load';
import type { Ship } from '@/types/data';
import {
  broadsidesInWindow,
  EFFECT_DENSITY,
  gunneryCarry,
  MAX_SMOKE_PUFFS,
  SMOKE_LIFETIME_MS,
  withinFiringArc,
  type Broadside,
} from './effects';
import { detailLevel, type CameraState } from './camera';
import { hullDimensions } from './shipArt';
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
  standingMasts: number;
  selected: boolean;
  /** The camera is holding this vessel in view. */
  followed: boolean;
  important: boolean;
  /** The engagement side currently bearing on a target, for the gun flashes. */
  firingSide: 'port' | 'starboard' | null;
}

export interface SceneModel {
  vessels: VesselVisual[];
  broadsides: Broadside[];
  vesselById: Map<string, VesselVisual>;
  selectedPast: { x: number; y: number }[];
  selectedFuture: { x: number; y: number }[];
  userWorld: { x: number; y: number } | null;
  userAccuracyM: number | null;
  userTrackWorld: { x: number; y: number }[];
  detail: ReturnType<typeof detailLevel>;
  smokeBudget: number;
}

export function buildScene(dataset: Dataset, proj: Projection, frame: RenderFrame): SceneModel {
  const { timeMs, fleet, options, camera } = frame;
  const detail = detailLevel(camera);
  const vessels: VesselVisual[] = [];
  const vesselById = new Map<string, VesselVisual>();

  for (const ship of dataset.ships) {
    const state = fleet.get(ship.id);
    if (!state) continue;
    if (!isAfloat(state)) continue;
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
      standingMasts: Math.max(0, dims.masts - state.mastsLost),
      selected: options.selectedShipId === ship.id,
      followed: options.followedShipId === ship.id,
      important: ship.importance <= 2,
      firingSide: null,
    };
    vessels.push(visual);
    vesselById.set(ship.id, visual);
  }

  // Broadsides currently visible: any fired within the smoke lifetime.
  const density = EFFECT_DENSITY[options.effectsDensity] * (options.lowPower ? 0.4 : 1);
  const windowStart = timeMs - SMOKE_LIFETIME_MS;
  const raw = broadsidesInWindow(dataset.timeline.engagements, fleet, windowStart, timeMs);

  const broadsides: Broadside[] = [];
  for (const b of raw) {
    const firer = vesselById.get(b.shipId);
    const target = vesselById.get(b.targetId);
    if (!firer || !target) continue;
    const dx = target.x - firer.x;
    const dy = target.y - firer.y;
    const bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
    const side = withinFiringArc(firer.headingDeg, bearing);
    if (!side) continue; // cannot fire through her own bow or stern
    /*
     * And she does not fire at a ship that is not there.
     *
     * The engagement list is documented; the positions are reconstructed, and
     * the two do not always agree — a pairing recorded as fighting all
     * afternoon can be several kilometres apart on this chart, usually where
     * one of them was in fact drawing away. Drawing broadsides in that case
     * would be a visual claim the reconstruction cannot support: a ship firing
     * into empty water. Where the geometry disagrees with the engagement, the
     * gunfire is simply not drawn; the engagement is still listed in the ship
     * record and the dispatches, which is where the evidence actually lives.
     */
    const range = Math.hypot(dx, dy);
    const carry = gunneryCarry(range);
    if (carry <= 0) continue;
    broadsides.push(carry === 1 ? b : { ...b, intensity: b.intensity * carry });
    if (timeMs - b.firedAtMs < 1200) firer.firingSide = side;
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
