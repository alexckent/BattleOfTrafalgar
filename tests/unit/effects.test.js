import { describe, expect, it } from 'vitest';
import { broadsidesInWindow, flashFor, smokeFor, splashesFor, withinFiringArc, SMOKE_LIFETIME_MS, } from '@/render/effects';
import { createFleetStateReconstructor } from '@/sim/state';
import { hash3, rand01, VISUAL_SEED } from '@/sim/rng';
import { dataset, t, timeline } from '../fixtures';
const reconstruct = createFleetStateReconstructor(dataset.ships, timeline.events);
describe('deterministic visual randomness', () => {
    it('is a pure function of its inputs', () => {
        expect(hash3(1, 2, 3)).toBe(hash3(1, 2, 3));
        expect(rand01(4, 5, 6)).toBe(rand01(4, 5, 6));
        expect(rand01(4, 5, 6)).not.toBe(rand01(4, 5, 7));
    });
    it('stays inside the unit interval', () => {
        for (let i = 0; i < 500; i += 1) {
            const v = rand01(i, i * 7, i * 13);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
    });
    it('uses the documented seed recorded alongside the data', () => {
        expect(VISUAL_SEED).toBe(dataset.tracksFile.metadata.reconstructionSeed);
    });
});
describe('firing arcs', () => {
    it('permits broadsides and refuses to fire through bow or stern', () => {
        expect(withinFiringArc(0, 90)).toBe('starboard');
        expect(withinFiringArc(0, 270)).toBe('port');
        expect(withinFiringArc(0, 0)).toBeNull();
        expect(withinFiringArc(0, 180)).toBeNull();
        expect(withinFiringArc(0, 10)).toBeNull();
        expect(withinFiringArc(0, 350)).toBeNull();
    });
    it('rotates with the ship', () => {
        expect(withinFiringArc(90, 180)).toBe('starboard');
        expect(withinFiringArc(90, 0)).toBe('port');
    });
});
describe('broadsides', () => {
    const window = (from, to) => broadsidesInWindow(timeline.engagements, reconstruct(t(to)), t(from), t(to));
    it('produces the same broadsides for the same window every time', () => {
        const a = window('13:00', '13:10');
        const b = window('13:00', '13:10');
        expect(a).toEqual(b);
    });
    it('is unaffected by the direction the timeline was travelling', () => {
        reconstruct(t('18:00'));
        reconstruct(t('05:30'));
        const afterSweeping = window('13:00', '13:10');
        const fresh = broadsidesInWindow(timeline.engagements, reconstruct(t('13:10')), t('13:00'), t('13:10'));
        expect(afterSweeping).toEqual(fresh);
    });
    it('fires at a plausible rate rather than like a machine gun', () => {
        const shots = window('13:00', '14:00');
        const byShip = new Map();
        for (const s of shots)
            byShip.set(s.shipId, (byShip.get(s.shipId) ?? 0) + 1);
        for (const [, n] of byShip) {
            // One hour of action: at most a broadside roughly every half minute even
            // for a ship holding several engagements at once.
            expect(n).toBeLessThanOrEqual(120);
        }
    });
    it('produces nothing before the engagement opens', () => {
        expect(window('06:00', '07:00')).toEqual([]);
    });
    it('stops firing once a ship has struck', () => {
        const late = broadsidesInWindow(timeline.engagements, reconstruct(t('16:00')), t('15:00'), t('16:00'));
        expect(late.some((b) => b.shipId === 'fr-bucentaure')).toBe(false);
    });
});
describe('smoke, splashes and flashes', () => {
    const broadside = { engagementIndex: 3, shotIndex: 7, firedAtMs: t('13:00'), shipId: 'a', targetId: 'b', intensity: 1 };
    it('reconstructs identical smoke for the same timestamp', () => {
        const a = smokeFor(broadside, t('13:01'), 292, 2, 1);
        const b = smokeFor(broadside, t('13:01'), 292, 2, 1);
        expect(a).toEqual(b);
        expect(a.length).toBeGreaterThan(0);
    });
    it('expands and fades rather than vanishing instantly', () => {
        const young = smokeFor(broadside, t('13:00') + 5_000, 292, 2, 1)[0];
        const old = smokeFor(broadside, t('13:00') + 120_000, 292, 2, 1)[0];
        expect(old.radiusM).toBeGreaterThan(young.radiusM);
        expect(old.alpha).toBeLessThan(young.alpha);
    });
    it('drifts downwind: a WNW wind pushes smoke east-south-east', () => {
        const still = smokeFor(broadside, t('13:00') + 1000, 292, 0, 1)[0];
        const drifted = smokeFor(broadside, t('13:00') + 60_000, 292, 4, 1)[0];
        expect(drifted.offsetX).toBeGreaterThan(still.offsetX);
        expect(drifted.offsetY).toBeLessThan(still.offsetY);
    });
    it('disappears once its lifetime has expired', () => {
        expect(smokeFor(broadside, t('13:00') + SMOKE_LIFETIME_MS + 1000, 292, 2, 1)).toEqual([]);
        expect(smokeFor(broadside, t('13:00') - 1000, 292, 2, 1)).toEqual([]);
    });
    it('scales density with the effects setting', () => {
        const low = smokeFor(broadside, t('13:00') + 1000, 292, 2, 0.35);
        const high = smokeFor(broadside, t('13:00') + 1000, 292, 2, 1.7);
        expect(high.length).toBeGreaterThan(low.length);
    });
    it('renders a brief flash and short-lived splashes', () => {
        expect(flashFor(broadside, t('13:00'))).toBeGreaterThan(0);
        expect(flashFor(broadside, t('13:00') + 5000)).toBe(0);
        expect(splashesFor(broadside, t('13:00') + 1000, 1).length).toBeGreaterThan(0);
        expect(splashesFor(broadside, t('13:00') + 60_000, 1)).toEqual([]);
    });
});
