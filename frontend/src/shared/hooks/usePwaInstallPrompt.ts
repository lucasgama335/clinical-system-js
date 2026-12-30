import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
    readonly platforms: string[];
    readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    prompt(): Promise<void>;
}

export type PwaInstallPlatform = 'prompt' | 'ios' | null;

const DISMISS_STORAGE_KEY = 'vertice:pwa-install-dismissed-until';
const DISMISS_DURATION_MS = 14 * 24 * 60 * 60 * 1000;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedInSession = false;
const listeners = new Set<() => void>();
let globalListenersAttached = false;

function notifyListeners(): void {
    for (const listener of listeners) {
        listener();
    }
}

function attachGlobalListeners(): void {
    if (globalListenersAttached || typeof window === 'undefined') return;
    globalListenersAttached = true;

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event as BeforeInstallPromptEvent;
        notifyListeners();
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        installedInSession = true;
        notifyListeners();
    });
}

export function initPwaInstallPrompt(): void {
    attachGlobalListeners();
}

attachGlobalListeners();

function subscribe(listener: () => void): () => void {
    attachGlobalListeners();
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function getPromptSnapshot(): boolean {
    return deferredPrompt !== null && !installedInSession;
}

function getInstalledSnapshot(): boolean {
    return installedInSession;
}

function isStandaloneMode(): boolean {
    if (typeof window === 'undefined') return false;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    if (nav.standalone === true) return true;
    if (typeof window.matchMedia === 'function') {
        return window.matchMedia('(display-mode: standalone)').matches;
    }
    return false;
}

function isIosSafariBrowser(): boolean {
    if (typeof window === 'undefined') return false;
    const ua = window.navigator.userAgent;
    const isIosDevice =
        /iPad|iPhone|iPod/i.test(ua) ||
        (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    if (!isIosDevice) return false;
    const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !isOtherIosBrowser;
    return isSafari;
}

function isDismissed(): boolean {
    if (typeof window === 'undefined') return false;
    try {
        const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
        if (!raw) return false;
        const until = Number(raw);
        if (!Number.isFinite(until)) return false;
        return Date.now() < until;
    } catch {
        return false;
    }
}

export function __resetPwaInstallPromptForTests(): void {
    deferredPrompt = null;
    installedInSession = false;
    notifyListeners();
}

export function usePwaInstallPrompt() {
    const hasDeferredPrompt = useSyncExternalStore(subscribe, getPromptSnapshot, () => false);
    const wasInstalled = useSyncExternalStore(subscribe, getInstalledSnapshot, () => false);
    const [dismissed, setDismissed] = useState(isDismissed);
    const [isInstalling, setIsInstalling] = useState(false);
    const [standalone, setStandalone] = useState(isStandaloneMode);

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const media = window.matchMedia('(display-mode: standalone)');
        const handleChange = (event: MediaQueryListEvent) => {
            setStandalone(event.matches);
        };
        media.addEventListener?.('change', handleChange);
        return () => {
            media.removeEventListener?.('change', handleChange);
        };
    }, []);

    const iosSafari = isIosSafariBrowser();
    const isInstalled = standalone || wasInstalled;

    let platform: PwaInstallPlatform = null;
    if (!isInstalled && !dismissed) {
        if (hasDeferredPrompt) {
            platform = 'prompt';
        } else if (iosSafari) {
            platform = 'ios';
        }
    }

    const dismiss = useCallback(() => {
        setDismissed(true);
        try {
            window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now() + DISMISS_DURATION_MS));
        } catch {
            // Storage indisponível (modo privado/restrito).
        }
    }, []);

    const promptInstall = useCallback(async () => {
        if (!deferredPrompt || isInstalling) return;
        setIsInstalling(true);
        const promptEvent = deferredPrompt;
        try {
            await promptEvent.prompt();
            const choice = await promptEvent.userChoice;
            deferredPrompt = null;
            if (choice.outcome === 'accepted') {
                installedInSession = true;
            }
            notifyListeners();
        } catch {
            deferredPrompt = null;
            notifyListeners();
        } finally {
            setIsInstalling(false);
        }
    }, [isInstalling]);

    return {
        canShowInstallCard: platform !== null,
        platform,
        isInstalling,
        promptInstall,
        dismiss,
    };
}
