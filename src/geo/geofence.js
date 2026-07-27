import { distanceM } from './geodesy';
/**
 * Battle-theatre geofence. Defined entirely in geographic coordinates so that
 * it is independent of zoom, screen size and map rotation.
 */
export function theatreStatus(lat, lon, theatre) {
    const d = distanceM(theatre.centre.lat, theatre.centre.lon, lat, lon);
    const relation = d <= theatre.radiusKm * 1000
        ? 'inside'
        : d <= theatre.approachRadiusKm * 1000
            ? 'approaching'
            : 'outside';
    const label = relation === 'inside'
        ? 'Inside the battle theatre'
        : relation === 'approaching'
            ? 'Approaching the battle theatre'
            : 'Outside the battle theatre';
    return { relation, distanceFromCentreM: d, label };
}
/**
 * Tracks theatre entry so the application can announce it once, on the
 * transition, rather than repeatedly while the vessel loiters near the edge.
 */
export class TheatreEntryDetector {
    theatre;
    previous = null;
    announced = false;
    constructor(theatre) {
        this.theatre = theatre;
    }
    /** @returns true exactly once, on the first transition into the theatre. */
    update(lat, lon) {
        const status = theatreStatus(lat, lon, this.theatre);
        const justEntered = !this.announced && this.previous !== 'inside' && status.relation === 'inside';
        if (justEntered)
            this.announced = true;
        this.previous = status.relation;
        return { status, justEntered };
    }
    reset() {
        this.previous = null;
        this.announced = false;
    }
}
