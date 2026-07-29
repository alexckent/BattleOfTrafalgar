import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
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
/** What the renderer reports under a tap, for the selection-cycling test. */
let stackedUnderTap: string[] = [];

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
  pickAll(): string[] {
    return stackedUnderTap;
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
  detailPreference: 'standard',
  diagnostics: false,
  selectedShipId: null,
  followedShipId: null,
};

function renderMap(strict: boolean, onSelectShip: (id: string | null) => void = vi.fn()) {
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
      onSelectShip={onSelectShip}
      onUserPan={vi.fn()}
      onUserZoom={vi.fn()}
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

/**
 * Wait until the churn is over, not merely until it has begun.
 *
 * StrictMode mounts, unmounts and remounts, and the renderer's boot is
 * asynchronous, so "the first renderer exists" is not the same as "the
 * lifecycle has finished" — and asserting the second while only the first is
 * true is a test that passes or fails on how busy the machine is. This waits
 * for the renderer count, the teardown count and the number of canvases in the
 * document to hold steady across several polls before anything is asserted.
 *
 * The budget is deliberately well under Vitest's default five-second timeout.
 * At 5 000 ms it *equalled* it, so on a loaded machine a run that needed the
 * whole window timed out the test before it could assert anything — and the
 * failure then cascaded through the rest of the file. The tests that use it
 * also declare their own longer timeout, so the wait can never be the thing
 * that expires.
 */
async function settleQuiet(timeoutMs = 2500): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let signature = '';
  let stable = 0;
  while (Date.now() < deadline && stable < 5) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });
    const next = `${created.length}|${destroyed.length}|${document.querySelectorAll('canvas').length}`;
    if (next === signature) stable += 1;
    else {
      signature = next;
      stable = 0;
    }
  }
}

beforeEach(() => {
  created.length = 0;
  destroyed.length = 0;
  pixiRenderThrows = false;
  stackedUnderTap = [];
  clearDiagnostics();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('chart renderer lifecycle', () => {
  it(
    'gives every renderer instance its own canvas element',
    async () => {
      renderMap(true);
      await settle(() => created.length > 0);
      await settleQuiet();

      /*
       * StrictMode mounts, unmounts and remounts. However many renderers that
       * produces, no two may share a canvas, and the canvas left in the
       * document must belong to a renderer that was never destroyed — the old
       * code failed exactly here, leaving the live renderer holding a context
       * another instance's teardown had already lost.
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
    },
    20_000,
  );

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


describe('selecting a vessel in a crowded melee', () => {
  /*
   * A captured ship lies with her captor alongside, and a dismasted hulk drifts
   * under the guns of the ship that dismasted her. Picking only the nearest
   * hull left the one underneath unselectable however carefully it was tapped;
   * tapping the same place again now works down through the stack.
   */
  const tap = async (at: { x: number; y: number }): Promise<void> => {
    const surface = document.querySelector('.mapview') as HTMLElement;
    const event = (type: string): PointerEvent =>
      new PointerEvent(type, { pointerId: 1, clientX: at.x, clientY: at.y, bubbles: true, isPrimary: true });
    await act(async () => {
      surface.dispatchEvent(event('pointerdown'));
      surface.dispatchEvent(event('pointerup'));
      await Promise.resolve();
    });
  };

  it('cycles through the ships stacked under a repeated tap', async () => {
    const onSelectShip = vi.fn();
    stackedUnderTap = ['gb-victory', 'fr-redoutable', 'gb-temeraire'];
    renderMap(false, onSelectShip);
    await settle(() => created.length > 0);

    // Three taps in the same place walk down the stack, then wrap round.
    for (let i = 0; i < 4; i += 1) {
      await tap({ x: 200, y: 150 });
      // Clear of the double-tap window, which means "zoom", not "next ship".
      await act(async () => {
        await new Promise((r) => setTimeout(r, 340));
      });
    }
    expect(onSelectShip.mock.calls.map((c) => c[0])).toEqual([
      'gb-victory',
      'fr-redoutable',
      'gb-temeraire',
      'gb-victory',
    ]);
  });

  it('starts again from the top when the tap moves elsewhere', async () => {
    const onSelectShip = vi.fn();
    stackedUnderTap = ['gb-victory', 'fr-redoutable'];
    renderMap(false, onSelectShip);
    await settle(() => created.length > 0);

    await tap({ x: 200, y: 150 });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 340));
    });
    await tap({ x: 500, y: 300 });
    expect(onSelectShip.mock.calls.map((c) => c[0])).toEqual(['gb-victory', 'gb-victory']);
  });
});

