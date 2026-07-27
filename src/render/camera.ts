import type { Projection } from '@/geo/projection';

/**
 * Chart camera.
 *
 * World coordinates are metres east/north in the local projection. Screen
 * coordinates are CSS pixels with the origin at the top-left of the canvas.
 * Rotation turns the chart about the view centre; north is therefore at screen
 * angle `-rotationDeg`, which is what the compass rose and the label
 * counter-rotation both use.
 */
export interface CameraState {
  /** View centre in world metres. */
  centreX: number;
  centreY: number;
  /** Screen pixels per world metre. */
  scale: number;
  /** Chart rotation in degrees clockwise; 0 = north up. */
  rotationDeg: number;
  widthPx: number;
  heightPx: number;
}

/** Zoom limits, expressed as metres visible across the shorter screen axis. */
export const MIN_VISIBLE_M = 400; // fully zoomed in: individual vessels
export const MAX_VISIBLE_M = 90_000; // fully zoomed out: the whole coast, battle still legible

export function clampScale(scale: number, widthPx: number, heightPx: number): number {
  const shorter = Math.max(1, Math.min(widthPx, heightPx));
  const maxScale = shorter / MIN_VISIBLE_M;
  const minScale = shorter / MAX_VISIBLE_M;
  return Math.max(minScale, Math.min(maxScale, scale));
}

export function worldToScreen(cam: CameraState, x: number, y: number): { x: number; y: number } {
  const dx = (x - cam.centreX) * cam.scale;
  // Screen y grows downwards, world y grows northwards.
  const dy = -(y - cam.centreY) * cam.scale;
  const r = (cam.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return {
    x: cam.widthPx / 2 + dx * cos - dy * sin,
    y: cam.heightPx / 2 + dx * sin + dy * cos,
  };
}

export function screenToWorld(cam: CameraState, sx: number, sy: number): { x: number; y: number } {
  const px = sx - cam.widthPx / 2;
  const py = sy - cam.heightPx / 2;
  const r = (-cam.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const dx = px * cos - py * sin;
  const dy = px * sin + py * cos;
  return { x: cam.centreX + dx / cam.scale, y: cam.centreY - dy / cam.scale };
}

export function screenToLonLat(cam: CameraState, proj: Projection, sx: number, sy: number): { lon: number; lat: number } {
  const w = screenToWorld(cam, sx, sy);
  return proj.inverse(w.x, w.y);
}

/** Metres currently visible across the shorter screen axis. */
export function visibleMetres(cam: CameraState): number {
  return Math.max(1, Math.min(cam.widthPx, cam.heightPx)) / cam.scale;
}

/** Level of detail derived from zoom, used to thin labels and effects. */
export type DetailLevel = 'overview' | 'fleet' | 'squadron' | 'ship';

export function detailLevel(cam: CameraState): DetailLevel {
  const m = visibleMetres(cam);
  if (m > 30_000) return 'overview';
  if (m > 12_000) return 'fleet';
  if (m > 3_500) return 'squadron';
  return 'ship';
}

/** Fit a set of world points into the view with padding. */
export function fitToPoints(
  points: readonly { x: number; y: number }[],
  widthPx: number,
  heightPx: number,
  paddingPx = 60,
): { centreX: number; centreY: number; scale: number } | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const scale = Math.min(
    (widthPx - paddingPx * 2) / w,
    (heightPx - paddingPx * 2) / h,
  );
  return {
    centreX: (minX + maxX) / 2,
    centreY: (minY + maxY) / 2,
    scale: clampScale(scale, widthPx, heightPx),
  };
}

/** Smooth camera easing so recentring glides rather than snapping. */
export function easeCamera(current: CameraState, target: Partial<CameraState>, factor: number): CameraState {
  const f = Math.max(0, Math.min(1, factor));
  const next = { ...current };
  if (target.centreX !== undefined) next.centreX += (target.centreX - current.centreX) * f;
  if (target.centreY !== undefined) next.centreY += (target.centreY - current.centreY) * f;
  if (target.scale !== undefined) next.scale *= Math.pow(target.scale / current.scale, f);
  if (target.rotationDeg !== undefined) {
    let d = (target.rotationDeg - current.rotationDeg) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    next.rotationDeg = current.rotationDeg + d * f;
  }
  return next;
}
