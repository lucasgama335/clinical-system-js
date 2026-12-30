import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFullscreen } from '../useFullscreen';

describe('[UNIT TEST]: useFullscreen', () => {
    const originalFullscreenElement = Object.getOwnPropertyDescriptor(
        document,
        'fullscreenElement',
    );
    const originalFullscreenEnabled = Object.getOwnPropertyDescriptor(
        document,
        'fullscreenEnabled',
    );
    const originalRequestFullscreen = document.documentElement.requestFullscreen;
    const originalExitFullscreen = document.exitFullscreen;

    let currentFullscreenElement: Element | null = null;
    let requestFullscreenMock = vi.fn<() => Promise<void>>();
    let exitFullscreenMock = vi.fn<() => Promise<void>>();

    beforeEach(() => {
        currentFullscreenElement = null;
        requestFullscreenMock = vi.fn<() => Promise<void>>(async () => {
            currentFullscreenElement = document.documentElement;
            document.dispatchEvent(new Event('fullscreenchange'));
        });
        exitFullscreenMock = vi.fn<() => Promise<void>>(async () => {
            currentFullscreenElement = null;
            document.dispatchEvent(new Event('fullscreenchange'));
        });

        Object.defineProperty(document, 'fullscreenElement', {
            configurable: true,
            get: () => currentFullscreenElement,
        });
        Object.defineProperty(document, 'fullscreenEnabled', {
            configurable: true,
            get: () => true,
        });
        Object.defineProperty(document.documentElement, 'requestFullscreen', {
            configurable: true,
            writable: true,
            value: requestFullscreenMock,
        });
        Object.defineProperty(document, 'exitFullscreen', {
            configurable: true,
            writable: true,
            value: exitFullscreenMock,
        });
    });

    afterEach(() => {
        if (originalFullscreenElement) {
            Object.defineProperty(document, 'fullscreenElement', originalFullscreenElement);
        } else {
            Reflect.deleteProperty(document, 'fullscreenElement');
        }
        if (originalFullscreenEnabled) {
            Object.defineProperty(document, 'fullscreenEnabled', originalFullscreenEnabled);
        } else {
            Reflect.deleteProperty(document, 'fullscreenEnabled');
        }
        Object.defineProperty(document.documentElement, 'requestFullscreen', {
            configurable: true,
            writable: true,
            value: originalRequestFullscreen,
        });
        Object.defineProperty(document, 'exitFullscreen', {
            configurable: true,
            writable: true,
            value: originalExitFullscreen,
        });
    });

    it('detecta suporte à Fullscreen API', () => {
        const { result } = renderHook(() => useFullscreen());
        expect(result.current.isSupported).toBe(true);
        expect(result.current.isFullscreen).toBe(false);

        Object.defineProperty(document, 'fullscreenEnabled', {
            configurable: true,
            get: () => false,
        });
        const unsupported = renderHook(() => useFullscreen());
        expect(unsupported.result.current.isSupported).toBe(false);
    });

    it('entra e sai de tela cheia sincronizando com o evento fullscreenchange', async () => {
        const { result } = renderHook(() => useFullscreen());

        await act(async () => {
            await result.current.toggleFullscreen();
        });
        expect(requestFullscreenMock).toHaveBeenCalledTimes(1);
        expect(result.current.isFullscreen).toBe(true);

        await act(async () => {
            await result.current.toggleFullscreen();
        });
        expect(exitFullscreenMock).toHaveBeenCalledTimes(1);
        expect(result.current.isFullscreen).toBe(false);
    });

    it('não lança erro quando requestFullscreen é rejeitado pelo navegador', async () => {
        requestFullscreenMock.mockRejectedValueOnce(new Error('Blocked by policy'));
        const { result } = renderHook(() => useFullscreen());

        await expect(
            act(async () => {
                await result.current.toggleFullscreen();
            }),
        ).resolves.toBeUndefined();
        expect(result.current.isFullscreen).toBe(false);
    });
});
