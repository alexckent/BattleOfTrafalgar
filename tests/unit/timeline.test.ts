import { describe, expect, it } from 'vitest';
import {
  advanceClock,
  dynamicSpeedAt,
  formatBattleTime,
  interpolateTrack,
  trackAfter,
  trackUpTo,
} from '@/sim/timeline';
import { PlaybackClock } from '@/sim/clock';
import { dataset, t, timeline } from '../fixtures';

const victory = dataset.tracksById.get('gb-victory')!;
const bounds = { startMs: timeline.metadata.startMs, endMs: timeline.metadata.endMs };

describe('track interpolation', () => {
  it('passes exactly through every plotted keyframe', () => {
    /*
     * The path is a spline now, so that hulls carry their way round a corner
     * rather than pivoting on the spot. A spline that did not pass through the
     * plotted positions would be inventing them, so this is the property that
     * matters: the reconstruction is still where it says it is.
     */
    const kf = victory.keyframes[10]!;
    const p = interpolateTrack(victory, kf.timeMs)!;
    expect(p.lat).toBeCloseTo(kf.lat, 9);
    expect(p.lon).toBeCloseTo(kf.lon, 9);
    // The heading is the course made good over the surrounding minutes, so it
    // is near the plotted one rather than identical to it.
    const off = Math.abs(((p.headingDeg - kf.headingDeg + 540) % 360) - 180);
    expect(off).toBeLessThan(45);
  });

  it('stays close to the straight line between keyframes without cutting corners', () => {
    const a = victory.keyframes[5]!;
    const b = victory.keyframes[6]!;
    const mid = interpolateTrack(victory, (a.timeMs + b.timeMs) / 2)!;
    // Within a few metres of the midpoint: the curve rounds corners, it does
    // not wander off between them.
    const dLat = Math.abs(mid.lat - (a.lat + b.lat) / 2) * 111_132.95;
    const dLon = Math.abs(mid.lon - (a.lon + b.lon) / 2) * 111_132.95 * Math.cos((mid.lat * Math.PI) / 180);
    expect(Math.hypot(dLat, dLon)).toBeLessThan(60);
  });

  it('clamps outside the keyframe range and says so', () => {
    const before = interpolateTrack(victory, bounds.startMs - 3_600_000)!;
    expect(before.clamped).toBe(true);
    const after = interpolateTrack(victory, bounds.endMs + 3_600_000)!;
    expect(after.clamped).toBe(true);
  });

  it('is direction-independent: reverse scrubbing reproduces forward positions', () => {
    const forward: { lat: number; lon: number; h: number }[] = [];
    for (let ms = bounds.startMs; ms <= bounds.endMs; ms += 137_000) {
      const p = interpolateTrack(victory, ms)!;
      forward.push({ lat: p.lat, lon: p.lon, h: p.headingDeg });
    }
    const backward: typeof forward = [];
    for (let ms = bounds.endMs; ms >= bounds.startMs; ms -= 137_000) {
      const p = interpolateTrack(victory, ms)!;
      backward.unshift({ lat: p.lat, lon: p.lon, h: p.headingDeg });
    }
    // The two sweeps sample slightly different instants at the ends; compare the
    // overlap, which must be identical to the last bit.
    const n = Math.min(forward.length, backward.length) - 1;
    for (let i = 1; i < n; i += 1) {
      const f = interpolateTrack(victory, bounds.startMs + i * 137_000)!;
      expect(f.lat).toBe(forward[i]!.lat);
      expect(f.lon).toBe(forward[i]!.lon);
    }
  });

  it('turns no faster than a ship of the line can, anywhere in the battle', () => {
    /*
     * The complaint this pins: ships pivoted on the spot and then set off in a
     * new direction. The heading is the course made good over the surrounding
     * three minutes now, which cannot swing faster than the hull is actually
     * coming round. Before this the same measurement peaked at 238 degrees a
     * minute — a spinning top, not a ship.
     */
    let worst = 0;
    let worstAt = '';
    for (const track of dataset.tracks) {
      const start = track.keyframes[0]!.timeMs;
      const end = track.keyframes[track.keyframes.length - 1]!.timeMs;
      let previous: number | null = null;
      for (let at = start; at <= end; at += 15_000) {
        const here = interpolateTrack(track, at);
        if (!here) continue;
        if (previous !== null) {
          const perMinute = Math.abs(((here.headingDeg - previous + 540) % 360) - 180) * 4;
          if (perMinute > worst) {
            worst = perMinute;
            worstAt = `${track.shipId} at ${new Date(at).toISOString().slice(11, 16)}`;
          }
        }
        previous = here.headingDeg;
      }
    }
    expect(worst, `fastest turn: ${worstAt}`).toBeLessThan(60);
  });

  it('moves and turns continuously across a keyframe boundary', () => {
    // No jump at the joins: that corner is what made the motion look mechanical.
    const kf = victory.keyframes[12]!;
    const before = interpolateTrack(victory, kf.timeMs - 1000)!;
    const after = interpolateTrack(victory, kf.timeMs + 1000)!;
    const step = Math.hypot(
      (after.lat - before.lat) * 111_132.95,
      (after.lon - before.lon) * 111_132.95 * Math.cos((after.lat * Math.PI) / 180),
    );
    // Two seconds of a ship in light airs: metres, not a leap.
    expect(step).toBeLessThan(12);
    expect(Math.abs(((after.headingDeg - before.headingDeg + 540) % 360) - 180)).toBeLessThan(3);
  });

  it('splits a track into past and future at the current time', () => {
    const mid = t('13:00');
    const past = trackUpTo(victory, mid);
    const future = trackAfter(victory, mid);
    expect(past.length).toBeGreaterThan(1);
    expect(future.length).toBeGreaterThan(1);
    // They meet at the current position.
    expect(past[past.length - 1]).toEqual(future[0]);
  });
});

