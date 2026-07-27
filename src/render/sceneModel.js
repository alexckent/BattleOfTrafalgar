import { interpolateTrack, trackAfter, trackUpTo } from '@/sim/timeline';
import { isAfloat } from '@/sim/state';
import { broadsidesInWindow, EFFECT_DENSITY, MAX_SMOKE_PUFFS, SMOKE_LIFETIME_MS, withinFiringArc, } from './effects';
import { detailLevel } from './camera';
import { hullDimensions } from './shipArt';
export function buildScene(dataset, proj, frame) {
    const { timeMs, fleet, options, camera } = frame;
    const detail = detailLevel(camera);
    const vessels = [];
    const vesselById = new Map();
    for (const ship of dataset.ships) {
        const state = fleet.get(ship.id);
        if (!state)
            continue;
        if (!isAfloat(state))
            continue;
        const track = dataset.tracksById.get(ship.id);
        if (!track)
            continue;
        const pos = interpolateTrack(track, timeMs);
        if (!pos)
            continue;
        const world = proj.forward(pos.lon, pos.lat);
        const dims = hullDimensions(ship);
        const visual = {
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
    const broadsides = [];
    for (const b of raw) {
        const firer = vesselById.get(b.shipId);
        const target = vesselById.get(b.targetId);
        if (!firer || !target)
            continue;
        const dx = target.x - firer.x;
        const dy = target.y - firer.y;
        const bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
        const side = withinFiringArc(firer.headingDeg, bearing);
        if (!side)
            continue; // cannot fire through her own bow or stern
        broadsides.push(b);
        if (timeMs - b.firedAtMs < 1200)
            firer.firingSide = side;
    }
    let selectedPast = [];
    let selectedFuture = [];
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
export function labelledVessels(scene, camera, showAll) {
    const detail = detailLevel(camera);
    if (detail === 'overview' && !showAll) {
        return scene.vessels.filter((v) => v.selected || v.ship.importance === 1);
    }
    if (showAll)
        return scene.vessels;
    if (detail === 'ship')
        return scene.vessels;
    if (detail === 'squadron')
        return scene.vessels.filter((v) => v.selected || v.important || v.ship.importance <= 3);
    return scene.vessels.filter((v) => v.selected || v.important);
}
