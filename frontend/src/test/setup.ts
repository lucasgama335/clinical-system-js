import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
});

// jsdom não implementa matchMedia; vários hooks de tema dependem dele.
if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: (query: string): MediaQueryList =>
            ({
                matches: false,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            }) as unknown as MediaQueryList,
    });
}

// Polyfills usados por componentes que medem/observam elementos.
class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}

class IntersectionObserverStub {
    readonly root = null;
    readonly rootMargin = '';
    readonly thresholds: readonly number[] = [];
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
        return [];
    }
}

if (!('ResizeObserver' in globalThis)) {
    Object.defineProperty(globalThis, 'ResizeObserver', {
        writable: true,
        value: ResizeObserverStub,
    });
}

if (!('IntersectionObserver' in globalThis)) {
    Object.defineProperty(globalThis, 'IntersectionObserver', {
        writable: true,
        value: IntersectionObserverStub,
    });
}

if (!window.scrollTo) {
    Object.defineProperty(window, 'scrollTo', { writable: true, value: vi.fn() });
}

// O jsdom não implementa medição de Range, usada pelo ProseMirror/Tiptap ao rolar até a seleção.
if (typeof Range !== 'undefined') {
    if (typeof Range.prototype.getClientRects !== 'function') {
        Object.defineProperty(Range.prototype, 'getClientRects', {
            configurable: true,
            value: () => ([] as unknown as DOMRectList),
        });
    }
    if (typeof Range.prototype.getBoundingClientRect !== 'function') {
        Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
            configurable: true,
            value: () =>
                ({
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    width: 0,
                    height: 0,
                    x: 0,
                    y: 0,
                    toJSON: () => ({}),
                }) as DOMRect,
        });
    }
}
