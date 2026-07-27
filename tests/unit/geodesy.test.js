import { describe, expect, it } from 'vitest';
import { angleDeltaDeg, bearingDeg, compassPoint, distanceM, lerpHeadingDeg, metresToNauticalMiles, normaliseDeg, } from '@/geo/geodesy';
describe('distance', () => {
    it('is zero for the same point', () => {
        expect(distanceM(36.2, -6.1, 36.2, -6.1)).toBeCloseTo(0, 6);
    });
    it('matches a known separation: Cádiz to Cape Trafalgar', () => {
        // Published separation is about 44 km; allow a kilometre either way.
        const d = distanceM(36.52974, -6.2929, 36.18163, -6.03413);
        expect(d).toBeGreaterThan(43_000);
        expect(d).toBeLessThan(45_500);
    });
    it('gives one degree of latitude as about 111.2 km', () => {
        expect(distanceM(36, -6, 37, -6)).toBeCloseTo(111_195, -2);
    });
    it('is symmetric', () => {
        expect(distanceM(36.1, -6.4, 36.4, -6.1)).toBeCloseTo(distanceM(36.4, -6.1, 36.1, -6.4), 6);
    });
});
describe('bearing', () => {
    it('is 0 degrees due north and 90 degrees due east', () => {
        expect(bearingDeg(36, -6, 37, -6)).toBeCloseTo(0, 3);
        expect(bearingDeg(36, -6, 35, -6)).toBeCloseTo(180, 3);
        // Due east along a parallel is NOT a great circle: the initial bearing of a
        // one-degree easterly leg at 36 N is about 89.7 degrees, and the returned
        // value must reflect that rather than a naive 90.
        expect(bearingDeg(36, -6, 36, -5)).toBeCloseTo(89.71, 1);
        expect(bearingDeg(36, -6, 36, -7)).toBeCloseTo(270.29, 1);
    });
    it('places the battle theatre west-north-west of Cape Trafalgar', () => {
        const b = bearingDeg(36.18163, -6.03413, 36.285, -6.305);
        expect(b).toBeGreaterThan(265);
        expect(b).toBeLessThan(330);
    });
});
describe('angles across the 0/360 boundary', () => {
    it('normalises into [0, 360)', () => {
        expect(normaliseDeg(-10)).toBeCloseTo(350);
        expect(normaliseDeg(370)).toBeCloseTo(10);
        expect(normaliseDeg(360)).toBeCloseTo(0);
        expect(normaliseDeg(-720.5)).toBeCloseTo(359.5);
    });
    it('takes the short way round for deltas', () => {
        expect(angleDeltaDeg(350, 10)).toBeCloseTo(20);
        expect(angleDeltaDeg(10, 350)).toBeCloseTo(-20);
        expect(angleDeltaDeg(0, 180)).toBeCloseTo(180);
        expect(angleDeltaDeg(0, 181)).toBeCloseTo(-179);
    });
    it('interpolates headings the short way round', () => {
        expect(lerpHeadingDeg(350, 10, 0.5)).toBeCloseTo(0);
        expect(lerpHeadingDeg(10, 350, 0.5)).toBeCloseTo(0);
        expect(lerpHeadingDeg(350, 10, 0)).toBeCloseTo(350);
        expect(lerpHeadingDeg(350, 10, 1)).toBeCloseTo(10);
        expect(lerpHeadingDeg(80, 100, 0.25)).toBeCloseTo(85);
        // Never takes the long way: 359 -> 1 must pass through 0, not through 180.
        expect(lerpHeadingDeg(359, 1, 0.5)).toBeCloseTo(0);
    });
});
describe('formatting helpers', () => {
    it('names compass points', () => {
        expect(compassPoint(0)).toBe('N');
        expect(compassPoint(292)).toBe('WNW');
        expect(compassPoint(359)).toBe('N');
        expect(compassPoint(225)).toBe('SW');
    });
    it('converts metres to nautical miles', () => {
        expect(metresToNauticalMiles(1852)).toBeCloseTo(1, 9);
    });
});
