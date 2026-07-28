import { describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSwipeToDismiss, SWIPE_DISMISS_PX } from '@/app/hooks';
import { CLIMAX_LEAD_MS, CLIMAX_TAIL_MS, DYNAMIC_SPEEDS, dynamicSpeedAt } from '@/sim/timeline';
import { t } from '../fixtures';

/**
 * Getting out of the panel.
 *
 * At full height in portrait the panel covers the screen, and its handle was
 * being placed under the phone's status bar — so the only way out was to turn
 * the phone to landscape, where the handle moves to the side. The handle is
 * fixed in the stylesheet; this covers the gesture that now works as well as
 * it, and the one thing that gesture must not do, which is fight the list.
 */

/** A real element inside a panel, so the hook can walk the actual DOM. */
function makeTarget(scroll: { scrollHeight?: number; clientHeight?: number; scrollTop?: number } = {}): {
  target: HTMLElement;
  panel: HTMLElement;
} {
  const panel = document.createElement('aside');
  const target = document.createElement('div');
  panel.appendChild(target);
  Object.defineProperty(target, 'scrollHeight', { value: scroll.scrollHeight ?? 100 });
  Object.defineProperty(target, 'clientHeight', { value: scroll.clientHeight ?? 100 });
  Object.defineProperty(target, 'scrollTop', { value: scroll.scrollTop ?? 0 });
  return { target, panel };
}

/** A pointer event with just the fields the hook reads. */
function pointer(
  x: number,
  y: number,
  nodes: { target: HTMLElement; panel: HTMLElement },
  pointerType = 'touch',
): React.PointerEvent {
  return {
    pointerId: 1,
    pointerType,
    clientX: x,
    clientY: y,
    target: nodes.target,
    currentTarget: nodes.panel,
  } as unknown as React.PointerEvent;
}

function swipe(
  handlers: ReturnType<typeof useSwipeToDismiss>,
  from: [number, number],
  to: [number, number],
  scroll?: { scrollHeight?: number; clientHeight?: number; scrollTop?: number },
  pointerType?: string,
): void {
  const nodes = makeTarget(scroll);
  act(() => {
    handlers.onPointerDown(pointer(from[0], from[1], nodes, pointerType));
    // A couple of moves, as a finger produces.
    handlers.onPointerMove(pointer((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, nodes, pointerType));
    handlers.onPointerMove(pointer(to[0], to[1], nodes, pointerType));
    handlers.onPointerUp(pointer(to[0], to[1], nodes, pointerType));
  });
}

describe('swiping the panel away', () => {
  it('takes a downward swipe in portrait', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('down', onDismiss, true));
    swipe(result.current, [200, 300], [206, 300 + SWIPE_DISMISS_PX + 20]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('takes a rightward swipe in landscape, where the panel is docked right', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('right', onDismiss, true));
    swipe(result.current, [900, 300], [900 + SWIPE_DISMISS_PX + 20, 306]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('ignores a swipe the wrong way', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('down', onDismiss, true));
    swipe(result.current, [200, 400], [200, 400 - SWIPE_DISMISS_PX - 20]);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('ignores a tap, and anything short of the threshold', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('down', onDismiss, true));
    swipe(result.current, [200, 300], [200, 302]);
    swipe(result.current, [200, 300], [200, 300 + SWIPE_DISMISS_PX - 10]);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('leaves a scroll alone: a list part-way down is being scrolled, not dismissed', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('down', onDismiss, true));
    swipe(result.current, [200, 300], [200, 300 + SWIPE_DISMISS_PX + 40], {
      scrollHeight: 900,
      clientHeight: 300,
      scrollTop: 120,
    });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('takes the swipe once that same list is back at its top', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('down', onDismiss, true));
    swipe(result.current, [200, 300], [200, 300 + SWIPE_DISMISS_PX + 40], {
      scrollHeight: 900,
      clientHeight: 300,
      scrollTop: 0,
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('is not a mouse gesture: dragging across a panel is a selection', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('down', onDismiss, true));
    swipe(result.current, [200, 300], [200, 300 + SWIPE_DISMISS_PX + 40], undefined, 'mouse');
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('does nothing at all when the panel is already shut', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('down', onDismiss, false));
    swipe(result.current, [200, 300], [200, 300 + SWIPE_DISMISS_PX + 40]);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('drops the gesture when the pointer is cancelled', () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useSwipeToDismiss('down', onDismiss, true));
    const nodes = makeTarget();
    act(() => {
      result.current.onPointerDown(pointer(200, 300, nodes));
      result.current.onPointerMove(pointer(200, 300 + SWIPE_DISMISS_PX + 40, nodes));
      result.current.onPointerCancel(pointer(200, 300 + SWIPE_DISMISS_PX + 40, nodes));
    });
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe('dynamic playback slowing for the magazine', () => {
  const firstFire = t('11:50');
  const explosion = t('17:30');

  it('runs the approach fast and the action slower', () => {
    expect(dynamicSpeedAt(t('08:00'), firstFire, [explosion])).toBe(DYNAMIC_SPEEDS.beforeFirstFire);
    expect(dynamicSpeedAt(t('13:00'), firstFire, [explosion])).toBe(DYNAMIC_SPEEDS.afterFirstFire);
  });

  it('drops right down around the one ship destroyed on the day', () => {
    expect(dynamicSpeedAt(explosion, firstFire, [explosion])).toBe(DYNAMIC_SPEEDS.atClimax);
    expect(dynamicSpeedAt(explosion - CLIMAX_LEAD_MS + 1, firstFire, [explosion])).toBe(
      DYNAMIC_SPEEDS.atClimax,
    );
    expect(dynamicSpeedAt(explosion + CLIMAX_TAIL_MS - 1, firstFire, [explosion])).toBe(
      DYNAMIC_SPEEDS.atClimax,
    );
  });

  it('comes back up once the wreck has gone', () => {
    expect(dynamicSpeedAt(explosion + CLIMAX_TAIL_MS + 1, firstFire, [explosion])).toBe(
      DYNAMIC_SPEEDS.afterFirstFire,
    );
    expect(dynamicSpeedAt(explosion - CLIMAX_LEAD_MS - 1, firstFire, [explosion])).toBe(
      DYNAMIC_SPEEDS.afterFirstFire,
    );
  });

  it('behaves exactly as before when nothing is marked', () => {
    expect(dynamicSpeedAt(explosion, firstFire)).toBe(DYNAMIC_SPEEDS.afterFirstFire);
  });
});
