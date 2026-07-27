import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MapView } from '@/components/MapView';
import { clearDiagnostics, diagnosticEntries } from '@/app/diagnostics';
import type { Dataset } from '@/data/load';
import type { RenderOptions } from '@/render/types';
import { dataset as fixtureDataset } from '../fixtures';
import { createProjection } from '@/geo/projection';
import { getPalette } from '@/render/palette';

/**
 * Renderer lifecycle.
 *
 * A WebGL context cannot be re-acquired on a canvas whose context has been
 * lost, and Pixi loses the context of the canvas it was given when it is
 * destroyed. Reusing one canvas across renderer instances therefore produced a
 * renderer that constructed successfully and then failed later, inside the
 * render loop, with a shader-compile error — which is exactly what React
 * StrictMode's double mount caused on every development page load. These tests
 * pin the two guarantees that prevent it: a fresh canvas per renderer, and a
 * mid-frame failure that demotes to Canvas 2D instead of killing the chart.
 */

/* Both backends are stubbed: jsdom provides neither WebGL nor a 2D context. */
const created: { kind: string; canvas: HTMLCanvasElement }[] = [];
const destroyed: HTMLCanvasElement[] = [];
let pixiRenderThrows = false;

class StubRenderer {
  constructor(
    readonly backend: 'webgl' | 'canvas',
    readonly canvas: HTMLCanvasElement,
  ) {
    created.push({ kind: backend, canvas });
  }
  render(): void {
    if (this.backend === 'webgl' && pixiRenderThrows) {
      throw new TypeError("Failed to execute 'shaderSource': parameter 1 is not of type 'WebGLShader'.");
    }
  }
  resize(): void {}
  pick(): string | null {
    return null;
  }
  stats(): null {
    return null;
  }
  destroy(): void {
    destroyed.push(this.canvas);
  }
}

vi.mock('@/render/pixiRenderer', () => ({
  PixiChartRenderer: {
    create: async (canvas: HTMLCanvasElement) => new StubRenderer('webgl', canvas),
  },
}));

vi.mock('@/render/canvasRenderer', () => ({
  CanvasChartRenderer: function CanvasChartRenderer(canvas: HTMLCanvasElement) {
    return new StubRenderer('canvas', canvas);
  } as unknown as new (canvas: HTMLCanvasElement) => StubRenderer,
}));

const projection = createProjection(36.285, -6.305);

const options: RenderOptions = {
  palette: getPalette({ colourBlind: false, highContrast: false }),
  showGrid: false,
  showUncertainty: false,
  showAllLabels: false,
  showProjectedTrack: false,
  showUserTrack: false,
  reducedMotion: true,
  lowPower: true,
  effectsDensity: 'low',
  diagnostics: false,
  selectedShipId: null,
};

function renderMap(strict: boolean) {
  const view = (
    <MapView
      dataset={fixtureDataset as unknown as Dataset}
      projection={projection}
      getTimeMs={() => 0}
      getFleet={() => new Map() as never}
      options={options}
      userFix={null}
      userTrack={[]}
      userHeadingDeg={null}
      rotationDeg={0}
      followTarget={null}
      onSelectShip={vi.fn()}
      onUserPan={vi.fn()}
      onInteraction={vi.fn()}
      paused={false}
    />
  );
  return render(strict ? <StrictMode>{view}</StrictMode> : view);
}

/** Let the async boot and the animation frames run until `until` holds. */
async function settle(until: () => boolean = () => true, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  do {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });
  } while (!until() && Date.now() < deadline);
}

beforeEach(() => {
  created.length = 0;
  destroyed.length = 0;
  pixiRenderThrows = false;
  clearDiagnostics();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('chart renderer lifecycle', () => {
  it('gives every renderer instance its own canvas element', async () => {
    renderMap(true);
    await settle(() => created.length > 0);

    /*
     * StrictMode mounts, unmounts and remounts. However many renderers that
     * produces, no two may share a canvas, and the canvas left in the document
     * must belong to a renderer that was never destroyed — the old code failed
     * exactly here, leaving the live renderer holding a context another
     * instance's teardown had already lost.
     */
    expect(created.length).toBeGreaterThanOrEqual(1);
    const canvases = new Set(created.map((c) => c.canvas));
    expect(canvases.size).toBe(created.length);
    for (const canvas of destroyed) {
      expect(canvas.isConnected).toBe(false);
    }
    const live = document.querySelectorAll('canvas');
    expect(live).toHaveLength(1);
    expect(destroyed).not.toContain(live[0]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('removes the canvas when the chart unmounts', async () => {
    const { unmount } = renderMap(false);
    await settle(() => created.length > 0);
    expect(document.querySelectorAll('canvas')).toHaveLength(1);
    unmount();
    expect(document.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('falls back to Canvas 2D when the WebGL renderer throws mid-frame', async () => {
    pixiRenderThrows = true;
    renderMap(false);
    await settle(() => created.length > 1);

    expect(created.map((c) => c.kind)).toContain('canvas');
    // The failed backend is torn down and its canvas taken out of the document.
    expect(destroyed.length).toBeGreaterThan(0);
    expect(document.querySelectorAll('canvas')).toHaveLength(1);
    // The chart carries on: no fatal banner.
    expect(screen.queryByRole('alert')).toBeNull();
    // And the failure is in the local log, where the Diagnostics screen shows it.
    const log = diagnosticEntries();
    expect(log.some((e) => e.level === 'error' && e.message.includes('shaderSource'))).toBe(true);
    expect(log.some((e) => e.message.includes('switched to the Canvas 2D renderer'))).toBe(true);
  });

  it('records a stack trace with each error so the log can be acted on', async () => {
    pixiRenderThrows = true;
    renderMap(false);
    await settle(() => diagnosticEntries().some((e) => e.level === 'error'));
    const error = diagnosticEntries().find((e) => e.level === 'error');
    expect(error?.detail).toContain('chart render');
    expect(error?.detail).toMatch(/at /);
  });
});
