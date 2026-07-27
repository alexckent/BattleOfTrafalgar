import { describe, expect, it } from 'vitest';
import { shipsFile, sources } from '../fixtures';

/**
 * Armament.
 *
 * The point of these tests is the distinction that a single `guns` field
 * destroys: a nominal rating and the number of pieces actually mounted were not
 * the same thing in 1805, and the difference is real, sourced history.
 */
const line = shipsFile.ships.filter((s) => s.isShipOfTheLine);
const byId = new Map(shipsFile.ships.map((s) => [s.id, s]));
const sourceIds = new Set(sources.sources.map((s) => s.id));

describe('armament data model', () => {
  it('records an armament block for every ship of the line', () => {
    expect(line.filter((s) => s.armament)).toHaveLength(60);
  });

  it('keeps the nominal rating and the mounted total as separate fields', () => {
    for (const s of line) {
      expect(typeof s.armament!.nominalGunCount).toBe('number');
      expect(s.armament!.nominalCountBasis.length).toBeGreaterThan(5);
      expect(s.armament!.armamentConfigurations.length).toBeGreaterThan(0);
    }
  });

  it('states the counting scope for every configuration', () => {
    for (const s of line) {
      for (const c of s.armament!.armamentConfigurations) {
        for (const key of ['longGuns', 'carronades', 'obuses', 'pedreros', 'esmeriles'] as const) {
          expect(typeof c.countingScope[key]).toBe('boolean');
        }
      }
    }
  });

  it('dates every configuration and states its relationship to the battle', () => {
    for (const s of line) {
      for (const c of s.armament!.armamentConfigurations) {
        expect(c.effectiveDate.length).toBeGreaterThanOrEqual(4);
        expect(c.relationshipToBattle.length).toBeGreaterThan(5);
      }
    }
  });

  it('sources every configuration and rates its confidence', () => {
    const allowed = ['high', 'medium-to-high', 'medium', 'low', 'disputed', 'not-established'];
    for (const s of line) {
      for (const c of s.armament!.armamentConfigurations) {
        expect(c.sourceRefs.length).toBeGreaterThan(0);
        for (const ref of c.sourceRefs) expect(sourceIds.has(ref)).toBe(true);
        expect(allowed).toContain(c.confidence);
      }
    }
  });

  it('adds up: itemised batteries equal the stated mounted total', () => {
    for (const s of line) {
      for (const c of s.armament!.armamentConfigurations) {
        if (c.weapons.length === 0 || c.itemisationComplete === false) continue;
        const sum = c.weapons.reduce((a, w) => a + w.quantity, 0);
        expect(sum, `${s.id} ${c.effectiveDate}`).toBe(c.mountedArtilleryCount);
      }
    }
  });

  it('explains any total that is not fully itemised', () => {
    for (const s of line) {
      const partial = s.armament!.armamentConfigurations.some(
        (c) => c.weapons.length === 0 || c.itemisationComplete === false,
      );
      if (partial) expect(s.armament!.researchNote, s.id).toBeTruthy();
    }
  });
});

