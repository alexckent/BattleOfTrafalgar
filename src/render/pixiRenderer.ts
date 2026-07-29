import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
  type ColorSource,
} from 'pixi.js';
import type { Projection } from '@/geo/projection';
import type { Dataset } from '@/data/load';
import { detailLevel, worldToScreen, type CameraState } from './camera';
import {
  broadsideGlow,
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
import { controlColour, damageAlpha, daylightTint, statusSymbol, type Palette } from './palette';
import { labelPriority, placeLabels, type LabelCandidate } from './labels';
import { buildScene, labelledVessels, type SceneModel, type VesselVisual } from './sceneModel';
import { ensignFor, hullShape, sailBelly, sailPlan } from './shipArt';
import type { ChartRenderer, RenderFrame, RendererStats } from './types';

/**
 * WebGL chart renderer.
 *
 * Layer strategy:
 *  - The chart base (land, coast, grid, decorative rhumb lines, place markers)
 *    is drawn ONCE in world metres into a `world` container. Panning, zooming
 *    and rotating are then a single container transform, not a redraw.
 *  - Vessels are persistent display objects. Their geometry is redrawn only
 *    when their appearance state changes; every frame only sets position,
 *    rotation and visibility.
 *  - Smoke, flashes and splashes come from fixed object pools of sprites, so
 *    no allocation happens per frame.
 *  - Labels live in a screen-space layer and are counter-rotated so they stay
 *    upright when the chart turns.
 */

const SMOKE_POOL = 900;
const SPLASH_POOL = 260;
const FLASH_POOL = 160;

function radialTexture(size: number, soft: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(soft, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(canvas);
}

interface VesselNode {
  container: Container;
  hull: Graphics;
  /** Yards and canvas. Redrawn when the wind's bearing on her changes. */
  sails: Graphics;
  ensign: Graphics;
  flash: Graphics;
  /** Strikes on this hull: the splinters her own timbers threw. */
  hits: Graphics;
  wake: Graphics;
  appearanceKey: string;
  sailKey: string;
}

export class PixiChartRenderer implements ChartRenderer {
  readonly backend = 'webgl' as const;

  private app: Application;
  private root = new Container();
  private chartLayer = new Container();
  private uncertaintyLayer = new Container();
  private trackLayer = new Container();
  private smokeLayer = new Container();
  private vesselLayer = new Container();
  private effectLayer = new Container();
  private userLayer = new Container();
  private labelLayer = new Container();

  private chartGraphics = new Graphics();
  private gridGraphics = new Graphics();
  /** The swell, redrawn each frame; only visible when zoomed in far enough. */
  private swellGraphics = new Graphics();
  /** Shock ring and debris: geometry that does not fit the sprite pools. */
  private effectGraphics = new Graphics();
  private trackGraphics = new Graphics();
  private uncertaintyGraphics = new Graphics();
  private userGraphics = new Graphics();

  private smokePool: Sprite[] = [];
  private splashPool: Sprite[] = [];
  private flashPool: Sprite[] = [];
  private labelPool: Text[] = [];
  /** Leader lines joining a moved label back to the hull it names. */
  private labelLeaders = new Graphics();
  /** Where the interface furniture is, so names stay out from under it. */
  private labelExclusions: readonly { x0: number; y0: number; x1: number; y1: number }[] = [];
  /** Measured text widths, so placement uses real metrics rather than a guess. */
  private textWidths = new Map<string, number>();
  private vesselNodes = new Map<string, VesselNode>();

  private smokeTexture: Texture;
  private sharpTexture: Texture;

  private lastScaleForStatic = 0;
  private lastGridVisible = true;
  private lastPaletteKey = '';
  private frameTimes: number[] = [];
  private lastStats: RendererStats = { fps: 0, drawCalls: 0, particles: 0, visibleVessels: 0, backend: 'webgl' };
  private scene: SceneModel | null = null;
  private lastCamera: CameraState | null = null;
  private destroyed = false;

  private constructor(
    app: Application,
    private readonly dataset: Dataset,
    private readonly proj: Projection,
  ) {
    this.app = app;
    this.smokeTexture = radialTexture(128, 0.35);
    this.sharpTexture = radialTexture(64, 0.7);

    this.root.addChild(
      this.chartLayer,
      this.uncertaintyLayer,
      this.trackLayer,
      this.vesselLayer,
      this.smokeLayer,
      this.effectLayer,
      this.userLayer,
    );
    // The swell goes down first, so the coast is drawn over the open water.
    this.chartLayer.addChild(this.swellGraphics, this.chartGraphics, this.gridGraphics);
    this.effectLayer.addChild(this.effectGraphics);
    this.trackLayer.addChild(this.trackGraphics);
    this.uncertaintyLayer.addChild(this.uncertaintyGraphics);
    this.userLayer.addChild(this.userGraphics);
    this.labelLayer.addChild(this.labelLeaders);
    this.app.stage.addChild(this.root, this.labelLayer);

    for (let i = 0; i < SMOKE_POOL; i += 1) {
      const s = new Sprite(this.smokeTexture);
      s.anchor.set(0.5);
      s.visible = false;
      this.smokeLayer.addChild(s);
      this.smokePool.push(s);
    }
    for (let i = 0; i < SPLASH_POOL; i += 1) {
      const s = new Sprite(this.sharpTexture);
      s.anchor.set(0.5);
      s.visible = false;
      this.effectLayer.addChild(s);
      this.splashPool.push(s);
    }
    for (let i = 0; i < FLASH_POOL; i += 1) {
      const s = new Sprite(this.sharpTexture);
      s.anchor.set(0.5);
      s.visible = false;
      this.effectLayer.addChild(s);
      this.flashPool.push(s);
    }
  }

  static async create(
    canvas: HTMLCanvasElement,
    dataset: Dataset,
    proj: Projection,
    widthPx: number,
    heightPx: number,
  ): Promise<PixiChartRenderer> {
    const app = new Application();
    await app.init({
      canvas,
      width: widthPx,
      height: heightPx,
      antialias: true,
      backgroundAlpha: 1,
      background: 0x14313d,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      autoDensity: true,
      preference: 'webgl',
    });
    // The application drives rendering from our own loop, not Pixi's ticker.
    app.ticker.stop();
    return new PixiChartRenderer(app, dataset, proj);
  }

  resize(widthPx: number, heightPx: number): void {
    if (this.destroyed) return;
    this.app.renderer.resize(widthPx, heightPx);
  }

  /* ---------------- static chart ---------------- */

  private drawStaticChart(palette: Palette, scale: number, showGrid: boolean): void {
    const g = this.chartGraphics;
    g.clear();

    // Land first, then the coastline stroke on top.
    for (const feature of this.dataset.land) {
      for (const polygon of feature.geometry.coordinates) {
        const ring = polygon[0];
        if (!ring) continue;
        let started = false;
        for (const pt of ring) {
          const p = this.proj.forward(pt[0] as number, pt[1] as number);
          if (!started) {
            g.moveTo(p.x, -p.y);
            started = true;
          } else g.lineTo(p.x, -p.y);
        }
        g.closePath();
      }
    }
    g.fill({ color: palette.land as ColorSource, alpha: 0.95 });

    const coastWidth = Math.max(1.2 / scale, 12);
    for (const feature of this.dataset.coastlines) {
      let started = false;
      for (const pt of feature.geometry.coordinates) {
        const p = this.proj.forward(pt[0] as number, pt[1] as number);
        if (!started) {
          g.moveTo(p.x, -p.y);
          started = true;
        } else g.lineTo(p.x, -p.y);
      }
    }
    g.stroke({ color: palette.coast as ColorSource, width: coastWidth, alpha: 0.85 });

    // Decorative rhumb lines: an original chart flourish, explicitly labelled
    // decorative in the legend, carrying no survey meaning whatsoever.
    const centre = this.proj.forward(
      this.dataset.timeline.battle.geography.theatre.centre.lon,
      this.dataset.timeline.battle.geography.theatre.centre.lat,
    );
    const rhumbR = 46_000;
    for (let i = 0; i < 16; i += 1) {
      const a = (i * Math.PI * 2) / 16;
      g.moveTo(centre.x, -centre.y);
      g.lineTo(centre.x + Math.sin(a) * rhumbR, -(centre.y + Math.cos(a) * rhumbR));
    }
    g.stroke({ color: palette.brass as ColorSource, width: Math.max(0.6 / scale, 8), alpha: 0.1 });

    // Battle-theatre geofence ring.
    const theatre = this.dataset.timeline.battle.geography.theatre;
    g.circle(centre.x, -centre.y, theatre.radiusKm * 1000);
    g.stroke({ color: palette.theatre as ColorSource, width: Math.max(1.4 / scale, 18), alpha: 0.5 });

    // Place markers.
    for (const feature of this.dataset.places) {
      const c = feature.geometry.coordinates;
      const p = this.proj.forward(c[0] as number, c[1] as number);
      g.circle(p.x, -p.y, Math.max(3 / scale, 45));
    }
    g.fill({ color: palette.ink as ColorSource, alpha: 0.85 });

    // Latitude / longitude graticule.
    const grid = this.gridGraphics;
    grid.clear();
    grid.visible = showGrid;
    if (showGrid) {
      const b = this.dataset.timeline.battle.geography.bounds;
      const step = 0.1;
      for (let lat = Math.ceil(b.south / step) * step; lat <= b.north; lat += step) {
        const a = this.proj.forward(b.west, lat);
        const c = this.proj.forward(b.east, lat);
        grid.moveTo(a.x, -a.y);
        grid.lineTo(c.x, -c.y);
      }
      for (let lon = Math.ceil(b.west / step) * step; lon <= b.east; lon += step) {
        const a = this.proj.forward(lon, b.south);
        const c = this.proj.forward(lon, b.north);
        grid.moveTo(a.x, -a.y);
        grid.lineTo(c.x, -c.y);
      }
      grid.stroke({ color: palette.grid as ColorSource, width: Math.max(0.8 / scale, 10), alpha: 0.55 });
    }
  }

  /* ---------------- vessels ---------------- */

  private appearanceKey(v: VesselVisual, palette: Palette): string {
    return [
      v.state.status,
      v.state.damage,
      v.state.controlledBy,
      v.state.flagState,
      v.standingMasts,
      v.selected ? 's' : '-',
      v.followed ? 'f' : '-',
      palette.nations.British,
      palette.nations.Spanish,
    ].join('|');
  }

  private ensureVesselNode(v: VesselVisual): VesselNode {
    let node = this.vesselNodes.get(v.ship.id);
    if (node) return node;
    const container = new Container();
    const wake = new Graphics();
    const hull = new Graphics();
    const sails = new Graphics();
    const ensign = new Graphics();
    const flash = new Graphics();
    const hits = new Graphics();
    container.addChild(wake, hull, sails, ensign, flash, hits);
    this.vesselLayer.addChild(container);
    node = { container, hull, sails, ensign, flash, hits, wake, appearanceKey: '', sailKey: '' };
    this.vesselNodes.set(v.ship.id, node);
    return node;
  }

  /**
   * The yards and what is set on them.
   *
   * Drawn into their own display object because, unlike the hull, they depend
   * on where the wind is: the canvas bellies to leeward, so it has to be
   * redrawn when the vessel's heading relative to the wind changes. The bearing
   * is quantised into sixteen buckets so that a slow turn redraws the sails a
   * handful of times rather than on every frame.
   */
  private drawSails(node: VesselNode, v: VesselVisual, palette: Palette, windDirFromDeg: number): void {
    const g = node.sails;
    g.clear();
    if (v.sailSet <= 0 || v.standingMasts <= 0) return;
    // `sailSet` already carries the zoom fade from the scene model.

    const plan = sailPlan(v.ship);
    const belly = sailBelly(v.headingDeg, windDirFromDeg);
    const canvasColour = v.state.controlledBy === 'British' ? 0xf2e9d6 : 0xefe4cd;

    for (let m = 0; m < Math.min(v.standingMasts, plan.length); m += 1) {
      const yards = plan[m];
      if (!yards) continue;
      for (const yard of yards) {
        const half = yard.halfSpanM;
        /*
         * Fighting sail. Ships went into action under topsails, with the
         * courses commonly hauled up out of the way of the guns and the risk
         * of fire, so a ship in action shows her course yards bare. The yard
         * is crossed either way — it is part of the ship, not of the sail.
         */
        const set = yard.kind === 'course' ? v.sailSet > 0.75 : v.sailSet > 0.2;
        if (set) {
          const drop = yard.dropM * v.sailSet;
          // The sail: a shallow bag of canvas hanging from the yard and pushed
          // to leeward. Three points are enough to read at chart scale.
          g.moveTo(-half, -yard.alongM);
          g.quadraticCurveTo(belly.x * drop, -(yard.alongM + belly.y * drop), half, -yard.alongM);
          g.lineTo(-half, -yard.alongM);
          g.fill({ color: canvasColour as ColorSource, alpha: 0.34 + 0.28 * v.sailSet });
        }

        // The yard itself.
        g.moveTo(-half, -yard.alongM);
        g.lineTo(half, -yard.alongM);
      }
    }
    g.stroke({ color: palette.ink as ColorSource, width: Math.max(0.35, v.beamM * 0.045), alpha: 0.75 });

    // Fore-and-aft stays running the length of her, which is what makes a
    // ship-rigged vessel read as rigged at all when she is small on screen.
    const shape = hullShape(v.ship);
    const standing = shape.masts.slice(0, v.standingMasts);
    if (standing.length > 1) {
      for (let i = 0; i < standing.length - 1; i += 1) {
        g.moveTo(0, -(standing[i] as number));
        g.lineTo(0, -(standing[i + 1] as number));
      }
      g.stroke({ color: palette.ink as ColorSource, width: Math.max(0.25, v.beamM * 0.03), alpha: 0.45 });
    }
  }

  private drawVessel(node: VesselNode, v: VesselVisual, palette: Palette): void {
    const shape = hullShape(v.ship);
    const g = node.hull;
    g.clear();

    const colour = controlColour(palette, v.state.controlledBy, v.state.status);
    const alpha = damageAlpha(v.state.damage);

    // Hull.
    const outline = shape.outline;
    const first = outline[0] as [number, number];
    g.moveTo(first[0], -first[1]);
    for (let i = 1; i < outline.length; i += 1) {
      const p = outline[i] as [number, number];
      g.lineTo(p[0], -p[1]);
    }
    g.closePath();
    g.fill({ color: colour as ColorSource, alpha });

    // Original-nation identity band. This is retained after capture so the
    // vessel's original nationality is always visible.
    const originalColour = palette.nations[v.state.originalNation];
    g.stroke({ color: originalColour as ColorSource, width: Math.max(1.1, v.beamM * 0.1), alpha: 0.95 });

    // Deck stripes: a two-decker reads differently from a three-decker.
    for (const line of shape.deckLines) {
      const p0 = line[0];
      if (!p0) continue;
      g.moveTo(p0[0], -p0[1]);
      for (let i = 1; i < line.length; i += 1) {
        const p = line[i] as [number, number];
        g.lineTo(p[0], -p[1]);
      }
    }
    g.stroke({ color: palette.nationDark[v.state.originalNation] as ColorSource, width: 0.8, alpha: 0.7 });

    // Masts still standing.
    for (let i = 0; i < v.standingMasts; i += 1) {
      const at = shape.masts[i];
      if (at === undefined) continue;
      g.circle(0, -at, Math.max(0.9, v.beamM * 0.09));
    }
    if (v.standingMasts > 0) g.fill({ color: palette.ink as ColorSource, alpha: 0.9 });

    // Selection halo.
    if (v.selected) {
      g.circle(0, 0, v.lengthM * 0.85);
      g.stroke({ color: palette.selection as ColorSource, width: Math.max(1.6, v.beamM * 0.16), alpha: 0.95 });
    }
    /*
     * A second, wider ring for the vessel the camera is holding. Following was
     * invisible: with the chart moving under a ship there was no way to tell
     * which one it was moving for.
     */
    if (v.followed) {
      g.circle(0, 0, v.lengthM * 1.25);
      g.stroke({
        color: palette.selection as ColorSource,
        width: Math.max(1.2, v.beamM * 0.1),
        alpha: 0.55,
      });
    }

    // Ensign.
    const e = node.ensign;
    e.clear();
    if (v.state.flagState === 'own-colours' || v.state.flagState === 'captor-colours') {
      const nation = v.state.flagState === 'captor-colours' ? v.state.controlledBy : v.state.originalNation;
      const spec = ensignFor(nation);
      const w = v.lengthM * 0.3;
      const h = w * 0.62;
      const x0 = v.beamM * 0.6;
      const y0 = -v.lengthM * 0.42;
      let offset = 0;
      for (const band of spec.bands) {
        if (band.orientation === 'vertical') {
          e.rect(x0 + offset * w, y0, band.fraction * w, h);
        } else {
          e.rect(x0, y0 + offset * h, w, band.fraction * h);
        }
        e.fill({ color: band.colour as ColorSource, alpha: 0.95 });
        offset += band.fraction;
      }
      if (spec.overlay === 'union-1801') {
        e.moveTo(x0, y0 + h / 2);
        e.lineTo(x0 + w, y0 + h / 2);
        e.moveTo(x0 + w / 2, y0);
        e.lineTo(x0 + w / 2, y0 + h);
        e.stroke({ color: 0xcf142b as ColorSource, width: Math.max(0.6, h * 0.16) });
      }
      if (spec.overlay === 'spanish-arms') {
        e.rect(x0 + w * 0.3, y0 + h * 0.35, w * 0.22, h * 0.3);
        e.fill({ color: 0xc60b1e as ColorSource, alpha: 0.9 });
      }
      // The staff.
      e.moveTo(x0, y0);
      e.lineTo(x0, y0 + h * 1.4);
      e.stroke({ color: palette.ink as ColorSource, width: 0.6, alpha: 0.8 });
    } else if (v.state.flagState === 'struck') {
      // Colours down: a bare staff, deliberately NOT the captor's ensign.
      const x0 = v.beamM * 0.6;
      const y0 = -v.lengthM * 0.42;
      e.moveTo(x0, y0);
      e.lineTo(x0, y0 + v.lengthM * 0.2);
      e.stroke({ color: palette.ink as ColorSource, width: 0.9, alpha: 0.85 });
    }
  }

  /**
   * The swell.
   *
   * Every account of the day mentions two things about the sea: that there was
   * almost no wind, and that a heavy westerly swell was already running — the
   * front of the gale that wrecked most of the prizes in the following week.
   * The chart used to be a flat sheet of colour. These are the crests of that
   * swell, running before it.
   *
   * They are drawn only when the chart is close enough in for them to mean
   * anything; with the whole battle on screen they would be a moiré pattern and
   * nothing else.
   */
  private drawSwell(
    scene: SceneModel,
    camera: CameraState,
    palette: Palette,
    timeMs: number,
    reducedMotion: boolean,
  ): void {
    const g = this.swellGraphics;
    g.clear();
    // Faded with the zoom rather than switched at a level boundary, so the
    // crests arrive gradually instead of appearing between two frames.
    const strength = scene.budget.swell;
    if (strength <= 0) return;

    // The swell at Trafalgar came in from the west, ahead of the gale.
    const fromDeg = 270;
    const dir = (fromDeg * Math.PI) / 180;
    // Unit vector the crests travel along, and the one they lie along.
    const tx = Math.sin(dir + Math.PI);
    const ty = Math.cos(dir + Math.PI);
    const phase = reducedMotion ? 0 : swellPhaseM(timeMs);

    const half = (Math.max(camera.widthPx, camera.heightPx) / camera.scale) * 0.75;
    const cx = camera.centreX;
    const cy = camera.centreY;
    const count = Math.min(90, Math.ceil((half * 2) / SWELL_SPACING_M));
    const start = -Math.floor(count / 2);
    for (let i = 0; i < count; i += 1) {
      const along = (start + i) * SWELL_SPACING_M + phase;
      const ox = cx + tx * along;
      const oy = cy + ty * along;
      // A crest lies across the direction of travel.
      g.moveTo(ox - ty * half, -(oy + tx * half));
      g.lineTo(ox + ty * half, -(oy - tx * half));
    }
    g.stroke({
      color: palette.gridStrong as ColorSource,
      width: Math.max(1.2 / camera.scale, 6),
      alpha: 0.1 * strength,
    });
  }

  /* ---------------- main render ---------------- */

  render(frame: RenderFrame): void {
    if (this.destroyed) return;
    const t0 = performance.now();
    const { camera, options, timeMs } = frame;
    this.labelExclusions = frame.labelExclusions ?? [];
    const palette = options.palette;
    const scene = buildScene(this.dataset, this.proj, frame);
    this.scene = scene;
    this.lastCamera = camera;

    const paletteKey = `${palette.sea}-${palette.nations.British}-${palette.land}`;
    const staticScaleChanged = Math.abs(Math.log(camera.scale / (this.lastScaleForStatic || camera.scale))) > 0.35;
    if (
      this.lastScaleForStatic === 0 ||
      staticScaleChanged ||
      paletteKey !== this.lastPaletteKey ||
      options.showGrid !== this.lastGridVisible
    ) {
      this.drawStaticChart(palette, camera.scale, options.showGrid);
      this.lastScaleForStatic = camera.scale;
      this.lastPaletteKey = paletteKey;
      this.lastGridVisible = options.showGrid;
    }

    // Camera as a single container transform.
    const rot = (camera.rotationDeg * Math.PI) / 180;
    this.root.position.set(camera.widthPx / 2, camera.heightPx / 2);
    this.root.scale.set(camera.scale);
    this.root.rotation = rot;
    this.root.pivot.set(camera.centreX, -camera.centreY);

    // Daylight: a subtle tint across the historical day.
    const hour = new Date(timeMs).getUTCHours() + new Date(timeMs).getUTCMinutes() / 60;
    const light = daylightTint(hour);
    this.app.renderer.background.color = palette.sea;
    this.chartLayer.alpha = 0.55 + 0.45 * light.brightness;

    this.effectGraphics.clear();

    /* tracks */
    const tg = this.trackGraphics;
    tg.clear();
    if (scene.selectedPast.length > 1) {
      const p0 = scene.selectedPast[0] as { x: number; y: number };
      tg.moveTo(p0.x, -p0.y);
      for (const p of scene.selectedPast.slice(1)) tg.lineTo(p.x, -p.y);
      tg.stroke({ color: palette.selection as ColorSource, width: 2.5 / camera.scale, alpha: 0.85 });
    }
    if (scene.selectedFuture.length > 1) {
      const p0 = scene.selectedFuture[0] as { x: number; y: number };
      tg.moveTo(p0.x, -p0.y);
      for (const p of scene.selectedFuture.slice(1)) tg.lineTo(p.x, -p.y);
      tg.stroke({ color: palette.selection as ColorSource, width: 1.6 / camera.scale, alpha: 0.35 });
    }

    /* uncertainty halos */
    const ug = this.uncertaintyGraphics;
    ug.clear();
    ug.visible = options.showUncertainty;
    if (options.showUncertainty) {
      for (const v of scene.vessels) {
        ug.circle(v.x, -v.y, v.uncertaintyRadiusM);
      }
      ug.fill({ color: palette.uncertainty as ColorSource, alpha: 0.045 });
    }

    /* the swell */
    this.drawSwell(scene, camera, palette, timeMs, options.reducedMotion);

    /* vessels */
    const seen = new Set<string>();
    const minPx = 9; // a vessel never shrinks below this on screen
    const windFrom = this.dataset.timeline.battle.wind.directionFromDeg;
    for (const v of scene.vessels) {
      seen.add(v.ship.id);
      const node = this.ensureVesselNode(v);
      const key = this.appearanceKey(v, palette);
      if (key !== node.appearanceKey) {
        this.drawVessel(node, v, palette);
        node.appearanceKey = key;
      }
      // Sixteen buckets of relative wind: a slow turn redraws a few times.
      const bellyBucket = Math.round((((v.headingDeg % 360) + 360) % 360) / 22.5);
      const sailKey = `${bellyBucket}|${Math.round(v.sailSet * 8)}|${v.standingMasts}`;
      if (sailKey !== node.sailKey) {
        this.drawSails(node, v, palette, windFrom);
        node.sailKey = sailKey;
      }

      node.container.visible = true;
      node.container.position.set(v.x, -v.y);
      node.container.rotation = (v.headingDeg * Math.PI) / 180;

      const drawnLengthPx = v.lengthM * camera.scale;
      const boost = drawnLengthPx < minPx ? minPx / Math.max(drawnLengthPx, 0.001) : 1;

      /*
       * Roll, and a hull going down.
       *
       * Seen from above, a ship heeling shows less of her beam, so the roll is
       * a narrowing across the hull rather than anything that moves her off
       * her position — she is where the reconstruction says she is, whatever
       * the sea is doing under her.
       */
      const wreck = v.destroyedAgeMs !== null ? wreckFor(v.destroyedAgeMs) : null;
      const heel = Math.abs(v.roll) * 0.12 + (wreck ? (wreck.listDeg / 90) * 0.7 : 0);
      const settle = wreck ? 0.55 + wreck.afloat * 0.45 : 1;
      node.container.scale.set(boost * (1 - heel) * settle, boost * settle);
      node.container.alpha = wreck ? wreck.alpha : 1;
      node.sails.visible = !wreck;

      // Wake, proportional to speed, with a curl of foam at the bow.
      const wakeLen = Math.min(3, v.speedMs * 2.2) * v.lengthM * 0.6;
      const wg = node.wake;
      wg.clear();
      if (options.showWakes && wakeLen > 2 && !options.reducedMotion && !wreck && scene.budget.wake > 0) {
        wg.moveTo(0, v.lengthM * 0.5);
        wg.lineTo(0, v.lengthM * 0.5 + wakeLen);
        wg.stroke({
          color: palette.smoke as ColorSource,
          width: v.beamM * 0.35,
          alpha: 0.16 * scene.budget.wake,
        });
        // Foam under the bow: these ships were barely making steerage way in
        // the light airs, so it is a suggestion rather than a bow wave.
        const foam = Math.min(1, v.speedMs / 1.6);
        if (foam > 0.05) {
          wg.moveTo(-v.beamM * 0.45, -v.lengthM * 0.34);
          wg.quadraticCurveTo(0, -v.lengthM * 0.58, v.beamM * 0.45, -v.lengthM * 0.34);
          wg.stroke({
            color: palette.splash as ColorSource,
            width: v.beamM * 0.12,
            alpha: 0.28 * foam * scene.budget.wake,
          });
        }
      }
      node.flash.clear();
      node.hits.clear();
    }
    for (const [id, node] of this.vesselNodes) {
      if (!seen.has(id)) node.container.visible = false;
    }

    /* smoke, splashes, flashes */
    let smokeUsed = 0;
    let splashUsed = 0;
    let flashUsed = 0;
    const wind = this.dataset.timeline.battle.wind;
    const density = options.lowPower ? 0.4 : 1;

    if (!options.reducedMotion) {
      for (const { broadside: b, firerSide, targetSide } of scene.gunnery) {
        const firer = scene.vesselById.get(b.shipId);
        if (!firer) continue;
        const puffs = smokeFor(b, timeMs, wind.directionFromDeg, wind.speedKn * 0.514444, density);
        for (const puff of puffs) {
          if (smokeUsed >= Math.min(scene.smokeBudget, this.smokePool.length)) break;
          const s = this.smokePool[smokeUsed] as Sprite;
          smokeUsed += 1;
          s.visible = true;
          s.position.set(firer.x + puff.offsetX, -(firer.y + puff.offsetY));
          const d = puff.radiusM * 2;
          s.width = d;
          s.height = d;
          s.alpha = puff.alpha;
          // A puff still lit by the charge that made it is nearer flame than smoke.
          s.tint = (
            puff.lit > 0.45 ? palette.flash : puff.dark > 0.65 ? palette.smokeDark : palette.smoke
          ) as ColorSource;
        }

        /*
         * The rolling broadside: the ripple of gunport flashes running the
         * length of her deck, drawn in her own frame so it follows her round.
         */
        const firerNode = this.vesselNodes.get(b.shipId);
        if (firerNode) {
          const fg = firerNode.flash;
          const glow = broadsideGlow(b, timeMs);
          if (glow > 0) {
            fg.rect(
              firerSide * firer.beamM * 0.35,
              -firer.lengthM * 0.36,
              firerSide * firer.beamM * 0.3,
              firer.lengthM * 0.72,
            );
            fg.fill({ color: palette.flash as ColorSource, alpha: glow * 0.22 });
          }
          /*
           * The ripple of individual gunports, and how much of it is worth
           * drawing.
           *
           * With the whole battle on screen a gun deck is a few pixels: the
           * ports are computed, hashed and filled to produce a smudge, so the
           * ripple fades out and the wash of light above carries the broadside
           * on its own. Close in the opposite applies — there is room for every
           * port and for the smoke each one makes, which is what a broadside at
           * a cable's distance actually looked like.
           */
          const ports = scene.budget.gunports;
          if (ports > 0) {
            const closeUp = scene.budget.closeQuarters;
            for (const port of gunportFlashesFor(b, timeMs, {
              lengthM: firer.lengthM,
              beamM: firer.beamM,
              decks: firer.decks,
              side: firerSide,
              density: density * (0.35 + ports * 0.65) * (1 + closeUp),
            })) {
              fg.circle(port.offsetX, -port.offsetY, port.radiusM);
              fg.fill({
                color: (port.heat > 0.8 ? palette.flash : palette.fire) as ColorSource,
                alpha: port.alpha * ports,
              });
              /*
               * At close quarters each port throws its own jet of powder smoke,
               * standing out from the ship's side before the wind takes it.
               */
              if (closeUp > 0 && smokeUsed < this.smokePool.length) {
                const sp = this.smokePool[smokeUsed] as Sprite;
                smokeUsed += 1;
                const heading = (firer.headingDeg * Math.PI) / 180;
                const cos = Math.cos(heading);
                const sin = Math.sin(heading);
                const east = port.offsetX * cos + port.offsetY * sin;
                const north = port.offsetY * cos - port.offsetX * sin;
                sp.visible = true;
                sp.position.set(firer.x + east, -(firer.y + north));
                sp.width = port.radiusM * 5;
                sp.height = port.radiusM * 5;
                sp.alpha = port.alpha * 0.4 * closeUp;
                sp.tint = palette.smoke as ColorSource;
              }
            }
          }
        }

        const target = scene.vesselById.get(b.targetId);
        if (target) {
          for (const sp of splashesFor(b, timeMs, density)) {
            if (splashUsed >= this.splashPool.length) break;
            const s = this.splashPool[splashUsed] as Sprite;
            splashUsed += 1;
            s.visible = true;
            s.position.set(target.x + sp.offsetX, -(target.y + sp.offsetY));
            s.width = sp.radiusM * 2;
            s.height = sp.radiusM * 2;
            s.alpha = sp.alpha;
            s.tint = palette.splash as ColorSource;
          }

          /* And what the shot that did not miss did to her side. */
          const targetNode = this.vesselNodes.get(b.targetId);
          // Splinters are the finest detail on the chart — a few metres of
          // flying timber — so they are the first thing to go as the view
          // widens, and the last to be missed.
          if (targetNode && scene.budget.splinters > 0) {
            const hg = targetNode.hits;
            for (const hit of impactsFor(b, timeMs, {
              lengthM: target.lengthM,
              beamM: target.beamM,
              side: targetSide,
              density: density * (0.4 + scene.budget.splinters * 0.6) * (1 + scene.budget.closeQuarters),
            })) {
              for (const sp of hit.splinters) {
                hg.moveTo(hit.offsetX, -hit.offsetY);
                hg.lineTo(hit.offsetX + sp.dx, -(hit.offsetY + sp.dy));
                hg.stroke({
                  color: palette.parchment as ColorSource,
                  width: Math.max(0.2, target.beamM * 0.035),
                  alpha: sp.alpha * scene.budget.splinters,
                });
              }
              hg.circle(hit.offsetX, -hit.offsetY, hit.radiusM);
              hg.fill({
                color: palette.smokeDark as ColorSource,
                alpha: hit.alpha * 0.8 * scene.budget.splinters,
              });
            }
          }
        }
      }
    }

    /*
     * Fires burn on vessels with a documented fire event. The flames come from
     * the shared `fireFor` model, so the Canvas 2D backend shows the same fire.
     */
    for (const v of scene.vessels) {
      if (v.state.status !== 'on-fire') continue;
      const fire = fireFor(v.ship.id, timeMs, {
        lengthM: v.lengthM,
        beamM: v.beamM,
        density,
        windDirFromDeg: wind.directionFromDeg,
        windSpeedMs: wind.speedKn * 0.514444,
        intensity: fireIntensity(v.state, timeMs),
        reducedMotion: options.reducedMotion,
      });
      for (const puff of fire.smoke) {
        if (smokeUsed >= this.smokePool.length) break;
        const s = this.smokePool[smokeUsed] as Sprite;
        smokeUsed += 1;
        s.visible = true;
        s.position.set(v.x + puff.offsetX, -(v.y + puff.offsetY));
        s.width = puff.radiusM * 2;
        s.height = puff.radiusM * 2;
        s.alpha = puff.alpha;
        s.tint = palette.smokeDark as ColorSource;
      }
      // The glow goes down first so the flames sit on top of it.
      if (fire.glow > 0 && flashUsed < this.flashPool.length) {
        const g = this.flashPool[flashUsed] as Sprite;
        flashUsed += 1;
        g.visible = true;
        g.position.set(v.x, -v.y);
        g.width = v.lengthM * 2.1;
        g.height = v.lengthM * 2.1;
        g.alpha = fire.glow * 0.28;
        g.tint = palette.fire as ColorSource;
      }
      // Flame offsets are hull-local, so they turn with her.
      const heading = (v.headingDeg * Math.PI) / 180;
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      for (const flame of fire.flames) {
        if (flashUsed >= this.flashPool.length) break;
        const s = this.flashPool[flashUsed] as Sprite;
        flashUsed += 1;
        s.visible = true;
        const east = flame.offsetX * cos + flame.offsetY * sin;
        const north = flame.offsetY * cos - flame.offsetX * sin;
        s.position.set(v.x + east, -(v.y + north));
        s.width = flame.radiusM * 2;
        s.height = flame.radiusM * 2;
        s.alpha = flame.alpha;
        s.tint = (flame.heat > 0.72 ? palette.flash : palette.fire) as ColorSource;
      }
    }

    /*
     * The magazine, and what was left of her.
     *
     * Only one vessel in this reconstruction is destroyed on the day: the
     * French Achille, whose fire reached her magazine at about half past five.
     * She used to be removed from the chart on the instant. She now blows up
     * and then goes, and the wreck keeps burning while she settles.
     */
    for (const v of scene.vessels) {
      if (v.destroyedAgeMs === null) continue;
      const wreck = wreckFor(v.destroyedAgeMs);
      if (!wreck) continue;

      if (v.destroyedBy === 'explosion') {
        const blast = explosionFor(v.ship.id, v.destroyedAgeMs, {
          lengthM: v.lengthM,
          beamM: v.beamM,
          density,
          windDirFromDeg: wind.directionFromDeg,
          windSpeedMs: wind.speedKn * 0.514444,
          reducedMotion: options.reducedMotion,
        });
        if (blast) {
          for (const puff of blast.smoke) {
            if (smokeUsed >= this.smokePool.length) break;
            const s = this.smokePool[smokeUsed] as Sprite;
            smokeUsed += 1;
            s.visible = true;
            s.position.set(v.x + puff.offsetX, -(v.y + puff.offsetY));
            s.width = puff.radiusM * 2;
            s.height = puff.radiusM * 2;
            s.alpha = puff.alpha;
            s.tint = (puff.lit > 0.5 ? palette.fire : palette.smokeDark) as ColorSource;
          }
          // The shock ring and the white of the magazine itself.
          const eg = this.effectGraphics;
          if (blast.shockAlpha > 0) {
            eg.circle(v.x, -v.y, blast.shockRingM);
            eg.stroke({
              color: palette.splash as ColorSource,
              width: Math.max(2 / camera.scale, v.beamM * 0.4),
              alpha: blast.shockAlpha,
            });
          }
          for (const piece of blast.debris) {
            if (piece.spar) {
              const half = piece.radiusM;
              const cos = Math.cos(piece.angle);
              const sin = Math.sin(piece.angle);
              eg.moveTo(v.x + piece.offsetX - cos * half, -(v.y + piece.offsetY) - sin * half);
              eg.lineTo(v.x + piece.offsetX + cos * half, -(v.y + piece.offsetY) + sin * half);
              eg.stroke({
                color: palette.wreck as ColorSource,
                width: Math.max(0.6, v.beamM * 0.09),
                alpha: piece.alpha,
              });
            } else {
              eg.circle(v.x + piece.offsetX, -(v.y + piece.offsetY), piece.radiusM);
              eg.fill({ color: palette.wreck as ColorSource, alpha: piece.alpha * 0.9 });
            }
          }
          if (blast.flash > 0 && flashUsed < this.flashPool.length) {
            const s = this.flashPool[flashUsed] as Sprite;
            flashUsed += 1;
            s.visible = true;
            s.position.set(v.x, -v.y);
            s.width = v.lengthM * (1.6 + blast.flash * 2.6);
            s.height = s.width;
            s.alpha = Math.min(0.85, blast.flash * 0.85);
            s.tint = palette.flash as ColorSource;
          }
          for (const flame of blast.fireball) {
            if (flashUsed >= this.flashPool.length) break;
            const s = this.flashPool[flashUsed] as Sprite;
            flashUsed += 1;
            s.visible = true;
            s.position.set(v.x + flame.offsetX, -(v.y + flame.offsetY));
            s.width = flame.radiusM * 2;
            s.height = flame.radiusM * 2;
            s.alpha = flame.alpha;
            s.tint = (flame.heat > 0.6 ? palette.flash : palette.fire) as ColorSource;
          }
        }
      }

      // She was still burning as she went.
      if (wreck.burning > 0.02) {
        const embers = fireFor(`${v.ship.id}-wreck`, timeMs, {
          lengthM: v.lengthM,
          beamM: v.beamM,
          density,
          windDirFromDeg: wind.directionFromDeg,
          windSpeedMs: wind.speedKn * 0.514444,
          intensity: wreck.burning,
          reducedMotion: options.reducedMotion,
        });
        for (const flame of embers.flames) {
          if (flashUsed >= this.flashPool.length) break;
          const s = this.flashPool[flashUsed] as Sprite;
          flashUsed += 1;
          s.visible = true;
          s.position.set(v.x + flame.offsetX, -(v.y + flame.offsetY));
          s.width = flame.radiusM * 2;
          s.height = flame.radiusM * 2;
          s.alpha = flame.alpha * wreck.alpha;
          s.tint = (flame.heat > 0.72 ? palette.flash : palette.fire) as ColorSource;
        }
      }
    }

    for (let i = smokeUsed; i < this.smokePool.length; i += 1) (this.smokePool[i] as Sprite).visible = false;
    for (let i = splashUsed; i < this.splashPool.length; i += 1) (this.splashPool[i] as Sprite).visible = false;
    for (let i = flashUsed; i < this.flashPool.length; i += 1) (this.flashPool[i] as Sprite).visible = false;

    /* user position */
    const ug2 = this.userGraphics;
    ug2.clear();
    if (scene.userWorld) {
      if (scene.userAccuracyM && scene.userAccuracyM > 0) {
        ug2.circle(scene.userWorld.x, -scene.userWorld.y, scene.userAccuracyM);
        ug2.fill({ color: palette.userAccuracy as ColorSource, alpha: 0.1 });
        ug2.stroke({ color: palette.userAccuracy as ColorSource, width: 1.5 / camera.scale, alpha: 0.5 });
      }
      if (scene.userTrackWorld.length > 1) {
        const p0 = scene.userTrackWorld[0] as { x: number; y: number };
        ug2.moveTo(p0.x, -p0.y);
        for (const p of scene.userTrackWorld.slice(1)) ug2.lineTo(p.x, -p.y);
        ug2.stroke({ color: palette.user as ColorSource, width: 2 / camera.scale, alpha: 0.6 });
      }
      // A modern chevron: deliberately unlike every historical vessel marker.
      const r = 16 / camera.scale;
      const hdg = ((frame.userHeadingDeg ?? 0) * Math.PI) / 180;
      const pts: [number, number][] = [
        [0, r * 1.4],
        [r * 0.85, -r],
        [0, -r * 0.4],
        [-r * 0.85, -r],
      ];
      const rotated = pts.map(([px, py]) => [
        px * Math.cos(hdg) + py * Math.sin(hdg),
        -(-px * Math.sin(hdg) + py * Math.cos(hdg)),
      ]);
      const q0 = rotated[0] as number[];
      ug2.moveTo(scene.userWorld.x + (q0[0] as number), -scene.userWorld.y + (q0[1] as number));
      for (const q of rotated.slice(1)) {
        ug2.lineTo(scene.userWorld.x + (q[0] as number), -scene.userWorld.y + (q[1] as number));
      }
      ug2.closePath();
      ug2.fill({ color: palette.user as ColorSource, alpha: frame.userFix?.simulated ? 0.6 : 1 });
      ug2.stroke({ color: 0x08202a as ColorSource, width: 2 / camera.scale, alpha: 0.9 });
    }

    /* labels, in screen space so they stay upright */
    this.renderLabels(scene, camera, palette, options.showAllLabels);

    this.app.render();

    const dt = performance.now() - t0;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 60) this.frameTimes.shift();
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.lastStats = {
      fps: avg > 0 ? Math.min(120, Math.round(1000 / Math.max(avg, 1000 / 120))) : 0,
      drawCalls: this.vesselNodes.size + 6,
      particles: smokeUsed + splashUsed + flashUsed,
      visibleVessels: scene.vessels.length,
      backend: 'webgl',
    };
  }

  /**
   * The real width of a label, from Pixi's own text metrics.
   *
   * Placement used a character-count estimate, which is close for this serif
   * and wrong enough on a name like "Nuestra Señora de la Santísima Trinidad"
   * to leave a gap or an overlap. Measuring means creating a `Text`, so the
   * results are cached: there are 73 vessels and two font sizes.
   */
  private measureText(text: string, fontSize: number): number {
    const key = `${fontSize}|${text}`;
    const cached = this.textWidths.get(key);
    if (cached !== undefined) return cached;
    const probe = new Text({
      text,
      style: { fontFamily: 'Georgia, "Times New Roman", serif', fontSize, fill: 0xffffff },
    });
    const width = probe.width;
    probe.destroy();
    this.textWidths.set(key, width);
    return width;
  }

  private renderLabels(scene: SceneModel, camera: CameraState, palette: Palette, showAll: boolean): void {
    const wanted = labelledVessels(scene, camera, showAll);
    const detail = detailLevel(camera);
    const fontSize = detail === 'ship' ? 13 : 11;

    const byId = new Map(wanted.map((v) => [v.ship.id, v]));
    const candidates: LabelCandidate[] = wanted.map((v) => {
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
    });

    const placed = placeLabels(candidates, {
      widthPx: camera.widthPx,
      heightPx: camera.heightPx,
      fontSize,
      exclusions: this.labelExclusions,
      measure: (text, size) => this.measureText(text, size),
    });

    const leaders = this.labelLeaders;
    leaders.clear();
    let used = 0;
    for (const label of placed) {
      let text = this.labelPool[used];
      if (!text) {
        text = new Text({
          text: '',
          style: {
            fontFamily: 'Georgia, "Times New Roman", serif',
            fontSize: 13,
            fill: 0xffffff,
            stroke: { color: 0x07161c, width: 3 },
          },
        });
        text.anchor.set(0.5, 0);
        this.labelLayer.addChild(text);
        this.labelPool.push(text);
      }
      used += 1;
      const v = byId.get(label.id);
      text.text = label.text;
      text.style.fontSize = fontSize;
      text.style.fill = (v?.selected ? palette.selection : palette.ink) as ColorSource;
      text.position.set(label.x, label.y);
      text.rotation = 0; // always upright, whatever the chart rotation
      text.visible = true;
      text.alpha = label.alpha;

      // A name that had to go looking for a place is joined back to her hull,
      // so a reader is never left guessing which ship it belongs to.
      if (label.leader) {
        leaders.moveTo(label.anchorX, label.anchorY);
        leaders.lineTo(label.x, label.y + fontSize * 0.6);
      }
    }
    leaders.stroke({ color: palette.inkFaint as ColorSource, width: 1, alpha: 0.45 });
    for (let i = used; i < this.labelPool.length; i += 1) (this.labelPool[i] as Text).visible = false;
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
    if (this.destroyed) return;
    this.destroyed = true;
    this.app.destroy(false, { children: true });
  }

  /** Exposed for tests. */
  lastCameraState(): CameraState | null {
    return this.lastCamera;
  }
}