describe('clock', () => {
  it('advances historical time proportional to real time and speed, not frames', () => {
    const oneBigStep = advanceClock({ timeMs: bounds.startMs, playing: true, speed: 60 }, 200, bounds);
    let manySmall = { timeMs: bounds.startMs, playing: true, speed: 60 };
    for (let i = 0; i < 20; i += 1) manySmall = advanceClock(manySmall, 10, bounds);
    expect(manySmall.timeMs).toBeCloseTo(oneBigStep.timeMs, 6);
  });

  it('does not advance while paused', () => {
    const c = { timeMs: bounds.startMs, playing: false, speed: 60 };
    expect(advanceClock(c, 1000, bounds).timeMs).toBe(bounds.startMs);
  });

  it('clamps and stops at the end, and at the start when reversing', () => {
    const end = advanceClock({ timeMs: bounds.endMs - 10, playing: true, speed: 120 }, 200, bounds);
    expect(end.timeMs).toBe(bounds.endMs);
    expect(end.playing).toBe(false);
    const start = advanceClock({ timeMs: bounds.startMs + 10, playing: true, speed: -120 }, 200, bounds);
    expect(start.timeMs).toBe(bounds.startMs);
    expect(start.playing).toBe(false);
  });

  it('caps a very long stall so a suspended tab cannot skip the battle', () => {
    const after = advanceClock({ timeMs: bounds.startMs, playing: true, speed: 1 }, 60_000, bounds);
    expect(after.timeMs - bounds.startMs).toBeLessThanOrEqual(250);
  });

  it('serialises and restores exactly', () => {
    const clock = new PlaybackClock(bounds);
    clock.setSpeed(30);
    clock.seek(t('14:15'));
    const snap = clock.serialise();
    clock.seek(t('09:00'));
    clock.restore(snap);
    expect(clock.get()).toEqual(snap);
  });

  it('reverses without changing the magnitude of the speed', () => {
    const clock = new PlaybackClock(bounds);
    clock.setSpeed(30);
    clock.reverse();
    expect(clock.get().speed).toBe(-30);
    clock.reverse();
    expect(clock.get().speed).toBe(30);
  });

  it('resets to the start with a forward speed', () => {
    const clock = new PlaybackClock(bounds);
    clock.setSpeed(-60);
    clock.seek(t('15:00'));
    clock.reset();
    expect(clock.get().timeMs).toBe(bounds.startMs);
    expect(clock.get().speed).toBe(60);
    expect(clock.get().playing).toBe(false);
  });

  it('formats ships time', () => {
    expect(formatBattleTime(t('13:15'))).toBe('13:15');
    expect(formatBattleTime(t('05:30'))).toBe('05:30');
  });
});