describe('rating is not the same as guns mounted', () => {
  it('records a British 74 mounting far more than 74 pieces', () => {
    const spartiate = byId.get('gb-spartiate')!;
    expect(spartiate.armament!.nominalGunCount).toBe(74);
    expect(spartiate.armament!.armamentConfigurations[0]!.mountedArtilleryCount).toBe(82);
    // Royal Navy ratings excluded supplementary carronades before 1817.
    expect(spartiate.armament!.armamentConfigurations[0]!.weapons.some((w) => w.type === 'carronade')).toBe(true);
  });

  it('records the Spanish obuses and pedreros that the headline rating omits', () => {
    const neptuno = byId.get('es-neptuno')!;
    expect(neptuno.armament!.nominalGunCount).toBe(80);
    const config = neptuno.armament!.armamentConfigurations[0]!;
    expect(config.mountedArtilleryCount).toBe(100);
    expect(config.countingScope.obuses).toBe(true);
    expect(config.countingScope.pedreros).toBe(true);
    expect(config.weapons.some((w) => w.type === 'obus')).toBe(true);
    expect(config.weapons.some((w) => w.type === 'pedrero')).toBe(true);
  });

  it('keeps both counting scopes for San Juan Nepomuceno: 92 with esmeriles, 86 without', () => {
    const ship = byId.get('es-san-juan-nepomuceno')!;
    const config = ship.armament!.armamentConfigurations[0]!;
    expect(config.mountedArtilleryCount).toBe(92);
    expect(config.countingScope.esmeriles).toBe(true);
    const esmeriles = config.weapons.filter((w) => w.type === 'esmeril').reduce((a, w) => a + w.quantity, 0);
    expect(esmeriles).toBe(6);
    expect(config.mountedArtilleryCount - esmeriles).toBe(86);
    expect(ship.armament!.alternativeReportedCounts!.some((a) => a.count === 86)).toBe(true);
  });

  it('records the battle-day fit where one exists', () => {
    const sanAgustin = byId.get('es-san-agustin')!;
    const config = sanAgustin.armament!.armamentConfigurations[0]!;
    expect(config.effectiveDate).toBe('1805-10-21');
    expect(config.mountedArtilleryCount).toBe(84);
    expect(config.confidence).toBe('high');
  });
});

describe('competing totals are retained rather than resolved', () => {
  it("keeps both the specialist establishment and William James's battle-day figure", () => {
    for (const [id, specialist, james] of [
      ['gb-belleisle', 86, 90],
      ['gb-tonnant', 84, 90],
      ['gb-temeraire', 98, 102],
      ['gb-victory', 104, 102],
    ] as const) {
      const ship = byId.get(id)!;
      const counts = new Set(ship.gunsAlternatives.map((a) => a.guns));
      expect(counts, id).toContain(specialist);
      expect(counts, id).toContain(james);
    }
  });

  it('attributes every competing total to an author and a source', () => {
    for (const s of line) {
      for (const alt of s.armament!.alternativeReportedCounts ?? []) {
        expect(alt.confidence).toBeTruthy();
        for (const ref of alt.sourceRefs ?? []) expect(sourceIds.has(ref), `${s.id} -> ${ref}`).toBe(true);
      }
    }
  });

  it('marks a disputed configuration as disputed rather than picking a winner', () => {
    for (const id of ['gb-belleisle', 'gb-tonnant', 'gb-temeraire']) {
      expect(byId.get(id)!.armament!.armamentConfigurations[0]!.confidence, id).toBe('disputed');
    }
  });
});

describe('honesty about what is not known', () => {
  it('marks exactly the three French-service vessels with no dependable 1805 total', () => {
    const unestablished = line
      .filter((s) => s.armament!.mountedTotalEstablished === false)
      .map((s) => s.id)
      .sort();
    expect(unestablished).toEqual(['fr-berwick', 'fr-intrepide', 'fr-swiftsure']);
  });

  it('explains each one rather than leaving it silently empty', () => {
    for (const s of line.filter((x) => x.armament!.mountedTotalEstablished === false)) {
      expect(s.armament!.researchNote!.length, s.id).toBeGreaterThan(30);
      // The benchmark figure must be labelled as a benchmark, not a 1805 fit.
      expect(s.armament!.armamentConfigurations[0]!.relationshipToBattle).toMatch(/benchmark|NOT a French/i);
    }
  });

  it('does not leave the alternative-count field empty for any ship of the line', () => {
    expect(line.filter((s) => s.gunsAlternatives.length > 0)).toHaveLength(60);
  });

  it('cites the specialist armament literature, not just an index site', () => {
    for (const id of ['winfield-bwas', 'winfield-roberts-fwas', 'tredrea-spanish', 'gonzalez-aller-corpus', 'james-naval-history']) {
      expect(sourceIds.has(id), id).toBe(true);
    }
    const threedecks = sources.sources.find((s) => s.id === 'threedecks')!;
    expect(threedecks.tier).toBe(3);
    expect(threedecks.note).toMatch(/finding aid/i);
  });
});
