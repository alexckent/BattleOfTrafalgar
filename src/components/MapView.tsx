import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import type { Projection } from '@/geo/projection';
import type { Dataset } from '@/data/load';
import type { Fix } from '@/gps/useGeolocation';
import { recordError, logWarn } from '@/app/diagnostics';
import {
  clampScale,
  easeCamera,
  fitToPoints,
  screenToWorld,
  type CameraState,
} from '@/render/camera';
import { CanvasChartRenderer } from '@/render/canvasRenderer';
import type { ChartRenderer, RenderOptions, RendererStats } from '@/render/types';
import type { FleetState } from '@/sim/state';

export interface MapViewHandle {
  fitTo(points: { x: number; y: number }[]): void;
  centreOn(x: number, y: number, options?: { animate?: boolean; scale?: number }): void;
  zoomBy(factor: number): void;
  camera(): CameraState;
  stats(): RendererStats | null;
  backend(): 'webgl' | 'canvas' | null;
}

interface Props {
  dataset: Dataset;
  projection: Projection;
  getTimeMs: () => number;
  getFleet: (timeMs: number) => FleetState;
  options: RenderOptions;
  userFix: Fix | null;
  userTrack: { lat: number; lon: number }[];
  userHeadingDeg: number | null;
  /** Chart rotation in degrees; the map turns so this heading points up. */
  rotationDeg: number;
  followTarget: { x: number; y: number } | null;
  onSelectShip: (id: string | null) => void;
  onUserPan: () => void;
  onInteraction: () => void;
  paused: boolean;
}

const DOUBLE_TAP_MS = 300;

/**
 * The chart canvas.
 *
 * Owns the renderer, the camera and all pointer gestures. Touch handling is
 * written directly against Pointer Events so that a pinch never registers as a
 * ship selection and a drag never registers as a tap.
 */
