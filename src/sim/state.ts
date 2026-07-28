import type {
  BattleEvent,
  DamageLevel,
  Dispatch,
  FlagState,
  Nation,
  OperationalStatus,
  Ship,
} from '@/types/data';

/**
 * Event-sourced reconstruction of vessel state.
 *
 * The state at any historical timestamp is defined as the result of replaying,
 * from the initial state, every event whose time is <= that timestamp, in a
 * total order (time, then event id, then effect sequence). Nothing is ever
 * mutated forward-only, so scrubbing backwards is not a special case: it simply
 * replays fewer events. This is why a capture, a dispatch or a damage change can
 * never be applied twice, and why the same timestamp always yields byte-identical
 * state.
 */

export interface ShipRuntimeState {
  shipId: string;
  /** Nation the vessel belonged to at the start of the battle. Never changes. */
  originalNation: Nation;
  /** Who controls the vessel at this instant. */
  controlledBy: Nation;
  /** Which ship took her, if any. */
  captorShipId: string | null;
  status: OperationalStatus;
  damage: DamageLevel;
  flagState: FlagState;
  /** True when the displayed flag is inferred rather than documented. */
  flagStateReconstructed: boolean;
  mastsLost: number;
  /** Historical timestamp at which the vessel last changed state. */
  lastChangeMs: number | null;
  /**
   * When the vessel was destroyed, and how.
   *
   * Kept separately from `lastChangeMs` because a destruction is not one event:
   * the French Achille blew up and then took several minutes to go, which is
   * two records at two times. The renderer needs the first of them to know how
   * far through the sequence she is, and `lastChangeMs` would be moved on by
   * the second.
   */
  destroyedAtMs: number | null;
  destroyedBy: 'explosion' | 'foundering' | null;
  notes: string[];
}

const STATUS_RANK: Record<OperationalStatus, number> = {
  active: 0,
  engaged: 1,
  damaged: 2,
  'heavily-damaged': 3,
  withdrawing: 3,
  disabled: 4,
  dismasted: 5,
  'on-fire': 6,
  'colours-struck': 7,
  captured: 8,
  escaped: 8,
  sinking: 9,
  exploded: 10,
  sunk: 11,
};

const DAMAGE_RANK: Record<DamageLevel, number> = {
  none: 0,
  light: 1,
  moderate: 2,
  heavy: 3,
  critical: 4,
};

export function initialShipState(ship: Ship): ShipRuntimeState {
  return {
    shipId: ship.id,
    originalNation: ship.nationAtBattle,
    controlledBy: ship.nationAtBattle,
    captorShipId: null,
    status: 'active',
    damage: 'none',
    flagState: 'own-colours',
    flagStateReconstructed: false,
    mastsLost: 0,
    lastChangeMs: null,
    destroyedAtMs: null,
    destroyedBy: null,
    notes: [],
  };
}

export type FleetState = ReadonlyMap<string, ShipRuntimeState>;

/**
 * Total ordering used for replay. Two events at the same minute are always
 * applied in the same order, which is what makes the reconstruction stable.
 */
export function compareEvents(a: BattleEvent, b: BattleEvent): number {
  return a.timeMs - b.timeMs || a.id.localeCompare(b.id);
}

export function reconstructFleetState(
  ships: readonly Ship[],
  events: readonly BattleEvent[],
  timeMs: number,
): FleetState {
  const state = new Map<string, ShipRuntimeState>();
  for (const ship of ships) state.set(ship.id, initialShipState(ship));

  for (const event of events) {
    if (event.timeMs > timeMs) break; // events are pre-sorted
    for (const effect of event.effects) {
      const s = state.get(effect.shipId);
      if (!s) continue;

      if (effect.status) {
        // Status only ever advances along the severity ordering, so an
        // "engaged" effect that follows a "captured" effect cannot undo it.
        if (STATUS_RANK[effect.status] >= STATUS_RANK[s.status]) s.status = effect.status;
        if (effect.status === 'captured') {
          s.controlledBy = effect.controlledBy ?? s.controlledBy;
          s.captorShipId = effect.captorShipId ?? s.captorShipId;
          // A captured vessel does NOT automatically fly the captor's ensign.
          // The flag only changes when event data says so; otherwise she stays
          // with her colours down and the state is marked as reconstructed.
          if (!effect.flagState && s.flagState === 'struck') s.flagStateReconstructed = true;
        }
        if (effect.status === 'exploded' || effect.status === 'sunk') {
          s.flagState = 'destroyed';
          s.flagStateReconstructed = false;
          // The first record of her destruction is the one that counts: a ship
          // that blew up and then sank was destroyed when she blew up.
          if (s.destroyedAtMs === null) {
            s.destroyedAtMs = event.timeMs;
            s.destroyedBy = effect.status === 'exploded' ? 'explosion' : 'foundering';
          }
        }
      }
      if (effect.flagState) {
        s.flagState = effect.flagState;
        s.flagStateReconstructed = false;
      }
      if (effect.controlledBy) s.controlledBy = effect.controlledBy;
      if (effect.captorShipId) s.captorShipId = effect.captorShipId;
      if (effect.damage && DAMAGE_RANK[effect.damage] >= DAMAGE_RANK[s.damage]) s.damage = effect.damage;
      if (effect.mastsLost !== undefined) s.mastsLost = Math.max(s.mastsLost, effect.mastsLost);
      if (effect.note) s.notes.push(effect.note);
      s.lastChangeMs = event.timeMs;
    }
  }
  return state;
}