describe('hulls point where they are going', () => {
  /*
   * The formation model and the speed governor used to produce a position and a
   * heading independently, so a capped vessel could be drawn broadside-on — or
   * stern-first — to the track it actually made. A third of all moving legs were
   * more than 45° out. Heading is now derived from the integrated track, within
   * a small presentational leeway offset.
   */
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const bearing = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => {
    const dLon = (b.lon - a.lon) * rad;
    const y = Math.sin(dLon) * Math.cos(b.lat * rad);
    const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos(dLon);
    return ((Math.atan2(y, x) / rad) + 360) % 360;
  };
  const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number =>
    Math.hypot((b.lon - a.lon) * rad * Math.cos(36.285 * rad) * R, (b.lat - a.lat) * rad * R);

  it('keeps every vessel under way pointing along the course she is making', () => {
    /*
     * The heading is now the mean course over four minutes of sailing rather
     * than the bearing of the next fifteen-minute leg, because a hull that
     * snapped to each leg in turn pivoted on the spot at every corner. The test
     * is the same in spirit and different in measure: the bow must line up with
     * the course the vessel is actually making at that instant, as the renderer
     * works it out.
     */
    let checked = 0;
    const offenders: string[] = [];
    for (const track of dataset.tracks) {
      for (let i = 1; i < track.keyframes.length - 1; i += 1) {
        const k = track.keyframes[i]!;
        const here = interpolateTrack(track, k.timeMs)!;
        const before = interpolateTrack(track, k.timeMs - 120_000)!;
        const after = interpolateTrack(track, k.timeMs + 120_000)!;
        if (metres(before, after) < 150) continue; // no way on, no course
        checked += 1;
        const off = Math.abs(((bearing(before, after) - here.headingDeg + 540) % 360) - 180);
        if (off > 20) offenders.push(`${track.shipId} @${k.t}: ${off.toFixed(0)}° off`);
      }
    }
    // Four minutes of sailing at these speeds is a short distance, so this is
    // a smaller sample than the per-leg check it replaces — but a stricter one.
    /*
     * A sample-size floor, not a correctness bound — the correctness assertion
     * is the empty `offenders` below, which holds for every leg examined. It was
     * 600 when the run-in was 21 km; shortening it to 16 km, so that the columns
     * reach the enemy line when the record says they did, means each keyframe
     * covers less ground and slightly fewer legs clear the 150 m "under way"
     * threshold. 550 still examines the great majority of moving legs.
     */
    expect(checked).toBeGreaterThan(550);
    expect(offenders).toEqual([]);
  });

  it('leaves an immobilised hulk lying where the sea left it', () => {
    // Belleisle is dismasted and rolling by 14:00; she keeps a heading rather
    // than acquiring a spurious one from a few metres of drift.
    const belleisle = dataset.tracksById.get('gb-belleisle')!;
    const late = belleisle.keyframes.filter((k) => k.timeMs >= t('15:00'));
    expect(late.length).toBeGreaterThan(3);
    for (const k of late) expect(Number.isFinite(k.headingDeg)).toBe(true);
  });
});

