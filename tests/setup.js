import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
afterEach(() => {
    cleanup();
    localStorage.clear();
});
// jsdom does not implement these; the components feature-detect them, but the
// tests need deterministic answers rather than exceptions.
if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: (query) => ({
            matches: false,
            media: query,
            onchange: null,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }),
    });
}
if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
        observe() { }
        unobserve() { }
        disconnect() { }
    };
}
if (!globalThis.requestAnimationFrame) {
    globalThis.requestAnimationFrame = ((cb) => setTimeout(() => cb(performance.now()), 16));
    globalThis.cancelAnimationFrame = ((id) => clearTimeout(id));
}
// Pointer capture is not implemented in jsdom.
if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = function setPointerCapture() { };
    Element.prototype.releasePointerCapture = function releasePointerCapture() { };
    Element.prototype.hasPointerCapture = function hasPointerCapture() {
        return false;
    };
}
