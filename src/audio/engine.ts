/**
 * Sound.
 *
 * Every sound in this application is **synthesised at runtime** by the Web
 * Audio API from the original code below. No recorded sample is bundled and
 * none is downloaded, which means:
 *   - there is nothing to licence, and nothing from any commercial game;
 *   - the offline package carries no audio bytes at all;
 *   - the app is completely functional with audio switched off, which is the
 *     default until the user turns it on.
 *
 * Sea and wind are filtered noise; rigging is a sparse set of damped
 * resonances; a cannon is a short noise burst through a low-pass sweep with an
 * exponential tail. Volume scales with zoom and with how close the listener is
 * to the firing, and a hard limit stops a fleet action becoming a continuous
 * roar.
 */

export interface AudioOptions {
  enabled: boolean;
  muted: boolean;
  /** 0..1, scaled by zoom and proximity. */
  intensity: number;
}

const MAX_CANNONS_PER_SECOND = 4;

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic noise, so the ambience is identical run to run.
  let seed = 18051021;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private seaSource: AudioBufferSourceNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private lastCannonTimes: number[] = [];
  private started = false;

  get isRunning(): boolean {
    return this.started && this.ctx?.state === 'running';
  }

  /** True once a context exists but the browser is holding it suspended. */
  get needsGesture(): boolean {
    return this.started && this.ctx?.state === 'suspended';
  }

  /** Must be called from a user gesture; browsers block audio otherwise. */
  async start(): Promise<void> {
    if (this.started) {
      await this.ctx?.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0.5;
    this.ambienceGain.connect(this.master);

    const buffer = noiseBuffer(ctx, 4);

    // Sea: low-passed noise with a slow amplitude swell.
    const sea = ctx.createBufferSource();
    sea.buffer = buffer;
    sea.loop = true;
    const seaFilter = ctx.createBiquadFilter();
    seaFilter.type = 'lowpass';
    seaFilter.frequency.value = 420;
    const seaGain = ctx.createGain();
    seaGain.gain.value = 0.32;
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.09;
    const swellGain = ctx.createGain();
    swellGain.gain.value = 0.12;
    swell.connect(swellGain).connect(seaGain.gain);
    sea.connect(seaFilter).connect(seaGain).connect(this.ambienceGain);
    sea.start();
    swell.start();
    this.seaSource = sea;

    // Wind: band-passed noise, quieter — the day was nearly calm.
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 1100;
    windFilter.Q.value = 0.7;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.06;
    wind.connect(windFilter).connect(windGain).connect(this.ambienceGain);
    wind.start();
    this.windSource = wind;

    // Rigging: sparse damped resonances.
    const rig = ctx.createBufferSource();
    rig.buffer = buffer;
    rig.loop = true;
    const rigFilter = ctx.createBiquadFilter();
    rigFilter.type = 'bandpass';
    rigFilter.frequency.value = 240;
    rigFilter.Q.value = 12;
    const rigGain = ctx.createGain();
    rigGain.gain.value = 0.02;
    rig.connect(rigFilter).connect(rigGain).connect(this.ambienceGain);
    rig.start();

    this.started = true;
  }

  setOptions(options: AudioOptions): void {
    if (!this.ctx || !this.master) return;
    const target = options.enabled && !options.muted ? Math.max(0, Math.min(1, options.intensity)) * 0.6 : 0;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  /** Duck the sound when the app is hidden, without tearing the graph down. */
  setVisible(visible: boolean): void {
    if (!this.ctx) return;
    if (visible) void this.ctx.resume();
    else void this.ctx.suspend();
  }

  /**
   * A single gun. `proximity` is 0..1 (1 = alongside the viewer's centre of
   * view). Rate-limited so a fleet action never becomes a continuous barrage.
   */
  cannon(proximity: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.lastCannonTimes = this.lastCannonTimes.filter((t) => now - t < 1);
    if (this.lastCannonTimes.length >= MAX_CANNONS_PER_SECOND) return;
    this.lastCannonTimes.push(now);

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.35);
    const gain = ctx.createGain();
    const peak = 0.35 * Math.max(0.05, Math.min(1, proximity));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    src.connect(filter).connect(gain).connect(master);
    src.start(now);
    src.stop(now + 0.5);
  }

  /** Hull impact: shorter, drier, higher. */
  impact(proximity: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.2);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12 * Math.max(0.05, proximity), now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    src.connect(filter).connect(gain).connect(master);
    src.start(now);
    src.stop(now + 0.25);
  }

  destroy(): void {
    this.seaSource?.stop();
    this.windSource?.stop();
    void this.ctx?.close();
    this.ctx = null;
    this.started = false;
  }
}

export const audioEngine = new AudioEngine();
