import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import type { Projection } from '@/geo/projection';
import { assetUrl, type Dataset } from '@/data/load';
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
import { statusLabel } from '@/render/palette';
import type { ChartRenderer, RenderOptions, RendererStats } from '@/render/types';
import type { FleetState, ShipRuntimeState } from '@/sim/state';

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
  /** A deliberate move of the chart: it stops following whatever it followed. */
  onUserPan: () => void;
  /** A zoom: the automatic camera stands off, but a followed ship is kept. */
  onUserZoom: () => void;
  onInteraction: () => void;
  paused: boolean;
}

const DOUBLE_TAP_MS = 300;
const HOVER_DELAY_MS = 250;
const HOVER_CARD_WIDTH = 248;
const HOVER_CARD_HEIGHT = 220;
const HOVER_CARD_GAP = 14;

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
  const { dataset, projection, options, onSelectShip, onUserPan, onUserZoom, onInteraction, paused } = props;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ChartRenderer | null>(null);
  /** Set by the boot effect: swap a failed WebGL renderer for the Canvas 2D one. */
  const demoteRef = useRef<(() => boolean) | null>(null);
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
  const gesture = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startDist: number;
    startScale: number;
    moved: number;
    /**
     * Has more than one finger been down at any point in this touch sequence?
     *
     * `mode` alone cannot answer that. When the first of two fingers lifts, the
     * one still down goes back to panning — which is right, the chart should
     * keep following it — but that overwrites the pinch and zeroes the distance
     * travelled. The second finger lifting then looked exactly like a fresh tap
     * on open water and selected whatever hull happened to be under it, so
     * every pinch ended in a phantom tap. This stays true until the last finger
     * is up, and taps are only recognised when it is false.
     */
    multi: boolean;
  }>({
    mode: 'none',
    startDist: 0,
    startScale: 1,
    moved: 0,
    multi: false,
  });
  const lastTap = useRef(0);
  const lastPick = useRef<{ x: number; y: number; at: number; index: number; candidates: string[] } | null>(null);
  const hoverTimer = useRef<number | null>(null);
  const hoverCandidate = useRef<string | null>(null);
  const hoverPosition = useRef({ x: 0, y: 0 });
  const [hoverCard, setHoverCard] = useState<{
    shipId: string;
    x: number;
    y: number;
    state: ShipRuntimeState | null;
  } | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const propsRef = useRef(props);
  propsRef.current = props;

  const hoverCardPosition = useCallback((position: { x: number; y: number }): { x: number; y: number } => {
    const camera = cameraRef.current;
    const maxX = Math.max(8, camera.widthPx - HOVER_CARD_WIDTH - 8);
    const maxY = Math.max(8, camera.heightPx - HOVER_CARD_HEIGHT - 8);
    const preferredY =
      position.y + HOVER_CARD_HEIGHT + HOVER_CARD_GAP <= camera.heightPx
        ? position.y + HOVER_CARD_GAP
        : position.y - HOVER_CARD_HEIGHT - HOVER_CARD_GAP;
    return {
      x: Math.min(maxX, Math.max(8, position.x + HOVER_CARD_GAP)),
      y: Math.min(maxY, Math.max(8, preferredY)),
    };
  }, []);

  const clearHover = useCallback((): void => {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    hoverCandidate.current = null;
    wrapRef.current?.removeAttribute('data-ship-hover');
    setHoverCard(null);
  }, []);

  useEffect(() => clearHover, [clearHover]);

  /* ---------- renderer lifecycle ---------- */
  useEffect(() => {
    let cancelled = false;
    const wrap = wrapRef.current;
    const surface = surfaceRef.current;
    if (!wrap || !surface) return undefined;

    const width = wrap.clientWidth || 800;
    const height = wrap.clientHeight || 600;
    cameraRef.current = { ...cameraRef.current, widthPx: width, heightPx: height };

    /*
     * Every renderer instance gets a brand-new canvas element.
     *
     * Pixi's `destroy()` deliberately loses the WebGL context of the canvas it
     * was handed, and a lost context can never be re-acquired on the same
     * element. Sharing one canvas across renderer instances therefore left the
     * *second* renderer holding a dead context — which does not fail at
     * creation but much later, inside the render loop, as a shader-compile
     * error. React StrictMode's development double-mount hit this on every
     * page load, and so would any change of dataset or projection.
     */
    const attachCanvas = (): HTMLCanvasElement => {
      canvasRef.current?.remove();
      const canvas = document.createElement('canvas');
      canvas.className = 'mapview__canvas';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute(
        'aria-label',
        'Animated chart of the Battle of Trafalgar. Ship information is also available as text in the Ship tab of the Battle Dispatches panel.',
      );
      surface.replaceChildren(canvas);
      canvasRef.current = canvas;
      return canvas;
    };

    const startCanvas2d = (): ChartRenderer | null => {
      try {
        const fallback = new CanvasChartRenderer(attachCanvas(), dataset, projection);
        fallback.resize(cameraRef.current.widthPx, cameraRef.current.heightPx);
        return fallback;
      } catch (err) {
        recordError(err, 'Canvas 2D renderer');
        return null;
      }
    };

    /*
     * A renderer that throws mid-frame is not the end of the chart: the WebGL
     * backend is discarded and the Canvas 2D one takes over on a fresh canvas.
     * Only when that also fails does the chart give up, and then it says why.
     */
    demoteRef.current = (): boolean => {
      if (cancelled) return false;
      const failed = rendererRef.current;
      rendererRef.current = null;
      demoteRef.current = null; // one demotion only; 2D has no lower rung
      try {
        failed?.destroy();
      } catch (err) {
        logWarn('The failed renderer could not be shut down cleanly', String(err));
      }
      const fallback = startCanvas2d();
      if (!fallback) return false;
      rendererRef.current = fallback;
      logWarn('The WebGL chart failed while drawing; switched to the Canvas 2D renderer');
      return true;
    };

    const discard = (renderer: ChartRenderer | null, canvas: HTMLCanvasElement | null): void => {
      renderer?.destroy();
      canvas?.remove();
      if (canvasRef.current === canvas) canvasRef.current = null;
    };

    const boot = async (): Promise<void> => {
      let renderer: ChartRenderer | null = null;
      let own: HTMLCanvasElement | null = null;
      try {
        const { PixiChartRenderer } = await import('@/render/pixiRenderer');
        // A cancelled boot must not touch the canvas a later mount now owns.
        if (cancelled) return;
        own = attachCanvas();
        renderer = await PixiChartRenderer.create(own, dataset, projection, width, height);
      } catch (err) {
        logWarn('WebGL renderer unavailable; falling back to Canvas 2D', String(err));
        discard(null, own);
        own = null;
        if (cancelled) return;
        renderer = startCanvas2d();
        own = canvasRef.current;
        if (!renderer) {
          if (!cancelled) {
            setFatal(
              'This browser can provide neither WebGL nor a 2D canvas, so the chart cannot be drawn. The dispatch feed, ship records and help screens still work.',
            );
          }
          return;
        }
      }
      if (cancelled) {
        discard(renderer, own);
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
      demoteRef.current = null;
      rendererRef.current?.destroy();
      rendererRef.current = null;
      canvasRef.current?.remove();
      canvasRef.current = null;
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

    /*
     * Where the interface furniture is, so ship names can be kept out from
     * under it. Measured from the DOM — the bar, the heads-up display and the
     * panel handle move with orientation, safe-area insets and whether the
     * controls are showing — but only a few times a second, because reading
     * layout on every frame is the one thing guaranteed to cost more than it
     * saves.
     */
    let exclusions: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const measureFurniture = (): void => {
      const canvas = surfaceRef.current?.querySelector('canvas');
      if (!canvas) return;
      const base = canvas.getBoundingClientRect();
      exclusions = [...document.querySelectorAll('[data-chart-overlay]')].flatMap((el) => {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return [];
        return [{ x0: r.left - base.left, y0: r.top - base.top, x1: r.right - base.left, y1: r.bottom - base.top }];
      });
    };
    measureFurniture();
    const furnitureTimer = setInterval(measureFurniture, 400);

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
          labelExclusions: exclusions,
          userFix: p.userFix,
          userTrack: p.userTrack,
          userHeadingDeg: p.userHeadingDeg,
        });
      } catch (err) {
        recordError(err, 'chart render');
        // Try the simpler backend before giving up; the loop keeps running.
        if (demoteRef.current?.()) return;
        setFatal(
          `The chart renderer stopped with an error and could not be restarted. Everything else in the app still works. The Diagnostics screen, in Settings, has the details — ${
            err instanceof Error ? `${err.name}: ${err.message}` : String(err)
          }`,
        );
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(furnitureTimer);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [ready]);

  /* ---------- gestures ---------- */

  /*
   * Finger bookkeeping has to survive a touch that never reports its release.
   *
   * A touch that ends outside the chart — over the control bar, over the panel —
   * or one cut short by a system gesture, a swipe from the Home indicator, or
   * the app being backgrounded, may deliver no `pointerup` to this element at
   * all. Such a finger used to stay in the book for ever, and the next single
   * finger was then counted as the *second* one: a one-finger drag that zoomed.
   * It took a few sessions to accumulate, which is exactly how it was reported.
   *
   * These listeners are on the window, so a release anywhere clears the finger,
   * and the whole book is emptied whenever the page is hidden or loses focus —
   * after which no finger that was down can still be down.
   */
  useEffect(() => {
    const release = (e: PointerEvent): void => {
      pointers.current.delete(e.pointerId);
      // Once the last finger is gone the sequence is over, multi-touch included:
      // an interrupted pinch must not go on suppressing taps for ever.
      if (pointers.current.size === 0) {
        gesture.current.mode = 'none';
        gesture.current.multi = false;
      }
    };
    const forget = (): void => {
      pointers.current.clear();
      gesture.current.mode = 'none';
      gesture.current.multi = false;
    };
    const onVisibility = (): void => {
      if (document.visibilityState !== 'visible') forget();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', forget);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', forget);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const pointerPos = useCallback((e: React.PointerEvent): { x: number; y: number } => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const inspectHover = useCallback(
    (e: React.PointerEvent): void => {
      if (e.pointerType !== 'mouse' || pointers.current.size > 0) {
        clearHover();
        return;
      }
      const position = pointerPos(e);
      hoverPosition.current = position;
      const shipId = rendererRef.current?.pickAll(cameraRef.current, position.x, position.y)[0] ?? null;
      if (!shipId) {
        clearHover();
        return;
      }
      wrapRef.current?.setAttribute('data-ship-hover', 'true');
      if (shipId === hoverCandidate.current) {
        setHoverCard((current) =>
          current?.shipId === shipId ? { ...current, ...hoverCardPosition(position) } : current,
        );
        return;
      }

      if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
      hoverCandidate.current = shipId;
      setHoverCard(null);
      hoverTimer.current = window.setTimeout(() => {
        hoverTimer.current = null;
        if (hoverCandidate.current !== shipId) return;
        const currentProps = propsRef.current;
        const state = currentProps.getFleet(currentProps.getTimeMs()).get(shipId) ?? null;
        setHoverCard({ shipId, ...hoverCardPosition(hoverPosition.current), state });
      }, HOVER_DELAY_MS);
    },
    [clearHover, hoverCardPosition, pointerPos],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      clearHover();
      onInteraction();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointers (tests, some assistive tools) cannot be captured;
        // the gesture still works without capture.
      }
      // A repeat of an id we already hold can only mean the last one was never
      // released, so the stale entry goes rather than being counted twice.
      pointers.current.delete(e.pointerId);
      // Two fingers are all this chart understands. A third is ignored rather
      // than being left in the book to be miscounted later.
      if (pointers.current.size >= 2) return;
      pointers.current.set(e.pointerId, pointerPos(e));
      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        if (a && b) {
          gesture.current = {
            mode: 'pinch',
            startDist: Math.hypot(a.x - b.x, a.y - b.y),
            startScale: cameraRef.current.scale,
            moved: 0,
            multi: true,
          };
        }
      } else if (pointers.current.size === 1) {
        // The book was empty, so this is the start of a new sequence.
        gesture.current = { mode: 'pan', startDist: 0, startScale: cameraRef.current.scale, moved: 0, multi: false };
      }
    },
    [clearHover, onInteraction, pointerPos],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!pointers.current.has(e.pointerId)) {
        inspectHover(e);
        return;
      }
      clearHover();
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
          /*
           * Zooming in on the ship you are following is the most natural thing
           * to do, and it used to throw the follow away. A pinch changes the
           * scale and nothing else; only dragging the chart says "look
           * somewhere else".
           */
          onUserZoom();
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
    [clearHover, inspectHover, onInteraction, onUserPan, onUserZoom, pointerPos],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      const pos = pointerPos(e);
      const wasPinch = gesture.current.mode === 'pinch';
      const wasMulti = gesture.current.multi;
      const moved = gesture.current.moved;
      pointers.current.delete(e.pointerId);
      if (pointers.current.size === 0) {
        gesture.current.mode = 'none';
        gesture.current.multi = false;
      }
      // One finger left over from a pinch goes back to panning from where it is,
      // carrying the multi-touch flag with it so the last lift is not a tap.
      else if (pointers.current.size === 1 && wasPinch) {
        gesture.current = { mode: 'pan', startDist: 0, startScale: cameraRef.current.scale, moved: 0, multi: true };
      }

      // A tap only counts when one finger barely moved and nothing else was down.
      if (!wasMulti && moved < 8 && pointers.current.size === 0) {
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
          onUserZoom();
          return;
        }
        lastTap.current = now;
        /*
         * Tapping the same place again works down through whatever is stacked
         * there. In the melee a hulk often lies under her captor, and picking
         * only the nearest hull left the one underneath unselectable.
         */
        const candidates = rendererRef.current?.pickAll(cameraRef.current, pos.x, pos.y) ?? [];
        const previous = lastPick.current;
        const sameSpot =
          previous &&
          now - previous.at < 2500 &&
          Math.hypot(pos.x - previous.x, pos.y - previous.y) < 30 &&
          previous.candidates.join() === candidates.join();
        const index = sameSpot ? (previous.index + 1) % Math.max(1, candidates.length) : 0;
        lastPick.current = candidates.length > 0 ? { x: pos.x, y: pos.y, at: now, index, candidates } : null;
        onSelectShip(candidates[index] ?? null);
      }
    },
    [onSelectShip, onUserZoom, pointerPos],
  );

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      clearHover();
      onInteraction();
      const cam = cameraRef.current;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      /*
       * A trackpad pinch arrives as a wheel event with ctrlKey set and a much
       * smaller delta than a scroll, so it needs its own gain to feel like the
       * two-finger pinch it is. Touch pinches go through the pointer handlers
       * above; this is the desktop equivalent of the same gesture.
       */
      const gain = e.ctrlKey ? 0.012 : 0.0015;
      const factor = Math.exp(-e.deltaY * gain);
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
      onUserZoom();
    },
    [clearHover, onInteraction, onUserZoom],
  );

  const hoveredShip = hoverCard ? dataset.shipsById.get(hoverCard.shipId) ?? null : null;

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
    /*
     * The gestures live on the wrapper, not on the canvas: the canvas element
     * is created and replaced by the renderer lifecycle above, and handlers
     * bound to a canvas that gets swapped would go with it. The wrapper covers
     * exactly the same rectangle, so the pointer maths is unchanged.
     */
    <div
      className="mapview"
      ref={wrapRef}
      data-paused={paused ? 'true' : 'false'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={clearHover}
      onWheel={onWheel}
    >
      {/* The renderer's canvas is appended here; React owns nothing inside. */}
      <div className="mapview__surface" ref={surfaceRef} />
      {hoverCard && hoveredShip ? (
        <div
          className={`ship-hover${hoveredShip.depiction ? '' : ' ship-hover--text-only'}`}
          style={{ left: hoverCard.x, top: hoverCard.y }}
          role="tooltip"
          data-ship-id={hoveredShip.id}
        >
          {hoveredShip.depiction ? (
            <img src={assetUrl(hoveredShip.depiction.thumbnailPath)} alt="" decoding="async" />
          ) : null}
          <div className="ship-hover__body">
            <strong>{hoveredShip.displayName}</strong>
            <span>
              {hoveredShip.nationAtBattle} · {hoveredShip.vesselTypeLabel}
            </span>
            <span>
              {hoveredShip.guns ?? 'Unestablished'} guns ·{' '}
              {hoverCard.state ? statusLabel(hoverCard.state.status) : 'Status unavailable'}
            </span>
            <small>Click for the full ship record</small>
          </div>
        </div>
      ) : null}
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
