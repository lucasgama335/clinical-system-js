import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acquireBodyScrollLock, useBodyScrollLock } from '../useBodyScrollLock';

describe('[UNIT TEST]: useBodyScrollLock', () => {
    beforeEach(() => {
        document.body.style.overflow = '';
    });

    afterEach(() => {
        document.body.style.overflow = '';
    });

    it('bloqueia e desbloqueia o scroll em transição simples e no unmount', () => {
        const { rerender, unmount } = renderHook(
            ({ locked }: { locked: boolean }) => useBodyScrollLock(locked),
            { initialProps: { locked: false } },
        );

        expect(document.body.style.overflow).toBe('');

        rerender({ locked: true });
        expect(document.body.style.overflow).toBe('hidden');

        rerender({ locked: false });
        expect(document.body.style.overflow).toBe('');

        rerender({ locked: true });
        expect(document.body.style.overflow).toBe('hidden');

        unmount();
        expect(document.body.style.overflow).toBe('');
    });

    it('mantém o scroll bloqueado quando overlays sobrepostos fecham fora de ordem', () => {
        const releaseFirst = acquireBodyScrollLock();
        expect(document.body.style.overflow).toBe('hidden');

        const releaseSecond = acquireBodyScrollLock();
        expect(document.body.style.overflow).toBe('hidden');

        releaseFirst();
        expect(document.body.style.overflow).toBe('hidden');

        releaseSecond();
        expect(document.body.style.overflow).toBe('');
    });

    it('preserva overflow prévio não-hidden e nunca salva hidden como estado restaurável', () => {
        document.body.style.overflow = 'auto';

        const releaseA = acquireBodyScrollLock();
        const releaseB = acquireBodyScrollLock();
        expect(document.body.style.overflow).toBe('hidden');

        releaseA();
        expect(document.body.style.overflow).toBe('hidden');

        releaseB();
        expect(document.body.style.overflow).toBe('auto');

        document.body.style.overflow = 'hidden';
        const releaseOrphan = acquireBodyScrollLock();
        releaseOrphan();
        expect(document.body.style.overflow).toBe('');
    });

    it('torna release idempotente sem liberar o lock de outros componentes', () => {
        const releaseFirst = acquireBodyScrollLock();
        const releaseSecond = acquireBodyScrollLock();

        releaseFirst();
        releaseFirst();
        expect(document.body.style.overflow).toBe('hidden');

        releaseSecond();
        expect(document.body.style.overflow).toBe('');
    });
});