/**
 * Cheap memoised wrapper. The battle has fewer than 100 events, so a full
 * replay costs microseconds, but playback calls this every frame.
 */
export function createFleetStateReconstructor(ships: readonly Ship[], events: readonly BattleEvent[]) {
  const sorted = [...events].sort(compareEvents);
  let cachedIndex = -2;
  let cached: FleetState = new Map();

  return (timeMs: number): FleetState => {
    // The state only changes when the number of applied events changes.
    let applied = 0;
    while (applied < sorted.length && (sorted[applied] as BattleEvent).timeMs <= timeMs) applied += 1;
    if (applied === cachedIndex) return cached;
    cachedIndex = applied;
    cached = reconstructFleetState(ships, sorted.slice(0, applied), timeMs);
    return cached;
  };
}

/** Dispatches are visible only up to the currently selected historical time. */
export function visibleDispatches(dispatches: readonly Dispatch[], timeMs: number): Dispatch[] {
  return dispatches.filter((d) => d.timeMs <= timeMs);
}

/** Whether a vessel should be drawn at all at this instant. */
export function isAfloat(state: ShipRuntimeState): boolean {
  return state.status !== 'sunk' && state.status !== 'exploded';
}

/** Whether a vessel can still fire. */
export function canFire(state: ShipRuntimeState): boolean {
  if (!isAfloat(state)) return false;
  if (state.status === 'colours-struck' || state.status === 'captured') return false;
  if (state.damage === 'critical') return false;
  return true;
}

/** Firing capability multiplier, reduced by damage. */
export function firepowerFactor(state: ShipRuntimeState): number {
  if (!canFire(state)) return 0;
  switch (state.damage) {
    case 'none':
      return 1;
    case 'light':
      return 0.9;
    case 'moderate':
      return 0.7;
    case 'heavy':
      return 0.45;
    default:
      return 0;
  }
}

/** True when the vessel has lost the ability to manoeuvre. */
export function isDeadInTheWater(state: ShipRuntimeState): boolean {
  return (
    state.status === 'disabled' ||
    state.status === 'dismasted' ||
    state.status === 'captured' ||
    state.status === 'colours-struck' ||
    state.status === 'sinking'
  );
}

/* ------------------------------------------------------------------ */
/* Fleet strength                                                      */
/* ------------------------------------------------------------------ */

export interface FleetStrength {
  /** The fleet's own ships of the line still in its own hands and fighting. */
  effective: number;
  /** Still afloat and in its own hands, but crippled: disabled, dismasted, burning, sinking. */
  crippled: number;
  /** Colours down or taken by the other side. */
  lost: number;
  /** Sunk, blown up, or otherwise gone from the water. */
  destroyed: number;
  /** Ships of the line this fleet has taken from the other side. */
  prizes: number;
  /** Every ship of the line it started with. */
  started: number;
}

/**
 * Fleet strength at an instant, counted from the reconstructed state.
 *
 * Counted by the nation a vessel *started* under, so a captured ship is a loss
 * to her own fleet and a prize to the captor's — it is never counted twice, and
 * the totals per side always add up to what that side began with. Only ships of
 * the line are counted: that is the measure contemporaries used, and mixing in
 * frigates and cutters would make the figures incomparable with every published
 * account.
 */
export function fleetStrength(
  ships: readonly Ship[],
  fleet: FleetState,
  side: 'British' | 'Allied',
): FleetStrength {
  const belongs = (n: Nation): boolean => (side === 'British' ? n === 'British' : n !== 'British');
  const out: FleetStrength = { effective: 0, crippled: 0, lost: 0, destroyed: 0, prizes: 0, started: 0 };
  for (const ship of ships) {
    if (!ship.isShipOfTheLine) continue;
    const state = fleet.get(ship.id);
    if (!state) continue;
    const ours = belongs(state.originalNation);
    if (!ours) {
      // A vessel of the other side that this side now controls is a prize.
      if (belongs(state.controlledBy) && isAfloat(state)) out.prizes += 1;
      continue;
    }
    out.started += 1;
    if (!isAfloat(state)) {
      out.destroyed += 1;
    } else if (!belongs(state.controlledBy) || state.status === 'colours-struck' || state.status === 'captured') {
      out.lost += 1;
    } else if (isDeadInTheWater(state) || state.status === 'on-fire' || state.damage === 'critical') {
      out.crippled += 1;
    } else {
      out.effective += 1;
    }
  }
  return out;
}
