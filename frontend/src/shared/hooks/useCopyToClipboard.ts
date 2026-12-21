import { useCallback, useEffect, useRef, useState } from 'react';

export function useCopyToClipboard(resetDelayMs = 2000) {
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const timerRef = useRef<number | null>(null);

    useEffect(() => {
        return () => {
            if (timerRef.current !== null) {
                window.clearTimeout(timerRef.current);
            }
        };
    }, []);

    const copy = useCallback(
        async (text: string, key = 'default'): Promise<boolean> => {
            try {
                await navigator.clipboard.writeText(text);
                setCopiedKey(key);

                if (timerRef.current !== null) {
                    window.clearTimeout(timerRef.current);
                }
                timerRef.current = window.setTimeout(() => {
                    setCopiedKey((current) => (current === key ? null : current));
                    timerRef.current = null;
                }, resetDelayMs);

                return true;
            } catch {
                return false;
            }
        },
        [resetDelayMs],
    );

    const isCopied = (key = 'default') => copiedKey === key;

    return { copiedKey, isCopied, copy };
}