describe('mouse ship previews', () => {
  const move = async (pointerType: string, x = 200, y = 150): Promise<void> => {
    const surface = document.querySelector('.mapview') as HTMLElement;
    await act(async () => {
      surface.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 9,
          clientX: x,
          clientY: y,
          bubbles: true,
          isPrimary: true,
          pointerType,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
  };

  it('uses the topmost picked ship after the hover delay', async () => {
    stackedUnderTap = ['gb-victory', 'fr-redoutable'];
    renderMap(false);
    await settle(() => created.length > 0);

    await move('mouse');
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveAttribute('data-ship-id', 'gb-victory');
    expect(tooltip).toHaveTextContent('Victory');
    expect(tooltip.querySelector('img')).toHaveAttribute('src', '/ship-images/gb-victory-thumb.jpg');
  });

  it('does not show a hover card for a touch pointer', async () => {
    stackedUnderTap = ['gb-victory'];
    renderMap(false);
    await settle(() => created.length > 0);

    await move('touch');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('clamps the preview inside the map and dismisses it on pointer leave', async () => {
    stackedUnderTap = ['gb-victory'];
    renderMap(false);
    await settle(() => created.length > 0);

    await move('mouse', 790, 590);
    const tooltip = screen.getByRole('tooltip');
    expect(Number.parseFloat(tooltip.style.left)).toBeLessThanOrEqual(544);
    expect(Number.parseFloat(tooltip.style.top)).toBeLessThanOrEqual(372);

    await act(async () => {
      fireEvent.pointerLeave(document.querySelector('.mapview') as HTMLElement, { pointerType: 'mouse' });
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('a pinch is not a tap', () => {
  /*
   * Lifting the second finger of a pinch used to select a ship.
   *
   * `mode` was the only record of what the gesture had been, and when the first
   * finger came up the one still down was put back to panning — correctly, so
   * the chart keeps following it — which overwrote the pinch and zeroed the
   * distance travelled. The final release then satisfied every condition for a
   * tap: no pinch in progress, nothing moved, no fingers left. So each pinch
   * ended by selecting whatever hull lay under the last finger.
   *
   * It surfaced as an intermittent end-to-end failure rather than an obvious
   * one, because the phantom tap only selected when a ship happened to be under
   * that finger once the pinch had moved the camera. These tests use a stubbed
   * renderer that always reports a ship there, which makes it deterministic.
   */
  const pinch = async (opts: { spread: number; end: number } = { spread: 60, end: 140 }): Promise<void> => {
    const surface = document.querySelector('.mapview') as HTMLElement;
    const centre = { x: 300, y: 200 };
    const send = (type: string, id: number, x: number): void => {
      surface.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          clientX: x,
          clientY: centre.y,
          bubbles: true,
          isPrimary: id === 1,
          pointerType: 'touch',
        }),
      );
    };
    await act(async () => {
      send('pointerdown', 1, centre.x - opts.spread);
      send('pointerdown', 2, centre.x + opts.spread);
      for (let i = 1; i <= 6; i += 1) {
        const d = opts.spread + ((opts.end - opts.spread) * i) / 6;
        send('pointermove', 1, centre.x - d);
        send('pointermove', 2, centre.x + d);
      }
      send('pointerup', 1, centre.x - opts.end);
      send('pointerup', 2, centre.x + opts.end);
      await Promise.resolve();
    });
  };

  it('selects nothing when a two-finger pinch ends over a ship', async () => {
    const onSelectShip = vi.fn();
    stackedUnderTap = ['gb-victory'];
    renderMap(false, onSelectShip);
    await settle(() => created.length > 0);

    await pinch();
    expect(onSelectShip).not.toHaveBeenCalled();
  });

  it('still takes an ordinary tap straight after a pinch', async () => {
    const onSelectShip = vi.fn();
    stackedUnderTap = ['gb-victory'];
    renderMap(false, onSelectShip);
    await settle(() => created.length > 0);

    await pinch();
    // The suppression must last exactly as long as the fingers do: a deliberate
    // tap a moment later is a selection, not more of the pinch.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 340));
    });
    const surface = document.querySelector('.mapview') as HTMLElement;
    const event = (type: string): PointerEvent =>
      new PointerEvent(type, { pointerId: 7, clientX: 200, clientY: 150, bubbles: true, isPrimary: true });
    await act(async () => {
      surface.dispatchEvent(event('pointerdown'));
      surface.dispatchEvent(event('pointerup'));
      await Promise.resolve();
    });
    expect(onSelectShip.mock.calls.map((c) => c[0])).toEqual(['gb-victory']);
  });
});
