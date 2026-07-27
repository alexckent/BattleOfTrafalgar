import { describe, expect, it } from 'vitest';
import { ENSIGNS, ensignFor, hullDimensions, hullShape, standingMasts, NATION_MARK } from '@/render/shipArt';
import { controlColour, getPalette, statusOutline, statusSymbol } from '@/render/palette';
import { dataset } from '../fixtures';
const palette = getPalette({ colourBlind: false, highContrast: false });
const ship = (id) => dataset.shipsById.get(id);
describe('original vessel artwork', () => {
    it('scales a first rate larger than a third rate', () => {
        const trinidad = hullDimensions(ship('es-santisima-trinidad'));
        const victory = hullDimensions(ship('gb-victory'));
        const seventyFour = hullDimensions(ship('fr-redoutable'));
        expect(trinidad.lengthM).toBeGreaterThan(victory.lengthM);
        expect(victory.lengthM).toBeGreaterThan(seventyFour.lengthM);
    });
    it('gives every rate a plausible length and beam', () => {
        for (const s of dataset.ships.filter((x) => x.isShipOfTheLine)) {
            const d = hullDimensions(s);
            expect(d.lengthM).toBeGreaterThan(45);
            expect(d.lengthM).toBeLessThan(70);
            expect(d.beamM / d.lengthM).toBeCloseTo(0.27, 2);
            expect(d.masts).toBe(3);
        }
    });
    it('distinguishes a frigate, a brig, a schooner and a cutter from a ship of the line', () => {
        expect(hullDimensions(ship('gb-euryalus')).lengthM).toBeLessThan(hullDimensions(ship('gb-victory')).lengthM);
        expect(hullDimensions(ship('fr-argus')).masts).toBe(2);
        expect(hullDimensions(ship('gb-pickle')).masts).toBe(2);
        expect(hullDimensions(ship('gb-entreprenante')).masts).toBe(1);
    });
    it('draws one deck stripe per gun deck, so a three-decker reads differently', () => {
        expect(hullShape(ship('gb-victory')).deckLines).toHaveLength(3);
        expect(hullShape(ship('fr-redoutable')).deckLines).toHaveLength(2);
        expect(hullShape(ship('es-santisima-trinidad')).deckLines).toHaveLength(4);
    });
    it('produces a closed, non-degenerate hull outline', () => {
        const shape = hullShape(ship('gb-victory'));
        expect(shape.outline.length).toBeGreaterThan(10);
        const xs = shape.outline.map((p) => p[0]);
        expect(Math.max(...xs)).toBeGreaterThan(0);
        expect(Math.min(...xs)).toBeLessThan(0);
    });
    it('removes masts as they are shot away', () => {
        expect(standingMasts(ship('gb-belleisle'), 0, 'engaged')).toBe(3);
        expect(standingMasts(ship('gb-belleisle'), 2, 'engaged')).toBe(1);
        expect(standingMasts(ship('gb-belleisle'), 0, 'dismasted')).toBe(0);
    });
    it('gives each nation a non-colour device as well as a colour', () => {
        expect(new Set(Object.values(NATION_MARK)).size).toBe(3);
    });
});
describe('ensigns', () => {
    it('provides an 1805-appropriate ensign for each nation', () => {
        expect(ensignFor('British').id).toBe('gb-white-1801');
        expect(ensignFor('French').id).toBe('fr-tricolore-1794');
        expect(ensignFor('Spanish').id).toBe('es-1785');
    });
    it('describes every ensign as original vector artwork with a stated basis', () => {
        for (const spec of Object.values(ENSIGNS)) {
            expect(spec.sourceNote).toMatch(/original vector artwork/i);
            expect(spec.bands.length).toBeGreaterThan(0);
            const total = spec.bands.reduce((a, b) => a + b.fraction, 0);
            expect(total).toBeCloseTo(1, 5);
        }
    });
});
describe('status treatment', () => {
    it('turns a disabled ship amber and a sunk ship dark', () => {
        expect(controlColour(palette, 'French', 'disabled')).toBe(0xd08a2a);
        expect(controlColour(palette, 'French', 'dismasted')).toBe(0xd08a2a);
        expect(controlColour(palette, 'French', 'sunk')).toBe(palette.wreck);
        expect(controlColour(palette, 'French', 'sinking')).toBe(palette.wreck);
    });
    it("takes a captured ship's fill colour from the captor", () => {
        expect(controlColour(palette, 'British', 'captured')).toBe(palette.nations.British);
    });
    it('gives every meaningful status a symbol as well as a colour', () => {
        for (const status of ['captured', 'colours-struck', 'dismasted', 'disabled', 'on-fire', 'sinking', 'sunk', 'withdrawing']) {
            expect(statusSymbol(status)).toBeTruthy();
        }
    });
    it('gives degraded states a distinct outline pattern', () => {
        expect(statusOutline('disabled')).not.toBeNull();
        expect(statusOutline('captured')).not.toBeNull();
        expect(statusOutline('colours-struck')).not.toBeNull();
        expect(statusOutline('active')).toBeNull();
    });
    it('keeps the colour-blind palette distinguishable and the high-contrast palette dark', () => {
        const cb = getPalette({ colourBlind: true, highContrast: false });
        expect(new Set(Object.values(cb.nations)).size).toBe(3);
        expect(cb.nations.British).not.toBe(palette.nations.British);
        const hc = getPalette({ colourBlind: false, highContrast: true });
        expect(hc.sea).toBe(0x000000);
        expect(hc.land).toBe(0xffffff);
    });
});
describe('daybreak lighting', () => {
    it('brightens through the morning and never turns to sunset during the action', async () => {
        const { daylightTint } = await import('@/render/palette');
        const dawn = daylightTint(5.75);
        const noon = daylightTint(12);
        const close = daylightTint(17.5);
        expect(dawn.brightness).toBeLessThan(noon.brightness);
        expect(noon.brightness).toBe(1);
        // Still bright at the close of the action: sunset was after 18:00.
        expect(close.brightness).toBeGreaterThan(0.8);
    });
});
