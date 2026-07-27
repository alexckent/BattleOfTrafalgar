import { describe, expect, it } from 'vitest';
import {
  canFire,
  createFleetStateReconstructor,
  firepowerFactor,
  fleetStrength,
  isAfloat,
  isDeadInTheWater,
  reconstructFleetState,
  visibleDispatches,
} from '@/sim/state';
import { dataset, t, timeline } from '../fixtures';

const reconstruct = createFleetStateReconstructor(dataset.ships, timeline.events);

describe('deterministic state reconstruction', () => {
  it('starts every vessel active, under her own colours and her own control', () => {
    const s = reconstruct(timeline.metadata.startMs);
    for (const ship of dataset.ships) {
      const st = s.get(ship.id)!;
      expect(st.status).toBe('active');
      expect(st.controlledBy).toBe(ship.nationAtBattle);
      expect(st.originalNation).toBe(ship.nationAtBattle);
      expect(st.flagState).toBe('own-colours');
    }
  });

  it('gives the same state for the same timestamp however it was reached', () => {
    const times = [t('12:00'), t('14:15'), t('16:30'), t('17:45')];
    const forward = times.map((ms) => JSON.stringify([...reconstruct(ms)].sort()));
    // Walk the timeline backwards and forwards a few times in between.
    for (let i = 0; i < 3; i += 1) {
      reconstruct(t('18:00'));
      reconstruct(t('05:30'));
      reconstruct(t('15:00'));
    }
    const again = times.map((ms) => JSON.stringify([...reconstruct(ms)].sort()));
    expect(again).toEqual(forward);
  });

  it('reproduces exactly the same state as a fresh full replay', () => {
    for (const hhmm of ['06:00', '12:10', '14:20', '17:30']) {
      const ms = t(hhmm);
      const memoised = JSON.stringify([...reconstruct(ms)]);
      const fresh = JSON.stringify([...reconstructFleetState(dataset.ships, timeline.events, ms)]);
      expect(memoised).toBe(fresh);
    }
  });

  it('rewinds ownership, flag and damage correctly', () => {
    const before = reconstruct(t('14:00')).get('fr-bucentaure')!;
    expect(before.controlledBy).toBe('French');
    expect(before.flagState).toBe('own-colours');

    const after = reconstruct(t('14:30')).get('fr-bucentaure')!;
    expect(after.controlledBy).toBe('British');
    expect(after.status).toBe('captured');

    const rewound = reconstruct(t('14:00')).get('fr-bucentaure')!;
    expect(rewound.controlledBy).toBe('French');
    expect(rewound.status).not.toBe('captured');
    expect(rewound.flagState).toBe('own-colours');
  });
});

describe('ownership, control and flag are separate concepts', () => {
  it('keeps the original nationality after capture', () => {
    const s = reconstruct(t('15:00')).get('fr-bucentaure')!;
    expect(s.originalNation).toBe('French');
    expect(s.controlledBy).toBe('British');
  });

  it('does not hoist a British ensign the instant a vessel strikes', () => {
    const s = reconstruct(t('14:30')).get('fr-bucentaure')!;
    expect(s.flagState).toBe('struck');
    expect(s.flagState).not.toBe('captor-colours');
  });

  it('marks an inferred flag state as reconstructed', () => {
    const s = reconstruct(t('15:00')).get('fr-bucentaure')!;
    expect(s.flagState).toBe('struck');
    expect(s.flagStateReconstructed).toBe(true);
  });

  it('records who took her', () => {
    const s = reconstruct(t('14:30')).get('fr-bucentaure')!;
    expect(s.captorShipId).toBe('gb-conqueror');
  });
});

