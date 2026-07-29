import type { Projection } from '@/geo/projection';
import type { Dataset } from '@/data/load';
import { worldToScreen, type CameraState } from './camera';
import { controlColour, hex, statusSymbol } from './palette';
import {
  explosionFor,
  fireFor,
  fireIntensity,
  gunportFlashesFor,
  impactsFor,
  smokeFor,
  splashesFor,
  swellPhaseM,
  SWELL_SPACING_M,
  wreckFor,
} from './effects';

/** A palette colour at a given opacity, for the 2D context's string colours. */
function withAlpha(colour: number, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${(colour >> 16) & 0xff}, ${(colour >> 8) & 0xff}, ${colour & 0xff}, ${a.toFixed(3)})`;
}
import { labelPriority, placeLabels } from './labels';
import { buildScene, labelledVessels, type SceneModel } from './sceneModel';
import { hullShape, sailBelly, sailPlan } from './shipArt';
import type { ChartRenderer, RenderFrame, RendererStats } from './types';

/**
 * Canvas 2D fallback renderer.
 *
 * Used when WebGL is unavailable. It draws the same scene model as the WebGL
 * renderer, from the same shared effect functions: the real coastline, every
 * vessel with her sails, control colour, status symbol and heading, the
 * gunport flashes of a rolling broadside, the splinters a hit threw, fires,
 * the destruction of Achille, and the user's position.
 *
 * What it does not do is the *volume*. Every particle here is a separate 2D
 * path, where the WebGL backend batches thousands of sprites, so the smoke —
 * by far the heaviest part, and the part that survives longest on screen — is
 * drawn at a fraction of the count and only for the most recent broadsides.
 * The difference is one of density, not of what is shown, and the diagnostics
 * panel names the backend in use so a viewer knows which they are looking at.
 */

/** Smoke is the expensive part: only the newest broadsides get any here. */
const CANVAS_SMOKE_WINDOW_MS = 30_000;
const CANVAS_SMOKE_DENSITY = 0.25;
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

    // The swell, faded with the zoom exactly as the WebGL backend fades it.
    if (scene.budget.swell > 0) {
      const phase = options.reducedMotion ? 0 : swellPhaseM(frame.timeMs);
      const half = (Math.max(camera.widthPx, camera.heightPx) / camera.scale) * 0.75;
      const count = Math.min(60, Math.ceil((half * 2) / SWELL_SPACING_M));
      ctx.strokeStyle = withAlpha(palette.gridStrong, 0.1 * scene.budget.swell);
      ctx.lineWidth = Math.max(1.2 / camera.scale, 6);
      ctx.beginPath();
      for (let i = 0; i < count; i += 1) {
        // The swell ran in from the west, so the crests lie north–south.
        const x = camera.centreX + (i - Math.floor(count / 2)) * SWELL_SPACING_M + phase;
        ctx.moveTo(x, -(camera.centreY - half));
        ctx.lineTo(x, -(camera.centreY + half));
      }
      ctx.stroke();
    }

    // Vessels.
    const windFrom = this.dataset.timeline.battle.wind.directionFromDeg;
    let particles = 0;
    for (const v of scene.vessels) {
      const shape = hullShape(v.ship);
      const wreck = v.destroyedAgeMs !== null ? wreckFor(v.destroyedAgeMs) : null;
      ctx.save();
      ctx.globalAlpha = wreck ? wreck.alpha : 1;
      ctx.translate(v.x, -v.y);
      ctx.rotate((v.headingDeg * Math.PI) / 180);
      const drawnPx = v.lengthM * camera.scale;
      if (drawnPx < 9) ctx.scale(9 / drawnPx, 9 / drawnPx);
      // Heel from the swell narrows her; a wreck settles as well as heeling.
      const heel = Math.abs(v.roll) * 0.12 + (wreck ? (wreck.listDeg / 90) * 0.7 : 0);
      const settle = wreck ? 0.55 + wreck.afloat * 0.45 : 1;
      ctx.scale((1 - heel) * settle, settle);
      ctx.beginPath();
      shape.outline.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt[0], -pt[1]) : ctx.lineTo(pt[0], -pt[1])));
      ctx.closePath();
      ctx.fillStyle = hex(controlColour(palette, v.state.controlledBy, v.state.status));
      ctx.fill();
      ctx.strokeStyle = hex(palette.nations[v.state.originalNation]);
      ctx.lineWidth = Math.max(1.1, v.beamM * 0.1);
      ctx.stroke();

      // Yards and canvas, bellying to leeward, from the same shared plan the
      // WebGL backend draws.
      if (!wreck && v.sailSet > 0 && v.standingMasts > 0) {
        const plan = sailPlan(v.ship);
        const belly = sailBelly(v.headingDeg, windFrom);
        ctx.strokeStyle = withAlpha(palette.ink, 0.75);
        ctx.lineWidth = Math.max(0.35, v.beamM * 0.045);
        for (let m = 0; m < Math.min(v.standingMasts, plan.length); m += 1) {
          for (const yard of plan[m] ?? []) {
            const halfSpan = yard.halfSpanM;
            // Under fighting sail the courses are hauled up; the yard stays.
            if (yard.kind === 'course' ? v.sailSet > 0.75 : v.sailSet > 0.2) {
              const drop = yard.dropM * v.sailSet;
              ctx.beginPath();
              ctx.moveTo(-halfSpan, -yard.alongM);
              ctx.quadraticCurveTo(belly.x * drop, -(yard.alongM + belly.y * drop), halfSpan, -yard.alongM);
              ctx.closePath();
              ctx.fillStyle = withAlpha(0xf2e9d6, 0.34 + 0.28 * v.sailSet);
              ctx.fill();
            }
            ctx.beginPath();
            ctx.moveTo(-halfSpan, -yard.alongM);
            ctx.lineTo(halfSpan, -yard.alongM);
            ctx.stroke();
          }
        }
      }

      // The rolling broadside and the splinters, both in her own frame.
      if (!options.reducedMotion) {
        for (const { broadside: b, firerSide, targetSide } of scene.gunnery) {
          if (b.shipId === v.ship.id && scene.budget.gunports > 0) {
            for (const port of gunportFlashesFor(b, frame.timeMs, {
              lengthM: v.lengthM,
              beamM: v.beamM,
              decks: v.decks,
              side: firerSide,
              density:
                (options.lowPower ? 0.4 : 0.8) *
                (0.35 + scene.budget.gunports * 0.65) *
                (1 + scene.budget.closeQuarters),
            })) {
              ctx.beginPath();
              ctx.arc(port.offsetX, -port.offsetY, port.radiusM, 0, Math.PI * 2);
              ctx.fillStyle = withAlpha(
                port.heat > 0.8 ? palette.flash : palette.fire,
                port.alpha * scene.budget.gunports,
              );
              ctx.fill();
              particles += 1;
            }
          }
          if (b.targetId === v.ship.id && scene.budget.splinters > 0) {
            for (const hit of impactsFor(b, frame.timeMs, {
              lengthM: v.lengthM,
              beamM: v.beamM,
              side: targetSide,
              density: (options.lowPower ? 0.4 : 0.8) * (0.4 + scene.budget.splinters * 0.6),
            })) {
              ctx.strokeStyle = withAlpha(palette.parchment, hit.alpha * 0.8 * scene.budget.splinters);
              ctx.lineWidth = Math.max(0.2, v.beamM * 0.035);
              ctx.beginPath();
              for (const sp of hit.splinters) {
                ctx.moveTo(hit.offsetX, -hit.offsetY);
                ctx.lineTo(hit.offsetX + sp.dx, -(hit.offsetY + sp.dy));
              }
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(hit.offsetX, -hit.offsetY, hit.radiusM, 0, Math.PI * 2);
              ctx.fillStyle = withAlpha(palette.smokeDark, hit.alpha * 0.8 * scene.budget.splinters);
              ctx.fill();
              particles += 1;
            }
          }
        }
      }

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
    const windSpeedMs = wind.speedKn * 0.514444;

    /*
     * Powder smoke and near-miss splashes, at a fraction of the count and only
     * for the newest broadsides. A five-hour fleet action leaves several
     * hundred puffs standing on the WebGL chart; the same number of separate
     * 2D arcs would not hold a frame rate on the hardware that needs this
     * backend at all.
     */
    if (!options.reducedMotion) {
      for (const b of scene.broadsides) {
        if (frame.timeMs - b.firedAtMs > CANVAS_SMOKE_WINDOW_MS) continue;
        const firer = scene.vesselById.get(b.shipId);
        if (!firer) continue;
        const smokeDensity = (options.lowPower ? 0.4 : 1) * CANVAS_SMOKE_DENSITY;
        for (const puff of smokeFor(b, frame.timeMs, wind.directionFromDeg, windSpeedMs, smokeDensity)) {
          ctx.beginPath();
          ctx.arc(firer.x + puff.offsetX, -(firer.y + puff.offsetY), puff.radiusM, 0, Math.PI * 2);
          ctx.fillStyle = withAlpha(puff.lit > 0.45 ? palette.flash : palette.smoke, puff.alpha * 0.8);
          ctx.fill();
          particles += 1;
        }
        const target = scene.vesselById.get(b.targetId);
        if (!target) continue;
        for (const sp of splashesFor(b, frame.timeMs, smokeDensity)) {
          ctx.beginPath();
          ctx.arc(target.x + sp.offsetX, -(target.y + sp.offsetY), sp.radiusM, 0, Math.PI * 2);
          ctx.fillStyle = withAlpha(palette.splash, sp.alpha);
          ctx.fill();
          particles += 1;
        }
      }
    }

    /* The destruction of Achille, from the same shared model. */
    for (const v of scene.vessels) {
      if (v.destroyedAgeMs === null) continue;
      const wreck = wreckFor(v.destroyedAgeMs);
      if (!wreck) continue;
      if (v.destroyedBy === 'explosion') {
        const blast = explosionFor(v.ship.id, v.destroyedAgeMs, {
          lengthM: v.lengthM,
          beamM: v.beamM,
          density: options.lowPower ? 0.4 : 0.7,
          windDirFromDeg: wind.directionFromDeg,
          windSpeedMs,
          reducedMotion: options.reducedMotion,
        });
        if (blast) {
          for (const puff of blast.smoke) {
            ctx.beginPath();
            ctx.arc(v.x + puff.offsetX, -(v.y + puff.offsetY), puff.radiusM, 0, Math.PI * 2);
            ctx.fillStyle = withAlpha(puff.lit > 0.5 ? palette.fire : palette.smokeDark, puff.alpha);
            ctx.fill();
            particles += 1;
          }
          if (blast.shockAlpha > 0) {
            ctx.beginPath();
            ctx.arc(v.x, -v.y, blast.shockRingM, 0, Math.PI * 2);
            ctx.strokeStyle = withAlpha(palette.splash, blast.shockAlpha);
            ctx.lineWidth = Math.max(2 / camera.scale, v.beamM * 0.4);
            ctx.stroke();
          }
          for (const flame of blast.fireball) {
            ctx.beginPath();
            ctx.arc(v.x + flame.offsetX, -(v.y + flame.offsetY), flame.radiusM, 0, Math.PI * 2);
            ctx.fillStyle = withAlpha(flame.heat > 0.6 ? palette.flash : palette.fire, flame.alpha);
            ctx.fill();
            particles += 1;
          }
          for (const piece of blast.debris) {
            ctx.strokeStyle = withAlpha(palette.wreck, piece.alpha);
            ctx.lineWidth = Math.max(0.6, v.beamM * 0.09);
            ctx.beginPath();
            if (piece.spar) {
              const cos = Math.cos(piece.angle) * piece.radiusM;
              const sin = Math.sin(piece.angle) * piece.radiusM;
              ctx.moveTo(v.x + piece.offsetX - cos, -(v.y + piece.offsetY) - sin);
              ctx.lineTo(v.x + piece.offsetX + cos, -(v.y + piece.offsetY) + sin);
              ctx.stroke();
            } else {
              ctx.arc(v.x + piece.offsetX, -(v.y + piece.offsetY), piece.radiusM, 0, Math.PI * 2);
              ctx.fillStyle = withAlpha(palette.wreck, piece.alpha * 0.9);
              ctx.fill();
            }
            particles += 1;
          }
          if (blast.flash > 0) {
            ctx.beginPath();
            ctx.arc(v.x, -v.y, v.lengthM * (1.5 + blast.flash * 3), 0, Math.PI * 2);
            ctx.fillStyle = withAlpha(palette.flash, blast.flash * 0.7);
            ctx.fill();
          }
        }
      }
      // She was still burning as she settled.
      if (wreck.burning > 0.02) {
        const embers = fireFor(`${v.ship.id}-wreck`, frame.timeMs, {
          lengthM: v.lengthM,
          beamM: v.beamM,
          density: options.lowPower ? 0.4 : 0.7,
          windDirFromDeg: wind.directionFromDeg,
          windSpeedMs,
          intensity: wreck.burning,
          reducedMotion: options.reducedMotion,
        });
        for (const flame of embers.flames) {
          ctx.beginPath();
          ctx.arc(v.x + flame.offsetX, -(v.y + flame.offsetY), flame.radiusM, 0, Math.PI * 2);
          ctx.fillStyle = withAlpha(flame.heat > 0.72 ? palette.flash : palette.fire, flame.alpha * wreck.alpha);
          ctx.fill();
          particles += 1;
        }
      }
    }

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
    /*
     * The same placement the WebGL backend uses, with the 2D context's own
     * text metrics: names are placed in priority order, moved out of one
     * another's way, and joined back to their hull with a leader where they
     * had to travel to find room.
     */
    const labelled = labelledVessels(scene, camera, options.showAllLabels);
    const selectedById = new Map(labelled.map((v) => [v.ship.id, v.selected]));
    const placed = placeLabels(
      labelled.map((v) => {
        const s = worldToScreen(camera, v.x, v.y);
        const symbol = statusSymbol(v.state.status);
        return {
          id: v.ship.id,
          text: symbol ? `${symbol} ${v.ship.displayName}` : v.ship.displayName,
          x: s.x,
          y: s.y,
          priority: labelPriority(v),
          selected: v.selected,
        };
      }),
      {
        widthPx: camera.widthPx,
        heightPx: camera.heightPx,
        fontSize: 12,
        measure: (text) => ctx.measureText(text).width,
        exclusions: frame.labelExclusions,
      },
    );
    for (const label of placed) {
      if (label.leader) {
        ctx.strokeStyle = withAlpha(palette.inkFaint, 0.45);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(label.anchorX, label.anchorY);
        ctx.lineTo(label.x, label.y + 7);
        ctx.stroke();
      }
      ctx.globalAlpha = label.alpha;
      ctx.strokeStyle = '#07161c';
      ctx.lineWidth = 3;
      ctx.strokeText(label.text, label.x, label.y);
      ctx.fillStyle = hex(selectedById.get(label.id) ? palette.selection : palette.ink);
      ctx.fillText(label.text, label.x, label.y);
      ctx.globalAlpha = 1;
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
