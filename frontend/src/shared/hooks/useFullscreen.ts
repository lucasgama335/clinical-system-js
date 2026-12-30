import { useCallback, useEffect, useState } from 'react';

interface WebkitDocument extends Document {
    webkitFullscreenElement?: Element | null;
    webkitFullscreenEnabled?: boolean;
    webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitHTMLElement extends HTMLElement {
    webkitRequestFullscreen?: () => Promise<void> | void;
}

function getFullscreenElement(): Element | null {
    if (typeof document === 'undefined') return null;
    const doc = document as WebkitDocument;
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function checkFullscreenSupport(): boolean {
    if (typeof document === 'undefined') return false;
    const doc = document as WebkitDocument;
    const root = document.documentElement as WebkitHTMLElement;
    const hasMethod =
        typeof root.requestFullscreen === 'function' ||
        typeof root.webkitRequestFullscreen === 'function';
    if (!hasMethod) return false;
    if (doc.fullscreenEnabled === false) return false;
    if (doc.fullscreenEnabled === undefined && doc.webkitFullscreenEnabled === false) return false;
    return true;
}

export function useFullscreen() {
    const [isSupported] = useState(checkFullscreenSupport);
    const [isFullscreen, setIsFullscreen] = useState(() => Boolean(getFullscreenElement()));

    useEffect(() => {
        if (!isSupported || typeof document === 'undefined') return;

        const handleChange = () => {
            setIsFullscreen(Boolean(getFullscreenElement()));
        };

        document.addEventListener('fullscreenchange', handleChange);
        document.addEventListener('webkitfullscreenchange', handleChange);
        return () => {
            document.removeEventListener('fullscreenchange', handleChange);
            document.removeEventListener('webkitfullscreenchange', handleChange);
        };
    }, [isSupported]);

    const toggleFullscreen = useCallback(async () => {
        if (typeof document === 'undefined' || !isSupported) return;
        const doc = document as WebkitDocument;
        const root = document.documentElement as WebkitHTMLElement;

        try {
            if (getFullscreenElement()) {
                if (typeof doc.exitFullscreen === 'function') {
                    await doc.exitFullscreen();
                } else if (typeof doc.webkitExitFullscreen === 'function') {
                    await doc.webkitExitFullscreen();
                }
            } else if (typeof root.requestFullscreen === 'function') {
                await root.requestFullscreen();
            } else if (typeof root.webkitRequestFullscreen === 'function') {
                await root.webkitRequestFullscreen();
            }
        } catch {
            // Navegador pode bloquear por política de gesto do usuário ou restrição de iframe.
        }
    }, [isSupported]);

    return {
        isFullscreen,
        isSupported,
        toggleFullscreen,
    };
}
