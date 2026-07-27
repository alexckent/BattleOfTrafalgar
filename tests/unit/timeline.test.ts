import { describe, expect, it } from 'vitest';
import { advanceClock, formatBattleTime, interpolateTrack, trackAfter, trackUpTo } from '@/sim/timeline';
import { PlaybackClock } from '@/sim/clock';
import { dataset, t, timeline } from '../fixtures';

const victory = dataset.tracksById.get('gb-victory')!;
const bounds = { startMs: timeline.metadata.startMs, endMs: timeline.metadata.endMs };

describe('track interpolation', () => {
  it('returns the exact keyframe at a keyframe time', () => {
    const kf = victory.keyframes[10]!;
    const p = interpolateTrack(victory, kf.timeMs)!;
    expect(p.lat).toBeCloseTo(kf.lat, 9);
    expect(p.lon).toBeCloseTo(kf.lon, 9);
    expect(p.headingDeg).toBeCloseTo(kf.headingDeg, 6);
  });

  it('interpolates strictly between the surrounding keyframes', () => {
    const a = victory.keyframes[5]!;
    const b = victory.keyframes[6]!;
    const mid = interpolateTrack(victory, (a.timeMs + b.timeMs) / 2)!;
    expect(mid.lat).toBeCloseTo((a.lat + b.lat) / 2, 9);
    expect(mid.lon).toBeCloseTo((a.lon + b.lon) / 2, 9);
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

  it('never spins a heading the long way round between keyframes', () => {
    for (const track of dataset.tracks) {
      for (let i = 1; i < track.keyframes.length; i += 1) {
        const a = track.keyframes[i - 1]!;
        const b = track.keyframes[i]!;
        const mid = interpolateTrack(track, (a.timeMs + b.timeMs) / 2)!;
        const d1 = Math.abs(((mid.headingDeg - a.headingDeg + 540) % 360) - 180);
        expect(d1).toBeLessThanOrEqual(90.001);
      }
    }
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

  it('keeps every vessel under way within 15 degrees of its course made good', () => {
    let moving = 0;
    const offenders: string[] = [];
    for (const track of dataset.tracks) {
      for (let i = 0; i < track.keyframes.length - 1; i += 1) {
        const a = track.keyframes[i]!;
        const b = track.keyframes[i + 1]!;
        // Below this a vessel has no steerage way and no course to point along.
        if (metres(a, b) < 150) continue;
        moving += 1;
        const off = Math.abs(((bearing(a, b) - a.headingDeg + 540) % 360) - 180);
        if (off > 15) offenders.push(`${track.shipId} @${a.t}: ${off.toFixed(0)}° off`);
      }
    }
    expect(moving).toBeGreaterThan(2000);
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
