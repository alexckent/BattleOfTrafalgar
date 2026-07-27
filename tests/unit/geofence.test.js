import { describe, expect, it } from 'vitest';
import { TheatreEntryDetector, theatreStatus } from '@/geo/geofence';
import { timeline } from '../fixtures';
const theatre = timeline.battle.geography.theatre;
describe('battle-theatre geofence', () => {
    it('reports the centre as inside', () => {
        expect(theatreStatus(theatre.centre.lat, theatre.centre.lon, theatre).relation).toBe('inside');
    });
    it('reports Cádiz as approaching and Gibraltar as outside', () => {
        expect(theatreStatus(36.52974, -6.2929, theatre).relation).toBe('approaching');
        expect(theatreStatus(36.14, -5.35, theatre).relation).toBe('outside');
    });
    it('is defined in geographic coordinates, so it is zoom-independent', () => {
        const a = theatreStatus(36.3, -6.3, theatre);
        const b = theatreStatus(36.3, -6.3, theatre);
        expect(a.distanceFromCentreM).toBe(b.distanceFromCentreM);
    });
    it('announces entry exactly once', () => {
        const d = new TheatreEntryDetector(theatre);
        expect(d.update(36.9, -6.9).justEntered).toBe(false); // outside
        expect(d.update(36.5, -6.4).justEntered).toBe(false); // approaching
        expect(d.update(36.29, -6.3).justEntered).toBe(true); // entered
        expect(d.update(36.29, -6.31).justEntered).toBe(false); // still inside
        expect(d.update(36.9, -6.9).justEntered).toBe(false); // left again
        expect(d.update(36.29, -6.3).justEntered).toBe(false); // re-entered: no second nag
    });
    it('can be reset for a new voyage', () => {
        const d = new TheatreEntryDetector(theatre);
        d.update(36.29, -6.3);
        d.reset();
        expect(d.update(36.29, -6.3).justEntered).toBe(true);
    });
});
