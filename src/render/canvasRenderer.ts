import type { Projection } from '@/geo/projection';
import type { Dataset } from '@/data/load';
import { worldToScreen, type CameraState } from './camera';
import { controlColour, hex, statusSymbol } from './palette';
import { fireFor, fireIntensity } from './effects';

/** A palette colour at a given opacity, for the 2D context's string colours. */
function withAlpha(colour: number, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${(colour >> 16) & 0xff}, ${(colour >> 8) & 0xff}, ${colour & 0xff}, ${a.toFixed(3)})`;
}
import { buildScene, labelledVessels, type SceneModel } from './sceneModel';
import { hullShape } from './shipArt';
import type { ChartRenderer, RenderFrame, RendererStats } from './types';

/**
 * Canvas 2D fallback renderer.
 *
 * Used when WebGL is unavailable. It draws the same scene model as the WebGL
 * renderer — the real coastline, every vessel in its correct position with its
 * control colour, status symbol and heading, the selected ship's track and the
 * user's position — but it deliberately omits the particle systems (smoke,
 * splashes, muzzle flashes), which are the expensive part. This is a documented
 * reduction, surfaced to the user in the diagnostics panel, not a silent one.
 */
export class CanvasChartRenderer implements ChartRenderer {
  readonly backend = 'canvas' as const;

  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private scene: SceneModel | null = null;
  private frameTimes: number[] = [];
  private lastStats: RendererStats = { fps: 0, drawCalls: 0, particles: 0, visibleVessels: 0, backend: 'canvas' };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly dataset: Dataset,
    private readonly proj: Projection,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser provides neither WebGL nor a 2D canvas context.');
    this.ctx = ctx;
  }

  resize(widthPx: number, heightPx: number): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(widthPx * this.dpr);
    this.canvas.height = Math.round(heightPx * this.dpr);
    this.canvas.style.width = `${widthPx}px`;
    this.canvas.style.height = `${heightPx}px`;
  }

  private applyCamera(cam: CameraState): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.translate(cam.widthPx / 2, cam.heightPx / 2);
    ctx.rotate((cam.rotationDeg * Math.PI) / 180);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.centreX, cam.centreY);
  }

  render(frame: RenderFrame): void {
    const t0 = performance.now();
    const { camera, options } = frame;
    const palette = options.palette;
    const ctx = this.ctx;
    const scene = buildScene(this.dataset, this.proj, frame);
    this.scene = scene;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = hex(palette.sea);
    ctx.fillRect(0, 0, camera.widthPx, camera.heightPx);

    this.applyCamera(camera);

    // Land and coast.
    ctx.fillStyle = hex(palette.land);
    for (const feature of this.dataset.land) {
      for (const polygon of feature.geometry.coordinates) {
        const ring = polygon[0];
        if (!ring) continue;
        ctx.beginPath();
        ring.forEach((pt, i) => {
          const p = this.proj.forward(pt[0] as number, pt[1] as number);
          if (i === 0) ctx.moveTo(p.x, -p.y);
          else ctx.lineTo(p.x, -p.y);
        });
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.strokeStyle = hex(palette.coast);
    ctx.lineWidth = Math.max(1.2 / camera.scale, 12);
    ctx.beginPath();
    for (const feature of this.dataset.coastlines) {
      feature.geometry.coordinates.forEach((pt, i) => {
        const p = this.proj.forward(pt[0] as number, pt[1] as number);
        if (i === 0) ctx.moveTo(p.x, -p.y);
        else ctx.lineTo(p.x, -p.y);
      });
    }
    ctx.stroke();

    if (options.showGrid) {
      const b = this.dataset.timeline.battle.geography.bounds;
      ctx.strokeStyle = hex(palette.grid);
      ctx.lineWidth = Math.max(0.8 / camera.scale, 10);
      ctx.beginPath();
      for (let lat = Math.ceil(b.south / 0.1) * 0.1; lat <= b.north; lat += 0.1) {
        const a = this.proj.forward(b.west, lat);
        const c = this.proj.forward(b.east, lat);
        ctx.moveTo(a.x, -a.y);
        ctx.lineTo(c.x, -c.y);
      }
      for (let lon = Math.ceil(b.west / 0.1) * 0.1; lon <= b.east; lon += 0.1) {
        const a = this.proj.forward(lon, b.south);
        const c = this.proj.forward(lon, b.north);
        ctx.moveTo(a.x, -a.y);
        ctx.lineTo(c.x, -c.y);
      }
      ctx.stroke();
    }

    // Selected track.
    if (scene.selectedPast.length > 1) {
      ctx.strokeStyle = hex(palette.selection);
      ctx.lineWidth = 2.5 / camera.scale;
      ctx.beginPath();
      scene.selectedPast.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, -p.y) : ctx.lineTo(p.x, -p.y)));
      ctx.stroke();
    }

    // Vessels.
    for (const v of scene.vessels) {
      const shape = hullShape(v.ship);
      ctx.save();
      ctx.translate(v.x, -v.y);
      ctx.rotate((v.headingDeg * Math.PI) / 180);
      const drawnPx = v.lengthM * camera.scale;
      if (drawnPx < 9) ctx.scale(9 / drawnPx, 9 / drawnPx);
      ctx.beginPath();
      shape.outline.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt[0], -pt[1]) : ctx.lineTo(pt[0], -pt[1])));
      ctx.closePath();
      ctx.fillStyle = hex(controlColour(palette, v.state.controlledBy, v.state.status));
      ctx.fill();
      ctx.strokeStyle = hex(palette.nations[v.state.originalNation]);
      ctx.lineWidth = Math.max(1.1, v.beamM * 0.1);
      ctx.stroke();
      if (v.selected) {
        ctx.beginPath();
        ctx.arc(0, 0, v.lengthM * 0.85, 0, Math.PI * 2);
        ctx.strokeStyle = hex(palette.selection);
        ctx.lineWidth = Math.max(1.6, v.beamM * 0.16);
        ctx.stroke();
      }
      // The wider, fainter ring marks the vessel the camera is holding.
      if (v.followed) {
        ctx.beginPath();
        ctx.arc(0, 0, v.lengthM * 1.25, 0, Math.PI * 2);
        ctx.strokeStyle = withAlpha(palette.selection, 0.55);
        ctx.lineWidth = Math.max(1.2, v.beamM * 0.1);
        ctx.stroke();
      }
      ctx.restore();
    }

    /*
     * Fire. The Canvas backend omits the gunnery particle systems on purpose —
     * they are the expensive part — but a burning ship is historical
     * information rather than decoration, so it is drawn here too, from the
     * same shared model the WebGL backend uses.
     */
    const wind = this.dataset.timeline.battle.wind;
    let particles = 0;
    for (const v of scene.vessels) {
      const intensity = fireIntensity(v.state, frame.timeMs);
      if (intensity <= 0) continue;
      const fire = fireFor(v.ship.id, frame.timeMs, {
        lengthM: v.lengthM,
        beamM: v.beamM,
        density: options.lowPower ? 0.4 : 0.7,
        windDirFromDeg: wind.directionFromDeg,
        windSpeedMs: wind.speedKn * 0.514444,
        intensity,
        reducedMotion: options.reducedMotion,
      });
      for (const puff of fire.smoke) {
        ctx.beginPath();
        ctx.arc(v.x + puff.offsetX, -(v.y + puff.offsetY), puff.radiusM, 0, Math.PI * 2);
        ctx.fillStyle = withAlpha(palette.smokeDark, puff.alpha);
        ctx.fill();
        particles += 1;
      }
      ctx.beginPath();
      ctx.arc(v.x, -v.y, v.lengthM * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = withAlpha(palette.fire, fire.glow * 0.25);
      ctx.fill();
      // Flame offsets are hull-local, so they turn with her.
      const heading = (v.headingDeg * Math.PI) / 180;
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      for (const flame of fire.flames) {
        const east = flame.offsetX * cos + flame.offsetY * sin;
        const north = flame.offsetY * cos - flame.offsetX * sin;
        ctx.beginPath();
        ctx.arc(v.x + east, -(v.y + north), flame.radiusM, 0, Math.PI * 2);
        ctx.fillStyle = withAlpha(flame.heat > 0.72 ? palette.flash : palette.fire, flame.alpha);
        ctx.fill();
        particles += 1;
      }
    }

    // User position.
    if (scene.userWorld) {
      ctx.save();
      ctx.translate(scene.userWorld.x, -scene.userWorld.y);
      if (scene.userAccuracyM) {
        ctx.beginPath();
        ctx.arc(0, 0, scene.userAccuracyM, 0, Math.PI * 2);
        ctx.fillStyle = `${hex(palette.userAccuracy)}22`;
        ctx.fill();
      }
      ctx.rotate(((frame.userHeadingDeg ?? 0) * Math.PI) / 180);
      const r = 16 / camera.scale;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.4);
      ctx.lineTo(r * 0.85, r);
      ctx.lineTo(0, r * 0.4);
      ctx.lineTo(-r * 0.85, r);
      ctx.closePath();
      ctx.fillStyle = hex(palette.user);
      ctx.fill();
      ctx.restore();
    }

    // Labels, drawn in screen space so they are always upright.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.font = '12px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const v of labelledVessels(scene, camera, options.showAllLabels)) {
      const s = worldToScreen(camera, v.x, v.y);
      if (s.x < 0 || s.y < 0 || s.x > camera.widthPx || s.y > camera.heightPx) continue;
      const symbol = statusSymbol(v.state.status);
      const text = symbol ? `${symbol} ${v.ship.displayName}` : v.ship.displayName;
      ctx.strokeStyle = '#07161c';
      ctx.lineWidth = 3;
      ctx.strokeText(text, s.x, s.y + 10);
      ctx.fillStyle = hex(v.selected ? palette.selection : palette.ink);
      ctx.fillText(text, s.x, s.y + 10);
    }

    const dt = performance.now() - t0;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 60) this.frameTimes.shift();
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.lastStats = {
      fps: Math.min(120, Math.round(1000 / Math.max(avg, 1000 / 120))),
      drawCalls: scene.vessels.length,
      particles,
      visibleVessels: scene.vessels.length,
      backend: 'canvas',
    };
  }

  /**
   * Every vessel under the tap, nearest first.
   *
   * A melee stacks hulls on top of one another — a captured ship lies with her
   * captor alongside, a dismasted hulk drifts under the guns of the ship that
   * dismasted her — and returning only the closest made the ones underneath
   * unselectable however carefully they were tapped. The caller cycles through
   * this list on repeated taps in the same place.
   */
  pickAll(camera: CameraState, sx: number, sy: number): string[] {
    const scene = this.scene;
    if (!scene) return [];
    // Hit radius is at least 22 CSS px so small vessels stay tappable without
    // being drawn any larger.
    const hits: { id: string; d: number }[] = [];
    for (const v of scene.vessels) {
      const s = worldToScreen(camera, v.x, v.y);
      const d = Math.hypot(s.x - sx, s.y - sy);
      const radius = Math.max(22, (v.lengthM * camera.scale) / 2);
      if (d <= radius) hits.push({ id: v.ship.id, d });
    }
    return hits.sort((a, b) => a.d - b.d).map((h) => h.id);
  }

  pick(camera: CameraState, sx: number, sy: number): string | null {
    return this.pickAll(camera, sx, sy)[0] ?? null;
  }

  stats(): RendererStats {
    return this.lastStats;
  }

  destroy(): void {
    /* nothing to release: the canvas is owned by React */
  }
}