export const MapView = forwardRef<MapViewHandle, Props>(function MapView(props, ref) {
  // Only the values used directly by React are destructured; the render loop
  // reads the live props through `propsRef` so it never closes over stale ones.
  const { dataset, projection, options, onSelectShip, onUserPan, onInteraction, paused } = props;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ChartRenderer | null>(null);
  const cameraRef = useRef<CameraState>({
    centreX: 0,
    centreY: 0,
    scale: 0.02,
    rotationDeg: 0,
    widthPx: 800,
    heightPx: 600,
  });
  const targetRef = useRef<Partial<CameraState>>({});
  const rafRef = useRef<number | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ mode: 'none' | 'pan' | 'pinch'; startDist: number; startScale: number; moved: number }>({
    mode: 'none',
    startDist: 0,
    startScale: 1,
    moved: 0,
  });
  const lastTap = useRef(0);
  const [fatal, setFatal] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const propsRef = useRef(props);
  propsRef.current = props;

  /* ---------- renderer lifecycle ---------- */
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return undefined;

    const width = wrap.clientWidth || 800;
    const height = wrap.clientHeight || 600;
    cameraRef.current = { ...cameraRef.current, widthPx: width, heightPx: height };

    const boot = async (): Promise<void> => {
      let renderer: ChartRenderer | null = null;
      try {
        const { PixiChartRenderer } = await import('@/render/pixiRenderer');
        renderer = await PixiChartRenderer.create(canvas, dataset, projection, width, height);
      } catch (err) {
        logWarn('WebGL renderer unavailable; falling back to Canvas 2D', String(err));
        try {
          const fallback = new CanvasChartRenderer(canvas, dataset, projection);
          fallback.resize(width, height);
          renderer = fallback;
        } catch (err2) {
          recordError(err2);
          if (!cancelled) {
            setFatal(
              'This browser can provide neither WebGL nor a 2D canvas, so the chart cannot be drawn. The dispatch feed, ship records and help screens still work.',
            );
          }
          return;
        }
      }
      if (cancelled) {
        renderer?.destroy();
        return;
      }
      rendererRef.current = renderer;

      // Start fitted to the full extent of the reconstructed action, so the
      // whole battle is on screen from the first frame to the last and the
      // fleets never drift out of view during unattended playback.
      const points = dataset.tracks.flatMap((t) => t.keyframes.map((k) => projection.forward(k.lon, k.lat)));
      const fit = fitToPoints(points, width, height, 30);
      if (fit) cameraRef.current = { ...cameraRef.current, ...fit };
      setReady(true);
    };

    void boot();
    return () => {
      cancelled = true;
      rendererRef.current?.destroy();
      rendererRef.current = null;
    };
  }, [dataset, projection]);

  /* ---------- resize ---------- */
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const observer = new ResizeObserver(() => {
      const w = wrap.clientWidth || 1;
      const h = wrap.clientHeight || 1;
      cameraRef.current = {
        ...cameraRef.current,
        widthPx: w,
        heightPx: h,
        scale: clampScale(cameraRef.current.scale, w, h),
      };
      rendererRef.current?.resize(w, h);
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  /* ---------- render loop ---------- */
  useEffect(() => {
    if (!ready) return undefined;
    let visible = true;
    const onVisibility = (): void => {
      visible = document.visibilityState === 'visible';
    };
    document.addEventListener('visibilitychange', onVisibility);

    const loop = (): void => {
      rafRef.current = requestAnimationFrame(loop);
      // Rendering is suspended entirely when the app is not visible.
      if (!visible) return;
      const renderer = rendererRef.current;
      if (!renderer) return;
      const p = propsRef.current;

      // Ease the camera towards its target so recentring glides.
      const target = { ...targetRef.current, rotationDeg: -p.rotationDeg };
      if (p.followTarget) {
        target.centreX = p.followTarget.x;
        target.centreY = p.followTarget.y;
      }
      cameraRef.current = easeCamera(cameraRef.current, target, p.options.reducedMotion ? 1 : 0.18);
      cameraRef.current.scale = clampScale(
        cameraRef.current.scale,
        cameraRef.current.widthPx,
        cameraRef.current.heightPx,
      );

      const timeMs = p.getTimeMs();
      try {
        renderer.render({
          timeMs,
          camera: cameraRef.current,
          fleet: p.getFleet(timeMs),
          options: p.options,
          userFix: p.userFix,
          userTrack: p.userTrack,
          userHeadingDeg: p.userHeadingDeg,
        });
      } catch (err) {
        recordError(err, 'chart render');
        setFatal('The chart renderer stopped with an error. Everything else in the app still works.');
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [ready]);

  /* ---------- gestures ---------- */

  const pointerPos = useCallback((e: React.PointerEvent): { x: number; y: number } => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      onInteraction();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointers (tests, some assistive tools) cannot be captured;
        // the gesture still works without capture.
      }
      pointers.current.set(e.pointerId, pointerPos(e));
      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        if (a && b) {
          gesture.current = {
            mode: 'pinch',
            startDist: Math.hypot(a.x - b.x, a.y - b.y),
            startScale: cameraRef.current.scale,
            moved: 0,
          };
        }
      } else if (pointers.current.size === 1) {
        gesture.current = { mode: 'pan', startDist: 0, startScale: cameraRef.current.scale, moved: 0 };
      }
    },
    [onInteraction, pointerPos],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!pointers.current.has(e.pointerId)) return;
      const prev = pointers.current.get(e.pointerId);
      const now = pointerPos(e);
      pointers.current.set(e.pointerId, now);
      if (!prev) return;
      onInteraction();

      const cam = cameraRef.current;
      if (gesture.current.mode === 'pinch' && pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        if (!a || !b) return;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (gesture.current.startDist > 0) {
          const factor = dist / gesture.current.startDist;
          const nextScale = clampScale(gesture.current.startScale * factor, cam.widthPx, cam.heightPx);
          // Keep the midpoint of the two fingers anchored while zooming.
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const before = screenToWorld(cam, mid.x, mid.y);
          cameraRef.current = { ...cam, scale: nextScale };
          const after = screenToWorld(cameraRef.current, mid.x, mid.y);
          cameraRef.current = {
            ...cameraRef.current,
            centreX: cameraRef.current.centreX + (before.x - after.x),
            centreY: cameraRef.current.centreY + (before.y - after.y),
          };
          targetRef.current = {};
          gesture.current.moved += Math.abs(dist - gesture.current.startDist);
          onUserPan();
        }
        return;
      }

      if (gesture.current.mode === 'pan' && pointers.current.size === 1) {
        const dx = now.x - prev.x;
        const dy = now.y - prev.y;
        gesture.current.moved += Math.hypot(dx, dy);
        const before = screenToWorld(cam, prev.x, prev.y);
        const after = screenToWorld(cam, now.x, now.y);
        cameraRef.current = {
          ...cam,
          centreX: cam.centreX - (after.x - before.x),
          centreY: cam.centreY - (after.y - before.y),
        };
        targetRef.current = {};
        if (gesture.current.moved > 8) onUserPan();
      }
    },
    [onInteraction, onUserPan, pointerPos],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      const pos = pointerPos(e);
      const wasPinch = gesture.current.mode === 'pinch';
      const moved = gesture.current.moved;
      pointers.current.delete(e.pointerId);
      if (pointers.current.size === 0) gesture.current.mode = 'none';

      // A tap only counts when the pointer barely moved and no pinch occurred.
      if (!wasPinch && moved < 8 && pointers.current.size === 0) {
        const now = performance.now();
        if (now - lastTap.current < DOUBLE_TAP_MS) {
          lastTap.current = 0;
          const cam = cameraRef.current;
          const before = screenToWorld(cam, pos.x, pos.y);
          const nextScale = clampScale(cam.scale * 2, cam.widthPx, cam.heightPx);
          const nextCam = { ...cam, scale: nextScale };
          const after = screenToWorld(nextCam, pos.x, pos.y);
          targetRef.current = {
            centreX: cam.centreX + (before.x - after.x),
            centreY: cam.centreY + (before.y - after.y),
            scale: nextScale,
          };
          onUserPan();
          return;
        }
        lastTap.current = now;
        const hit = rendererRef.current?.pick(cameraRef.current, pos.x, pos.y) ?? null;
        onSelectShip(hit);
      }
    },
    [onSelectShip, onUserPan, pointerPos],
  );

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      onInteraction();
      const cam = cameraRef.current;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const factor = Math.exp(-e.deltaY * 0.0015);
      const nextScale = clampScale(cam.scale * factor, cam.widthPx, cam.heightPx);
      const before = screenToWorld(cam, px, py);
      const nextCam = { ...cam, scale: nextScale };
      const after = screenToWorld(nextCam, px, py);
      cameraRef.current = {
        ...nextCam,
        centreX: cam.centreX + (before.x - after.x),
        centreY: cam.centreY + (before.y - after.y),
      };
      targetRef.current = {};
      onUserPan();
    },
    [onInteraction, onUserPan],
  );

  useImperativeHandle(
    ref,
    (): MapViewHandle => ({
      fitTo(points) {
        const cam = cameraRef.current;
        const fit = fitToPoints(points, cam.widthPx, cam.heightPx, 70);
        if (fit) targetRef.current = fit;
      },
      centreOn(x, y, opts) {
        targetRef.current = { centreX: x, centreY: y, ...(opts?.scale ? { scale: opts.scale } : {}) };
      },
      zoomBy(factor) {
        const cam = cameraRef.current;
        targetRef.current = {
          ...targetRef.current,
          scale: clampScale(cam.scale * factor, cam.widthPx, cam.heightPx),
        };
      },
      camera: () => cameraRef.current,
      stats: () => rendererRef.current?.stats() ?? null,
      backend: () => rendererRef.current?.backend ?? null,
    }),
    [],
  );

  return (
    <div className="mapview" ref={wrapRef} data-paused={paused ? 'true' : 'false'}>
      <canvas
        ref={canvasRef}
        className="mapview__canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        aria-label="Animated chart of the Battle of Trafalgar. Ship information is also available as text in the Ship tab of the Battle Dispatches panel."
        role="img"
      />
      {fatal ? (
        <div className="mapview__fatal" role="alert">
          <p>{fatal}</p>
        </div>
      ) : null}
      {options.showUncertainty ? (
        <p className="mapview__uncertainty-note" aria-live="polite">
          Uncertainty halos shown: each shaded circle is the reconstruction's positional uncertainty, not a measured
          position.
        </p>
      ) : null}
    </div>
  );
});
