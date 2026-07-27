import { describe, expect, it } from 'vitest';
import { createProjection, EARTH_RADIUS_M } from '@/geo/projection';
import { timeline } from '../fixtures';
const centre = timeline.battle.geography.theatre.centre;
const proj = createProjection(centre.lat, centre.lon);
describe('geographic projection', () => {
    it('maps the reference point to the origin', () => {
        const p = proj.forward(centre.lon, centre.lat);
        expect(p.x).toBeCloseTo(0, 9);
        expect(p.y).toBeCloseTo(0, 9);
    });
    it('round-trips forward and inverse to sub-millimetre precision', () => {
        for (const [lon, lat] of [
            [-6.3, 36.28],
            [-6.6, 36.05],
            [-5.92, 36.62],
            [centre.lon, centre.lat],
        ]) {
            const p = proj.forward(lon, lat);
            const back = proj.inverse(p.x, p.y);
            expect(back.lon).toBeCloseTo(lon, 12);
            expect(back.lat).toBeCloseTo(lat, 12);
        }
    });
    it('round-trips in the other direction too', () => {
        for (const [x, y] of [
            [0, 0],
            [12_000, -8000],
            [-25_000, 31_000],
        ]) {
            const ll = proj.inverse(x, y);
            const p = proj.forward(ll.lon, ll.lat);
            expect(p.x).toBeCloseTo(x, 6);
            expect(p.y).toBeCloseTo(y, 6);
        }
    });
    it('uses the documented metres-per-degree constants', () => {
        expect(proj.metresPerDegreeLat).toBeCloseTo((EARTH_RADIUS_M * Math.PI) / 180, 6);
        expect(proj.metresPerDegreeLon).toBeCloseTo(((EARTH_RADIUS_M * Math.PI) / 180) * Math.cos((centre.lat * Math.PI) / 180), 6);
    });
    it('keeps scale error below 0.05 per cent across the theatre', () => {
        // Compare a projected north-south metre distance against the true one.
        const north = proj.forward(centre.lon, centre.lat + 0.2);
        const trueNorth = 0.2 * ((EARTH_RADIUS_M * Math.PI) / 180);
        expect(Math.abs(north.y - trueNorth) / trueNorth).toBeLessThan(0.0005);
    });
});
