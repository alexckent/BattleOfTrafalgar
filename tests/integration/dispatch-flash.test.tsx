import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DispatchFlash } from '@/components/PanelSection';

/**
 * The line over the chart when the panel is shut.
 *
 * Two faults, both of which only show at speed. The removal timer was armed by
 * the effect that watched the incoming text and cancelled by that effect's
 * cleanup, so when the backing dispatch aged out — under a second of real time
 * at 300× — the timer was cancelled and the re-run returned early without
 * clearing what was displayed. The flash then sat on the chart indefinitely.
 * And tapping it asked the caller to act on whatever it currently thought was
 * newest, which by then could be a different dispatch or none at all, in which
 * case the tap did nothing whatever and said nothing about it.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const flash = (id: string, text = `${id} text`) => ({ id, text, ship: null });

describe('the dispatch flash', () => {
  it('shows the dispatch it is given', () => {
    render(<DispatchFlash flash={flash('d1')} onOpen={vi.fn()} />);
    expect(screen.getByRole('button')).toHaveTextContent('d1 text');
  });

  it('goes away on its own after a few seconds', () => {
    render(<DispatchFlash flash={flash('d1')} onOpen={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(7100);
    });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('still goes away when its backing dispatch vanishes first', () => {
    /*
     * The regression. At 300× the four-minute window the caller uses expires in
     * well under a second of real time, so `flash` goes null almost at once —
     * and the flash used to stay on the chart for ever.
     */
    const { rerender } = render(<DispatchFlash flash={flash('d1')} onOpen={vi.fn()} />);
    rerender(<DispatchFlash flash={null} onOpen={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(7100);
    });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('acts on the dispatch being shown, not on whatever is newest now', () => {
    const onOpen = vi.fn();
    const { rerender } = render(<DispatchFlash flash={flash('d1')} onOpen={onOpen} />);
    // The caller has moved on and has nothing current, as it does at speed.
    rerender(<DispatchFlash flash={null} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledWith('d1');
  });

  it('replaces one dispatch with the next, and restarts its life', () => {
    const { rerender } = render(<DispatchFlash flash={flash('d1')} onOpen={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    rerender(<DispatchFlash flash={flash('d2')} onOpen={vi.fn()} />);
    expect(screen.getByRole('button')).toHaveTextContent('d2 text');
    // The second one gets its own seven seconds, not the rest of the first's.
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.queryByRole('button')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(3500);
    });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('does not restart its life when the same dispatch is reported again', () => {
    const { rerender } = render(<DispatchFlash flash={flash('d1')} onOpen={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    // The caller recomputes on every coarse clock tick and hands back the same
    // dispatch; that must not keep the line up indefinitely.
    rerender(<DispatchFlash flash={flash('d1')} onOpen={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(3500);
    });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows nothing at all when there is nothing to show', () => {
    render(<DispatchFlash flash={null} onOpen={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