describe('visual state selection', () => {
  it('treats an exploded ship as no longer afloat', () => {
    const before = reconstruct(t('17:00')).get('fr-achille')!;
    const after = reconstruct(t('17:45')).get('fr-achille')!;
    expect(isAfloat(before)).toBe(true);
    expect(isAfloat(after)).toBe(false);
  });

  it('stops a struck or captured ship from firing', () => {
    expect(canFire(reconstruct(t('13:00')).get('fr-bucentaure')!)).toBe(true);
    expect(canFire(reconstruct(t('15:00')).get('fr-bucentaure')!)).toBe(false);
  });

  it('reduces firepower as damage accumulates', () => {
    const healthy = reconstruct(t('11:00')).get('es-santa-ana')!;
    const hurt = reconstruct(t('12:30')).get('es-santa-ana')!;
    expect(firepowerFactor(healthy)).toBeGreaterThan(firepowerFactor(hurt));
  });

  it('marks a dismasted ship as dead in the water', () => {
    const belleisle = reconstruct(t('14:00')).get('gb-belleisle')!;
    expect(belleisle.status).toBe('dismasted');
    expect(isDeadInTheWater(belleisle)).toBe(true);
    expect(belleisle.mastsLost).toBe(3);
  });

  it('never lets a status regress along the severity ordering', () => {
    let previousRank = -1;
    const order = ['active', 'engaged', 'damaged', 'dismasted', 'colours-struck', 'captured', 'sunk'];
    for (let ms = timeline.metadata.startMs; ms <= timeline.metadata.endMs; ms += 300_000) {
      const s = reconstruct(ms).get('fr-redoutable')!;
      const rank = order.indexOf(s.status);
      if (rank >= 0) {
        expect(rank).toBeGreaterThanOrEqual(previousRank);
        previousRank = rank;
      }
    }
  });
});

describe('dispatch visibility', () => {
  it('shows nothing before the first event', () => {
    expect(visibleDispatches(dataset.dispatches, timeline.metadata.startMs).length).toBe(0);
  });

  it('reveals dispatches monotonically as time advances', () => {
    let previous = 0;
    for (let ms = timeline.metadata.startMs; ms <= timeline.metadata.endMs; ms += 600_000) {
      const n = visibleDispatches(dataset.dispatches, ms).length;
      expect(n).toBeGreaterThanOrEqual(previous);
      previous = n;
    }
    expect(previous).toBe(dataset.dispatches.length);
  });

  it('hides dispatches again when rewinding, with no duplicates on replay', () => {
    const at1400 = visibleDispatches(dataset.dispatches, t('14:00'));
    visibleDispatches(dataset.dispatches, t('18:00'));
    const rewound = visibleDispatches(dataset.dispatches, t('12:00'));
    expect(rewound.length).toBeLessThan(at1400.length);
    const replayed = visibleDispatches(dataset.dispatches, t('14:00'));
    expect(replayed.map((d) => d.id)).toEqual(at1400.map((d) => d.id));
    expect(new Set(replayed.map((d) => d.id)).size).toBe(replayed.length);
  });

  it('produces no duplicates after many forward and backward sweeps', () => {
    for (let i = 0; i < 5; i += 1) {
      visibleDispatches(dataset.dispatches, t('18:00'));
      visibleDispatches(dataset.dispatches, t('05:30'));
    }
    const final = visibleDispatches(dataset.dispatches, t('16:00'));
    expect(new Set(final.map((d) => d.id)).size).toBe(final.length);
  });
});

describe('fleet strength', () => {
  const strength = (hhmm: string) => {
    const fleet = reconstruct(t(hhmm));
    return {
      british: fleetStrength(dataset.ships, fleet, 'British'),
      allied: fleetStrength(dataset.ships, fleet, 'Allied'),
    };
  };

  it('starts with the order of battle and nothing lost', () => {
    const { british, allied } = strength('06:00');
    expect(british.started).toBe(27);
    expect(allied.started).toBe(33);
    expect(british.effective + british.crippled).toBe(27);
    expect(allied.lost + allied.destroyed).toBe(0);
    expect(british.prizes).toBe(0);
  });

  it('never loses or duplicates a ship, at any moment of the battle', () => {
    for (const hhmm of ['06:00', '12:00', '13:30', '15:00', '16:30', '18:00']) {
      const { british, allied } = strength(hhmm);
      const total = (s: ReturnType<typeof fleetStrength>): number =>
        s.effective + s.crippled + s.lost + s.destroyed;
      expect(total(british), hhmm).toBe(27);
      expect(total(allied), hhmm).toBe(33);
    }
  });

  it('counts a capture as a loss to one side and a prize to the other', () => {
    const { british, allied } = strength('17:00');
    expect(allied.lost).toBeGreaterThan(0);
    // Every allied ship struck or taken and still afloat is held by the British.
    expect(british.prizes).toBeGreaterThan(0);
    expect(british.prizes).toBeLessThanOrEqual(allied.lost);
    // Prizes are not added to the captor's own strength.
    expect(british.effective + british.crippled + british.lost + british.destroyed).toBe(27);
  });

  it('ends with the Combined Fleet broken and the British fleet intact', () => {
    const { british, allied } = strength('18:00');
    expect(british.lost + british.destroyed).toBe(0);
    expect(allied.lost + allied.destroyed).toBeGreaterThanOrEqual(15);
  });
});