describe('looping at the end of the battle', () => {
  const bounds = { startMs: t('05:30'), endMs: t('18:00') };
  const playing = { timeMs: bounds.endMs - 100, playing: true, speed: 60 };

  it('stops at nightfall when looping is off', () => {
    const next = advanceClock(playing, 1000, bounds);
    expect(next.timeMs).toBe(bounds.endMs);
    expect(next.playing).toBe(false);
  });

  it('runs round to first light when looping is on', () => {
    const next = advanceClock(playing, 1000, bounds, true);
    expect(next.playing).toBe(true);
    expect(next.timeMs).toBeGreaterThanOrEqual(bounds.startMs);
    expect(next.timeMs).toBeLessThan(bounds.startMs + 120_000);
  });

  it('wraps by the overshoot, so the loop does not depend on the frame rate', () => {
    // One 200 ms frame must land where two 100 ms frames land.
    const oneStep = advanceClock(playing, 200, bounds, true);
    const first = advanceClock(playing, 100, bounds, true);
    const twoSteps = advanceClock(first, 100, bounds, true);
    expect(twoSteps.timeMs).toBeCloseTo(oneStep.timeMs, 6);
  });

  it('runs round the other way in reverse', () => {
    const rewinding = { timeMs: bounds.startMs + 100, playing: true, speed: -60 };
    const next = advanceClock(rewinding, 1000, bounds, true);
    expect(next.playing).toBe(true);
    expect(next.timeMs).toBeGreaterThan(bounds.endMs - 120_000);
    expect(next.timeMs).toBeLessThanOrEqual(bounds.endMs);
  });
});

