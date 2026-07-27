import { worldToScreen } from './camera';
import { controlColour, hex, statusSymbol } from './palette';
import { buildScene, labelledVessels } from './sceneModel';
import { hullShape } from './shipArt';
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
export class CanvasChartRenderer {
    canvas;
    dataset;
    proj;
    backend = 'canvas';
    ctx;
    dpr = 1;
    scene = null;
    frameTimes = [];
    lastStats = { fps: 0, drawCalls: 0, particles: 0, visibleVessels: 0, backend: 'canvas' };
    constructor(canvas, dataset, proj) {
        this.canvas = canvas;
        this.dataset = dataset;
        this.proj = proj;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            throw new Error('This browser provides neither WebGL nor a 2D canvas context.');
        this.ctx = ctx;
    }
    resize(widthPx, heightPx) {
        this.dpr = Math.min(2, window.devicePixelRatio || 1);
        this.canvas.width = Math.round(widthPx * this.dpr);
        this.canvas.height = Math.round(heightPx * this.dpr);
        this.canvas.style.width = `${widthPx}px`;
        this.canvas.style.height = `${heightPx}px`;
    }
    applyCamera(cam) {
        const ctx = this.ctx;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.translate(cam.widthPx / 2, cam.heightPx / 2);
        ctx.rotate((cam.rotationDeg * Math.PI) / 180);
        ctx.scale(cam.scale, cam.scale);
        ctx.translate(-cam.centreX, cam.centreY);
    }
    render(frame) {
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
                if (!ring)
                    continue;
                ctx.beginPath();
                ring.forEach((pt, i) => {
                    const p = this.proj.forward(pt[0], pt[1]);
                    if (i === 0)
                        ctx.moveTo(p.x, -p.y);
                    else
                        ctx.lineTo(p.x, -p.y);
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
                const p = this.proj.forward(pt[0], pt[1]);
                if (i === 0)
                    ctx.moveTo(p.x, -p.y);
                else
                    ctx.lineTo(p.x, -p.y);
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
            if (drawnPx < 9)
                ctx.scale(9 / drawnPx, 9 / drawnPx);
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
            ctx.restore();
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
            if (s.x < 0 || s.y < 0 || s.x > camera.widthPx || s.y > camera.heightPx)
                continue;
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
        if (this.frameTimes.length > 60)
            this.frameTimes.shift();
        const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
        this.lastStats = {
            fps: Math.min(120, Math.round(1000 / Math.max(avg, 1000 / 120))),
            drawCalls: scene.vessels.length,
            particles: 0,
            visibleVessels: scene.vessels.length,
            backend: 'canvas',
        };
    }
    pick(camera, sx, sy) {
        const scene = this.scene;
        if (!scene)
            return null;
        let best = null;
        for (const v of scene.vessels) {
            const s = worldToScreen(camera, v.x, v.y);
            const d = Math.hypot(s.x - sx, s.y - sy);
            const radius = Math.max(22, (v.lengthM * camera.scale) / 2);
            if (d <= radius && (!best || d < best.d))
                best = { id: v.ship.id, d };
        }
        return best?.id ?? null;
    }
    stats() {
        return this.lastStats;
    }
    destroy() {
        /* nothing to release: the canvas is owned by React */
    }
}
