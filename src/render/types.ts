import type { CameraState } from './camera';
import type { Palette } from './palette';
import type { FleetState } from '@/sim/state';
import type { Dataset } from '@/data/load';
import type { Fix } from '@/gps/useGeolocation';

export interface RenderOptions {
  palette: Palette;
  showGrid: boolean;
  showUncertainty: boolean;
  showAllLabels: boolean;
  showProjectedTrack: boolean;
  showUserTrack: boolean;
  effectsDensity: 'low' | 'medium' | 'high';
  lowPower: boolean;
  reducedMotion: boolean;
  selectedShipId: string | null;
  /** The vessel the camera is holding, drawn with a follow ring. */
  followedShipId: string | null;
  diagnostics: boolean;
}

/** A screen region a ship's name may not be placed under. */
export interface ScreenRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface RenderFrame {
  timeMs: number;
  camera: CameraState;
  /**
   * Where the interface furniture is, in canvas pixels.
   *
   * Label placement avoided other labels and nothing else, so a name could be
   * drawn neatly under the control bar or the heads-up display and counted as
   * successfully placed. Measured from the DOM rather than hard-coded, because
   * the furniture moves with orientation, safe-area insets and whether the bar
   * is showing.
   */
  labelExclusions?: readonly ScreenRect[];
  fleet: FleetState;
  options: RenderOptions;
  userFix: Fix | null;
  userTrack: { lat: number; lon: number }[];
  userHeadingDeg: number | null;
}

export interface RendererStats {
  fps: number;
  drawCalls: number;
  particles: number;
  visibleVessels: number;
  backend: 'webgl' | 'canvas';
}

export interface ChartRenderer {
  readonly backend: 'webgl' | 'canvas';
  resize(widthPx: number, heightPx: number): void;
  render(frame: RenderFrame): void;
  /** Ship id at a screen point, using an enlarged hit area. */
  pick(camera: CameraState, sx: number, sy: number): string | null;
  /** Every vessel under the point, nearest first, so overlaps can be cycled. */
  pickAll(camera: CameraState, sx: number, sy: number): string[];
  stats(): RendererStats;
  destroy(): void;
}

export interface RendererContext {
  dataset: Dataset;
  canvas: HTMLCanvasElement;
}
