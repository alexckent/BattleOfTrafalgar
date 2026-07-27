const STATUS_RANK = {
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
const DAMAGE_RANK = {
    none: 0,
    light: 1,
    moderate: 2,
    heavy: 3,
    critical: 4,
};
export function initialShipState(ship) {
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
        notes: [],
    };
}
/**
 * Total ordering used for replay. Two events at the same minute are always
 * applied in the same order, which is what makes the reconstruction stable.
 */
export function compareEvents(a, b) {
    return a.timeMs - b.timeMs || a.id.localeCompare(b.id);
}
export function reconstructFleetState(ships, events, timeMs) {
    const state = new Map();
    for (const ship of ships)
        state.set(ship.id, initialShipState(ship));
    for (const event of events) {
        if (event.timeMs > timeMs)
            break; // events are pre-sorted
        for (const effect of event.effects) {
            const s = state.get(effect.shipId);
            if (!s)
                continue;
            if (effect.status) {
                // Status only ever advances along the severity ordering, so an
                // "engaged" effect that follows a "captured" effect cannot undo it.
                if (STATUS_RANK[effect.status] >= STATUS_RANK[s.status])
                    s.status = effect.status;
                if (effect.status === 'captured') {
                    s.controlledBy = effect.controlledBy ?? s.controlledBy;
                    s.captorShipId = effect.captorShipId ?? s.captorShipId;
                    // A captured vessel does NOT automatically fly the captor's ensign.
                    // The flag only changes when event data says so; otherwise she stays
                    // with her colours down and the state is marked as reconstructed.
                    if (!effect.flagState && s.flagState === 'struck')
                        s.flagStateReconstructed = true;
                }
                if (effect.status === 'exploded' || effect.status === 'sunk') {
                    s.flagState = 'destroyed';
                    s.flagStateReconstructed = false;
                }
            }
            if (effect.flagState) {
                s.flagState = effect.flagState;
                s.flagStateReconstructed = false;
            }
            if (effect.controlledBy)
                s.controlledBy = effect.controlledBy;
            if (effect.captorShipId)
                s.captorShipId = effect.captorShipId;
            if (effect.damage && DAMAGE_RANK[effect.damage] >= DAMAGE_RANK[s.damage])
                s.damage = effect.damage;
            if (effect.mastsLost !== undefined)
                s.mastsLost = Math.max(s.mastsLost, effect.mastsLost);
            if (effect.note)
                s.notes.push(effect.note);
            s.lastChangeMs = event.timeMs;
        }
    }
    return state;
}
/**
 * Cheap memoised wrapper. The battle has fewer than 100 events, so a full
 * replay costs microseconds, but playback calls this every frame.
 */
export function createFleetStateReconstructor(ships, events) {
    const sorted = [...events].sort(compareEvents);
    let cachedIndex = -2;
    let cached = new Map();
    return (timeMs) => {
        // The state only changes when the number of applied events changes.
        let applied = 0;
        while (applied < sorted.length && sorted[applied].timeMs <= timeMs)
            applied += 1;
        if (applied === cachedIndex)
            return cached;
        cachedIndex = applied;
        cached = reconstructFleetState(ships, sorted.slice(0, applied), timeMs);
        return cached;
    };
}
/** Dispatches are visible only up to the currently selected historical time. */
export function visibleDispatches(dispatches, timeMs) {
    return dispatches.filter((d) => d.timeMs <= timeMs);
}
/** Whether a vessel should be drawn at all at this instant. */
export function isAfloat(state) {
    return state.status !== 'sunk' && state.status !== 'exploded';
}
/** Whether a vessel can still fire. */
export function canFire(state) {
    if (!isAfloat(state))
        return false;
    if (state.status === 'colours-struck' || state.status === 'captured')
        return false;
    if (state.damage === 'critical')
        return false;
    return true;
}
/** Firing capability multiplier, reduced by damage. */
export function firepowerFactor(state) {
    if (!canFire(state))
        return 0;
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
export function isDeadInTheWater(state) {
    return (state.status === 'disabled' ||
        state.status === 'dismasted' ||
        state.status === 'captured' ||
        state.status === 'colours-struck' ||
        state.status === 'sinking');
}
