import { useEffect } from 'react';

const activeLocks = new Set<symbol>();
let savedBodyOverflow: string | null = null;

export function acquireBodyScrollLock(): () => void {
    if (typeof document === 'undefined') {
        return () => {};
    }

    const token = Symbol('body-scroll-lock');

    if (activeLocks.size === 0) {
        const currentOverflow = document.body.style.overflow;
        savedBodyOverflow = currentOverflow === 'hidden' ? '' : currentOverflow;
        document.body.style.overflow = 'hidden';
    }

    activeLocks.add(token);

    return () => {
        if (!activeLocks.delete(token)) {
            return;
        }
        if (activeLocks.size === 0) {
            document.body.style.overflow = savedBodyOverflow ?? '';
            savedBodyOverflow = null;
        }
    };
}

export function useBodyScrollLock(locked: boolean): void {
    useEffect(() => {
        if (!locked) {
            return;
        }
        return acquireBodyScrollLock();
    }, [locked]);
}
