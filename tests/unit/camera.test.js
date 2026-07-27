import { describe, expect, it } from 'vitest';
import { clampScale, detailLevel, easeCamera, fitToPoints, MAX_VISIBLE_M, MIN_VISIBLE_M, screenToWorld, visibleMetres, worldToScreen, } from '@/render/camera';
const cam = (over = {}) => ({
    centreX: 0,
    centreY: 0,
    scale: 0.02,
    rotationDeg: 0,
    widthPx: 900,
    heightPx: 420,
    ...over,
});
describe('camera', () => {
    it('puts the view centre at the middle of the canvas', () => {
        const s = worldToScreen(cam(), 0, 0);
        expect(s.x).toBeCloseTo(450);
        expect(s.y).toBeCloseTo(210);
    });
    it('puts north up when the chart is not rotated', () => {
        const s = worldToScreen(cam(), 0, 1000);
        expect(s.y).toBeLessThan(210);
    });
    it('round-trips world to screen and back at any rotation', () => {
        for (const rotationDeg of [0, 45, 90, 187, 359]) {
            const c = cam({ rotationDeg, centreX: 1234, centreY: -567 });
            for (const [x, y] of [[0, 0], [2500, 900], [-4000, 6000]]) {
                const s = worldToScreen(c, x, y);
                const back = screenToWorld(c, s.x, s.y);
                expect(back.x).toBeCloseTo(x, 6);
                expect(back.y).toBeCloseTo(y, 6);
            }
        }
    });
    it('rotating the chart does not move the view centre', () => {
        const a = worldToScreen(cam({ rotationDeg: 0 }), 0, 0);
        const b = worldToScreen(cam({ rotationDeg: 137 }), 0, 0);
        expect(b.x).toBeCloseTo(a.x);
        expect(b.y).toBeCloseTo(a.y);
    });
    it('clamps zoom to the documented limits', () => {
        const shorter = 420;
        expect(clampScale(1e9, 900, 420)).toBeCloseTo(shorter / MIN_VISIBLE_M);
        expect(clampScale(1e-9, 900, 420)).toBeCloseTo(shorter / MAX_VISIBLE_M);
    });
    it('never zooms out far enough to make the battle unusable', () => {
        const c = cam({ scale: clampScale(1e-9, 900, 420) });
        // The whole action spans roughly 30 km; it must still fill a usable part of
        // the screen at maximum zoom-out.
        expect(visibleMetres(c)).toBeLessThanOrEqual(MAX_VISIBLE_M);
        expect(30_000 * c.scale).toBeGreaterThan(100);
    });
    it('allows enough zoom-in to inspect a single vessel', () => {
        const c = cam({ scale: clampScale(1e9, 900, 420) });
        // A 57 m first rate must be at least 50 pixels long at full zoom.
        expect(57 * c.scale).toBeGreaterThan(50);
    });
    it('derives a level of detail from the zoom', () => {
        expect(detailLevel(cam({ scale: 420 / 60_000 }))).toBe('overview');
        expect(detailLevel(cam({ scale: 420 / 20_000 }))).toBe('fleet');
        expect(detailLevel(cam({ scale: 420 / 8_000 }))).toBe('squadron');
        expect(detailLevel(cam({ scale: 420 / 1_000 }))).toBe('ship');
    });
    it('fits a set of points with padding', () => {
        const fit = fitToPoints([{ x: -5000, y: -2000 }, { x: 5000, y: 2000 }], 900, 420, 60);
        expect(fit.centreX).toBeCloseTo(0);
        expect(fit.centreY).toBeCloseTo(0);
        expect(10_000 * fit.scale).toBeLessThanOrEqual(900);
    });
    it('returns null when there is nothing to fit', () => {
        expect(fitToPoints([], 900, 420)).toBeNull();
    });
    it('eases towards a target rather than jumping', () => {
        const start = cam();
        const eased = easeCamera(start, { centreX: 1000 }, 0.2);
        expect(eased.centreX).toBeGreaterThan(0);
        expect(eased.centreX).toBeLessThan(1000);
        const arrived = easeCamera(start, { centreX: 1000 }, 1);
        expect(arrived.centreX).toBeCloseTo(1000);
    });
    it('eases rotation the short way round', () => {
        const eased = easeCamera(cam({ rotationDeg: 350 }), { rotationDeg: 10 }, 0.5);
        expect(eased.rotationDeg).toBeCloseTo(360);
    });
});
