import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { dispatchesFile, shipsFile, sources, timeline, tracksFile } from '../fixtures';
const SCHEMA = path.resolve(__dirname, '..', '..', 'data', 'schema');
const load = (name) => JSON.parse(fs.readFileSync(path.join(SCHEMA, name), 'utf8'));
function validator(name) {
    const ajv = new Ajv({ allErrors: true, strict: false });
    addFormats(ajv);
    return ajv.compile(load(name));
}
describe('data schemas', () => {
    it.each([
        ['ships.schema.json', () => shipsFile],
        ['battle.schema.json', () => timeline],
        ['event.schema.json', () => ({ events: timeline.events })],
        ['tracks.schema.json', () => tracksFile],
        ['dispatch.schema.json', () => dispatchesFile],
        ['source.schema.json', () => sources],
    ])('%s accepts the shipped data', (schema, data) => {
        const validate = validator(schema);
        const ok = validate(data());
        if (!ok)
            throw new Error(JSON.stringify(validate.errors, null, 2));
        expect(ok).toBe(true);
    });
    it('ships.schema rejects a vessel with no sources', () => {
        const validate = validator('ships.schema.json');
        const broken = structuredClone(shipsFile);
        broken.ships[0].sources = [];
        expect(validate(broken)).toBe(false);
    });
    it('ships.schema rejects an invalid nationality', () => {
        const validate = validator('ships.schema.json');
        const broken = structuredClone(shipsFile);
        broken.ships[0].nationAtBattle = 'Dutch';
        expect(validate(broken)).toBe(false);
    });
    it('event.schema rejects an unknown operational status', () => {
        const validate = validator('event.schema.json');
        const broken = structuredClone({ events: timeline.events });
        const withEffect = broken.events.find((e) => e.effects.length > 0);
        withEffect.effects[0].status = 'annoyed';
        expect(validate(broken)).toBe(false);
    });
    it('event.schema rejects a dispatch longer than the budget', () => {
        const validate = validator('event.schema.json');
        const broken = structuredClone({ events: timeline.events });
        broken.events[0].dispatch = 'x'.repeat(400);
        expect(validate(broken)).toBe(false);
    });
    it('tracks.schema rejects a keyframe with no confidence rating', () => {
        const validate = validator('tracks.schema.json');
        const broken = structuredClone(tracksFile);
        delete broken.tracks[0].keyframes[0].confidence;
        expect(validate(broken)).toBe(false);
    });
    it('tracks.schema rejects a position outside the theatre bounding box', () => {
        const validate = validator('tracks.schema.json');
        const broken = structuredClone(tracksFile);
        broken.tracks[0].keyframes[0].lat = 51.5;
        expect(validate(broken)).toBe(false);
    });
    it('battle.schema rejects a wind direction outside the sourced range', () => {
        const validate = validator('battle.schema.json');
        const broken = structuredClone(timeline);
        broken.battle.wind.directionFromDeg = 90;
        expect(validate(broken)).toBe(false);
    });
    it('source.schema rejects a source with no usedFor entry', () => {
        const validate = validator('source.schema.json');
        const broken = structuredClone(sources);
        broken.sources[0].usedFor = [];
        expect(validate(broken)).toBe(false);
    });
});
describe('historical baseline held in the data', () => {
    const line = shipsFile.ships.filter((s) => s.isShipOfTheLine);
    it('has exactly 27 British, 18 French and 15 Spanish ships of the line', () => {
        expect(line.filter((s) => s.nationAtBattle === 'British')).toHaveLength(27);
        expect(line.filter((s) => s.nationAtBattle === 'French')).toHaveLength(18);
        expect(line.filter((s) => s.nationAtBattle === 'Spanish')).toHaveLength(15);
        expect(line).toHaveLength(60);
    });
    it('records more British vessels than the 27 ships of the line', () => {
        expect(shipsFile.ships.filter((s) => s.nationAtBattle === 'British').length).toBeGreaterThan(27);
    });
    it('distinguishes frigates, brigs, schooners and cutters from ships of the line', () => {
        const categories = new Set(shipsFile.ships.map((s) => s.vesselCategory));
        expect(categories).toContain('frigate');
        expect(categories).toContain('brig');
        expect(categories).toContain('schooner');
        expect(categories).toContain('cutter');
    });
    it('names Collingwood as Vice-Admiral of the Blue', () => {
        const c = timeline.battle.commanders.find((x) => x.shortName.includes('Collingwood'));
        expect(c.rank).toBe('Vice-Admiral of the Blue');
    });
    it('names Nelson as a Vice-Admiral', () => {
        const n = timeline.battle.commanders.find((x) => x.shortName.includes('Nelson'));
        expect(n.rank).toMatch(/^Vice-Admiral/);
    });
    it('puts Royal Sovereign through the line before Victory', () => {
        const rs = timeline.events.find((e) => e.id === 'ev-rs-breaks-line');
        const v = timeline.events.find((e) => e.id === 'ev-victory-breaks-line');
        expect(rs.timeMs).toBeLessThan(v.timeMs);
    });
    it('models the wind as very light from the west-north-west', () => {
        expect(timeline.battle.wind.directionFromDeg).toBe(292);
        expect(timeline.battle.wind.speedKn).toBeLessThanOrEqual(6);
        expect(timeline.battle.wind.beaufort).toBeLessThanOrEqual(2);
    });
    it('keeps the action running past 16:00 and finishing around 17:00 to 17:30', () => {
        const end = timeline.events.find((e) => e.id === 'ev-action-ends');
        expect(end.timeMs).toBeGreaterThanOrEqual(Date.parse('1805-10-21T17:00:00Z'));
        expect(end.timeMs).toBeLessThanOrEqual(Date.parse('1805-10-21T17:45:00Z'));
    });
    it('keeps storm losses out of the battle sequence', () => {
        const sunkDuringBattle = new Set();
        for (const e of timeline.events) {
            for (const eff of e.effects)
                if (eff.status === 'sunk')
                    sunkDuringBattle.add(eff.shipId);
        }
        // Only the French Achille was destroyed on the day.
        expect([...sunkDuringBattle]).toEqual(['fr-achille']);
    });
    it('separates immediate post-battle fate from the final campaign fate', () => {
        const trinidad = shipsFile.ships.find((s) => s.id === 'es-santisima-trinidad');
        expect(trinidad.immediatePostBattleFate).toMatch(/Captured/i);
        expect(trinidad.finalFateDuringCampaign).toMatch(/foundered/i);
    });
    it('only claims a modern custodian for a vessel that still exists', () => {
        const victory = shipsFile.ships.find((s) => s.id === 'gb-victory');
        expect(victory.presentDay.custodian).toMatch(/National Museum of the Royal Navy/);
        const fougueux = shipsFile.ships.find((s) => s.id === 'fr-fougueux');
        expect(fougueux.presentDay.custodian).toBeNull();
    });
    it('preserves accented and historically correct ship names', () => {
        const names = shipsFile.ships.map((s) => s.displayName);
        expect(names).toContain('Téméraire');
        expect(names).toContain('Intrépide');
        expect(names).toContain('Montañés');
        expect(names).toContain('Príncipe de Asturias');
        expect(names).toContain('San Agustín');
    });
    it('uses "Not established" rather than inventing a missing value', () => {
        const unknowns = shipsFile.ships.filter((s) => s.shipClass === 'Not established');
        expect(unknowns.length).toBeGreaterThan(0);
        expect(shipsFile.metadata.unknownPlaceholder).toBe('Not established');
    });
});
