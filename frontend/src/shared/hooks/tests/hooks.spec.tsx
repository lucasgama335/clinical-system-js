import { useAppStore } from '@/shared/stores/appStore';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCopyToClipboard } from '../useCopyToClipboard';
import { useDebounce } from '../useDebounce';
import { APP_TITLE, formatDocumentTitle, useDocumentTitle } from '../useDocumentTitle';
import { useResolvedTheme } from '../useResolvedTheme';

describe('[UNIT TEST]: hooks compartilhados', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('atrasa a atualização do valor com debounce', () => {
        vi.useFakeTimers();
        const { result, rerender } = renderHook(
            ({ value }: { value: string }) => useDebounce(value, 300),
            { initialProps: { value: 'a' } },
        );

        expect(result.current).toBe('a');
        rerender({ value: 'b' });
        expect(result.current).toBe('a');

        act(() => {
            vi.advanceTimersByTime(299);
        });
        expect(result.current).toBe('a');

        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(result.current).toBe('b');
    });

    it('formata e aplica o título do documento', () => {
        expect(formatDocumentTitle('Pacientes')).toBe(`Pacientes | ${APP_TITLE}`);
        expect(formatDocumentTitle('   ')).toBe(APP_TITLE);
        expect(formatDocumentTitle(null)).toBe(APP_TITLE);

        const initialProps: { title: string | null } = { title: 'Agenda' };
        const { rerender } = renderHook(
            ({ title }: { title: string | null }) => useDocumentTitle(title),
            { initialProps },
        );
        expect(document.title).toBe(`Agenda | ${APP_TITLE}`);

        rerender({ title: null });
        expect(document.title).toBe(APP_TITLE);
    });

    it('copia texto para a área de transferência', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText },
        });

        const { result } = renderHook(() => useCopyToClipboard(1000));

        await act(async () => {
            const copied = await result.current.copy('texto', 'chave');
            expect(copied).toBe(true);
        });

        expect(writeText).toHaveBeenCalledWith('texto');
        expect(result.current.copiedKey).toBe('chave');
        expect(result.current.isCopied('chave')).toBe(true);
        expect(result.current.isCopied('outra')).toBe(false);
    });

    it('retorna false quando a cópia falha', async () => {
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: vi.fn().mockRejectedValue(new Error('negado')) },
        });

        const { result } = renderHook(() => useCopyToClipboard());

        await act(async () => {
            const copied = await result.current.copy('texto');
            expect(copied).toBe(false);
        });
        expect(result.current.copiedKey).toBeNull();
    });

    it('resolve o tema com base na preferência e no sistema', () => {
        useAppStore.setState({ theme: 'light' });

        const { result, rerender } = renderHook(() => useResolvedTheme());
        expect(result.current.isDark).toBe(false);

        act(() => {
            result.current.toggleTheme();
        });
        expect(useAppStore.getState().theme).toBe('dark');
        expect(result.current.isDark).toBe(true);

        useAppStore.setState({ theme: 'system' });
        rerender();
        expect(result.current.isDark).toBe(false);
    });

    it('considera o sistema escuro quando o tema é system', () => {
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            writable: true,
            value: (query: string) => ({
                matches: true,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            }),
        });
        useAppStore.setState({ theme: 'system' });

        const { result } = renderHook(() => useResolvedTheme());
        expect(result.current.isDark).toBe(true);
    });
});
