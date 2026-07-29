import { describe, expect, it, beforeEach } from 'vitest';

/**
 * The document does not scroll, and any offset a reload restores is cleared.
 *
 * Reported twice. The first fix locked `html` and called `window.scrollTo(0, 0)`,
 * and the failure persisted: the retained offset can sit on `document.body`
 * rather than on the element the window API addresses, so the chart came up
 * about 160 px above the viewport with a blank strip beneath it. `overflow:
 * hidden` does not reset an offset that is already there.
 */

/** The wind-back `src/main.tsx` performs, isolated so it can be exercised. */
function unscroll(): void {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.documentElement.scrollLeft = 0;
  document.body.scrollTop = 0;
  document.body.scrollLeft = 0;
}

beforeEach(() => {
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
});

describe('entering the chart with a restored scroll position', () => {
  it('clears an offset the browser put on the body', () => {
    document.body.scrollTop = 159.8;
    expect(document.body.scrollTop).toBeGreaterThan(0);
    unscroll();
    expect(document.body.scrollTop).toBe(0);
  });

  it('clears an offset on the root element too', () => {
    document.documentElement.scrollTop = 160;
    unscroll();
    expect(document.documentElement.scrollTop).toBe(0);
  });

  it('clears a horizontal offset as well', () => {
    document.body.scrollLeft = 40;
    document.documentElement.scrollLeft = 40;
    unscroll();
    expect(document.body.scrollLeft).toBe(0);
    expect(document.documentElement.scrollLeft).toBe(0);
  });

  it('turns scroll restoration off, so there is nothing to restore next time', async () => {
    /*
     * jsdom does not implement `scrollRestoration`, and the entry guards on
     * its presence, so it is defined here to stand in for the browsers that do.
     */
    Object.defineProperty(history, 'scrollRestoration', { value: 'auto', writable: true, configurable: true });
    document.body.innerHTML = '<div id="root"></div>';
    document.body.scrollTop = 120;
    await import('@/main');
    expect(history.scrollRestoration).toBe('manual');
    expect(document.body.scrollTop).toBe(0);
  });
});
