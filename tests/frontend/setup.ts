import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Polyfill requestAnimationFrame for jsdom (needed by FeedbackPanel AnimatedScore)
if (typeof globalThis.requestAnimationFrame === 'undefined') {
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
    return setTimeout(() => cb(performance.now()), 16) as unknown as number;
  };
}

if (typeof globalThis.cancelAnimationFrame === 'undefined') {
  globalThis.cancelAnimationFrame = (id: number) => {
    clearTimeout(id);
  };
}

// Polyfill ResizeObserver for jsdom (needed by recharts ResponsiveContainer)
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

// Note: recharts is mocked in test files that use it (ResultPage test).
// Setup-level mock may not work reliably with vi.mock hoisting.