describe('hulls do not occupy the same water', () => {
  /*
   * At first light the whole British fleet used to be stacked on one point —
   * 286 overlapping pairs at 05:30 — because every ship interpolated from the
   * same column-start position to her own station. The columns now exist from
   * the beginning, and a separation pass parts anything still too close.
   */
  const hullLengthM = (ship: { vesselCategory: string; guns: number | null }): number => {
    switch (ship.vesselCategory) {
      case 'ship-of-the-line':
        return 47 + ((ship.guns ?? 74) - 60) * 0.19;
      case 'frigate':
        return 43;
      case 'brig':
        return 27;
      case 'schooner':
        return 22;
      case 'cutter':
        return 18;
      default:
        return 25;
    }
  };
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const apart = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number =>
    Math.hypot((b.lon - a.lon) * rad * Math.cos(36.285 * rad) * R, (b.lat - a.lat) * rad * R);

  const locked = new Set<string>();
  for (const e of timeline.engagements as unknown as { a: string; b: string; locked?: boolean }[]) {
    if (e.locked) {
      locked.add(`${e.a}|${e.b}`);
      locked.add(`${e.b}|${e.a}`);
    }
  }

  it('keeps every pair of hulls apart, except those documented as locked together', () => {
    const offenders: string[] = [];
    for (const time of dataset.tracks[0]!.keyframes.map((k) => k.t)) {
      const here = dataset.tracks
        .map((track) => ({ id: track.shipId, k: track.keyframes.find((k) => k.t === time) }))
        .filter((p): p is { id: string; k: NonNullable<typeof p.k> } => Boolean(p.k));
      for (let i = 0; i < here.length; i += 1) {
        for (let j = i + 1; j < here.length; j += 1) {
          const a = here[i]!;
          const b = here[j]!;
          if (locked.has(`${a.id}|${b.id}`)) continue;
          const need =
            (hullLengthM(dataset.shipsById.get(a.id)!) + hullLengthM(dataset.shipsById.get(b.id)!)) / 2;
          if (apart(a.k, b.k) < need) offenders.push(`${a.id}/${b.id} at ${time}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('has the British in two columns at first light, not in a heap', () => {
    const atDawn = (id: string) => dataset.tracksById.get(id)!.keyframes[0]!;
    const victory = atDawn('gb-victory');
    const temeraire = atDawn('gb-temeraire');
    // Téméraire is next astern of Victory: in station, not on top of her.
    const gap = apart(victory, temeraire);
    expect(gap).toBeGreaterThan(300);
    expect(gap).toBeLessThan(900);
    // And the two columns are a sea mile or so apart.
    const royalSovereign = atDawn('gb-royal-sovereign');
    expect(apart(victory, royalSovereign)).toBeGreaterThan(1500);
  });
});

describe('the Spratt dispatch', () => {
  it('is in the feed, names both ships and says what rests on his own account', () => {
    const spratt = dataset.dispatches.find((d) => d.id.includes('spratt'));
    expect(spratt).toBeDefined();
    expect(spratt!.text).toMatch(/cutlass/i);
    expect(spratt!.shipIds).toEqual(expect.arrayContaining(['gb-defiance', 'fr-aigle']));
    expect(spratt!.confidence).toBe('high-confidence-reconstruction');
    expect(spratt!.detail).toMatch(/his own later account/i);
    expect(spratt!.sources.length).toBeGreaterThanOrEqual(2);
  });
});

describe('dynamic playback', () => {
  const firstFire = t('11:50');

  it('runs the approach fast and the battle slower', () => {
    expect(dynamicSpeedAt(t('06:00'), firstFire)).toBe(300);
    expect(dynamicSpeedAt(t('11:49'), firstFire)).toBe(300);
    expect(dynamicSpeedAt(firstFire, firstFire)).toBe(120);
    expect(dynamicSpeedAt(t('16:00'), firstFire)).toBe(120);
  });

  it('changes gear as the clock passes the first shots, keeping the direction', () => {
    const clock = new PlaybackClock({ startMs: t('05:30'), endMs: t('18:00') });
    clock.dynamic = true;
    clock.firstFireMs = firstFire;
    clock.seek(t('09:00'));
    expect(clock.get().speed).toBe(300);
    clock.seek(t('13:00'));
    expect(clock.get().speed).toBe(120);
    // Reversing keeps the magnitude the battle calls for, in the other direction.
    clock.reverse();
    expect(clock.get().speed).toBe(-120);
    clock.seek(t('07:00'));
    expect(clock.get().speed).toBe(-300);
  });

  it('leaves the speed alone once a fixed one is chosen', () => {
    const clock = new PlaybackClock({ startMs: t('05:30'), endMs: t('18:00') });
    clock.dynamic = false;
    clock.firstFireMs = firstFire;
    clock.setSpeed(10);
    clock.seek(t('13:00'));
    expect(clock.get().speed).toBe(10);
  });

  it('starts at 300×, which is the pace the approach needs', () => {
    const clock = new PlaybackClock({ startMs: t('05:30'), endMs: t('18:00') });
    expect(clock.get().speed).toBe(300);
  });
});

describe("Dumanoir's van", () => {
  /*
   * The documented sequence, in order: the van stands on to the north-east all
   * afternoon, wears at last at about two o'clock and comes down towards the
   * fighting on the disengaged side, then hauls off to the south-west and
   * escapes. Formidable, Duguay-Trouin, Mont Blanc and Scipion were taken
   * together a fortnight later at Cape Ortegal, which is why they are not among
   * the prizes here. The ships that ran north-east for Cádiz were Gravina's.
   */
  const DUMANOIR = ['fr-formidable', 'fr-duguay-trouin', 'fr-mont-blanc', 'fr-scipion'];
  const at = (id: string, hhmm: string) => interpolateTrack(dataset.tracksById.get(id)!, t(hhmm))!;

  it('stands to the north-east through the early afternoon', () => {
    for (const id of DUMANOIR) {
      const noon = at(id, '12:00');
      const two = at(id, '13:45');
      expect(two.lat, id).toBeGreaterThan(noon.lat);
    }
  });

  it('wears and comes south towards the action at about two o’clock', () => {
    for (const id of DUMANOIR) {
      const before = at(id, '14:00');
      const after = at(id, '15:15');
      expect(after.lat, id).toBeLessThan(before.lat);
    }
  });

  it('leaves the field to the south-west, not towards Cádiz', () => {
    for (const id of DUMANOIR) {
      const wearing = at(id, '15:45');
      const dusk = at(id, '18:00');
      expect(dusk.lat, `${id} should end south of where she turned away`).toBeLessThan(wearing.lat);
      expect(dusk.lon, `${id} should end west of where she turned away`).toBeLessThan(wearing.lon);
    }
  });

  it("sends Gravina's survivors the other way, north-east for Cádiz", () => {
    const gravina = at('es-principe-de-asturias', '17:00');
    const dusk = at('es-principe-de-asturias', '18:00');
    expect(dusk.lat).toBeGreaterThan(gravina.lat);
    expect(dusk.lon).toBeGreaterThan(gravina.lon);
  });

  it('records the direction as history, with its own note and sources', () => {
    const wears = timeline.events.find((e) => e.id === 'ev-dumanoir-wears')!;
    const leaves = timeline.events.find((e) => e.id === 'ev-dumanoir-withdraws')!;
    expect(wears.sources.length).toBeGreaterThanOrEqual(2);
    expect(leaves.confidence).toBe('documented');
    expect(leaves.title).toMatch(/south-west/);
  });
});

describe('two ships in action lie alongside one another', () => {
  /*
   * Ships of the line fought broadside to broadside — yardarm to yardarm, as
   * the phrase has it — because that is where the guns point. Closing a
   * documented pair to within gun range was not enough on its own: they could
   * be bow to bow or end to end, neither of which is how the battle was fought.
   */
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number =>
    Math.hypot((b.lon - a.lon) * rad * Math.cos(36.285 * rad) * R, (b.lat - a.lat) * rad * R);
  const bearing = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => {
    const dLon = (b.lon - a.lon) * rad;
    const y = Math.sin(dLon) * Math.cos(b.lat * rad);
    const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos(dLon);
    return (Math.atan2(y, x) / rad + 360) % 360;
  };

  const pairs = (): { relativeDeg: number; headingDiff: number }[] => {
    const out: { relativeDeg: number; headingDiff: number }[] = [];
    for (const engagement of timeline.engagements) {
      const a = dataset.tracksById.get(engagement.a);
      const b = dataset.tracksById.get(engagement.b);
      if (!a || !b) continue;
      for (let at = engagement.startMs; at <= engagement.endMs; at += 5 * 60_000) {
        const pa = interpolateTrack(a, at);
        const pb = interpolateTrack(b, at);
        if (!pa || !pb || metres(pa, pb) > 400) continue;
        out.push({
          // 90° means she is squarely on the beam, where the broadside bears.
          relativeDeg: Math.abs(((bearing(pa, pb) - pa.headingDeg + 540) % 360) - 180),
          headingDiff: Math.abs(((pb.headingDeg - pa.headingDeg + 540) % 360) - 180),
        });
      }
    }
    return out;
  };

  it('brings a good share of the documented actions into company', () => {
    expect(pairs().length).toBeGreaterThan(350);
  });

  it('has most pairs on roughly parallel or opposed courses, not crossing', () => {
    const close = pairs();
    const aligned = close.filter((p) => p.headingDiff < 35 || p.headingDiff > 145);
    expect(aligned.length / close.length).toBeGreaterThan(0.6);
  });

  it('keeps opponents off each other’s bow and stern', () => {
    // A pair lying end to end — dead ahead or dead astern — could not fight at
    // all. Some raking geometry is right; a fleet of it is not.
    const close = pairs();
    const endOn = close.filter((p) => p.relativeDeg < 20 || p.relativeDeg > 160);
    expect(endOn.length / close.length).toBeLessThan(0.3);
  });
});
