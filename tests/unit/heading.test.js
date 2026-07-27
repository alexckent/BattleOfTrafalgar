import { describe, expect, it } from 'vitest';
import { deriveCourse, HeadingSmoother, MIN_SPEED_FOR_COURSE_KN, selectHeading, } from '@/geo/heading';
const fix = (lat, lon, timestamp, accuracyM = 5) => ({
    lat,
    lon,
    accuracyM,
    speedMs: null,
    headingDeg: null,
    timestamp,
});
describe('derived course', () => {
    it('returns null when the movement is inside the accuracy radius', () => {
        // 30 m accuracy, ~5 m of travel: no directional information at all.
        const a = fix(36.2, -6.3, 0, 30);
        const b = fix(36.200045, -6.3, 1000, 30);
        expect(deriveCourse(a, b)).toBeNull();
    });
    it('returns null below the minimum speed threshold', () => {
        // 20 m in 60 s is 0.65 kn — well under the threshold.
        const a = fix(36.2, -6.3, 0, 2);
        const b = fix(36.20018, -6.3, 60_000, 2);
        const result = deriveCourse(a, b);
        expect(result).toBeNull();
    });
    it('derives a northward course from a real northward run', () => {
        const a = fix(36.2, -6.3, 0, 5);
        const b = fix(36.21, -6.3, 60_000, 5); // ~1.1 km in a minute, ~36 kn
        const result = deriveCourse(a, b);
        expect(result).not.toBeNull();
        expect(result.courseDeg).toBeCloseTo(0, 1);
        expect(result.speedKn).toBeGreaterThan(MIN_SPEED_FOR_COURSE_KN);
    });
    it('returns null when time does not advance', () => {
        expect(deriveCourse(fix(36.2, -6.3, 1000), fix(36.3, -6.3, 1000))).toBeNull();
    });
});
describe('heading selection', () => {
    const base = {
        gpsHeadingDeg: null,
        gpsSpeedKn: null,
        derivedCourseDeg: null,
        derivedSpeedKn: null,
        compassHeadingDeg: null,
        compassAccuracyDeg: null,
        manualRotationDeg: 0,
    };
    it('holds north up in North Up mode whatever the sensors say', () => {
        const r = selectHeading({ ...base, gpsHeadingDeg: 123, gpsSpeedKn: 20, mode: 'north-up' });
        expect(r.headingDeg).toBe(0);
        expect(r.source).toBe('none');
    });
    it('prefers GPS course over ground when the vessel is making way', () => {
        const r = selectHeading({ ...base, gpsHeadingDeg: 210, gpsSpeedKn: 16, mode: 'course-up' });
        expect(r.source).toBe('gps-course');
        expect(r.headingDeg).toBe(210);
        expect(r.quality).toBeGreaterThan(0.5);
    });
    it('falls back to a calculated course when GPS reports no heading', () => {
        const r = selectHeading({ ...base, derivedCourseDeg: 95, derivedSpeedKn: 12, mode: 'course-up' });
        expect(r.source).toBe('derived-course');
        expect(r.headingDeg).toBe(95);
    });
    it('does not trust course over ground at a crawl', () => {
        const r = selectHeading({ ...base, gpsHeadingDeg: 210, gpsSpeedKn: 0.4, mode: 'course-up' });
        expect(r.source).not.toBe('gps-course');
    });
    it('falls back safely to north up when there is no reliable source', () => {
        const r = selectHeading({ ...base, mode: 'course-up' });
        expect(r.source).toBe('none');
        expect(r.headingDeg).toBe(0);
        expect(r.quality).toBe(0);
    });
    it('reports compass quality from the reported accuracy', () => {
        const good = selectHeading({ ...base, compassHeadingDeg: 40, compassAccuracyDeg: 5, mode: 'compass-up' });
        const poor = selectHeading({ ...base, compassHeadingDeg: 40, compassAccuracyDeg: 50, mode: 'compass-up' });
        expect(good.quality).toBeGreaterThan(poor.quality);
        expect(good.source).toBe('compass');
    });
    it('handles a denied compass by falling back to north up', () => {
        const r = selectHeading({ ...base, mode: 'compass-up' });
        expect(r.headingDeg).toBe(0);
        expect(r.quality).toBe(0);
    });
    it('honours manual rotation in free mode', () => {
        const r = selectHeading({ ...base, manualRotationDeg: -30, mode: 'free' });
        expect(r.headingDeg).toBeCloseTo(330);
        expect(r.source).toBe('manual');
    });
});
describe('heading smoothing across 0/360', () => {
    it('crosses north without spinning the long way', () => {
        const s = new HeadingSmoother(100);
        s.update(355, 0);
        const values = [];
        for (let t = 100; t <= 2000; t += 100)
            values.push(s.update(5, t));
        // Every intermediate value must be near north, never near south.
        for (const v of values) {
            const distanceFromNorth = Math.min(v, 360 - v);
            expect(distanceFromNorth).toBeLessThan(20);
        }
        expect(values[values.length - 1]).toBeCloseTo(5, 0);
    });
    it('adopts the first reading immediately', () => {
        const s = new HeadingSmoother(1000);
        expect(s.update(123, 0)).toBeCloseTo(123);
    });
    it('resets cleanly', () => {
        const s = new HeadingSmoother(1000);
        s.update(90, 0);
        s.reset();
        expect(s.current).toBeNull();
        expect(s.update(270, 100)).toBeCloseTo(270);
    });
});
