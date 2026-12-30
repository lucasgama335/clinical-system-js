import { __resetPwaInstallPromptForTests } from '@/shared/hooks/usePwaInstallPrompt';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileInstallAppCard } from '../MobileInstallAppCard';

const DISMISS_STORAGE_KEY = 'vertice:pwa-install-dismissed-until';

describe('[UNIT TEST]: MobileInstallAppCard', () => {
    const originalUserAgent = navigator.userAgent;
    const originalPlatform = navigator.platform;
    const originalMaxTouchPoints = navigator.maxTouchPoints;
    const originalMatchMedia = window.matchMedia;

    const mockMatchMedia = (standalone: boolean) => {
        window.matchMedia = vi.fn().mockImplementation((query: string) => ({
            matches: query === '(display-mode: standalone)' ? standalone : false,
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }));
    };

    const setNavigatorEnv = (userAgent: string, platform = 'Win32', maxTouchPoints = 0) => {
        Object.defineProperty(navigator, 'userAgent', {
            configurable: true,
            value: userAgent,
        });
        Object.defineProperty(navigator, 'platform', {
            configurable: true,
            value: platform,
        });
        Object.defineProperty(navigator, 'maxTouchPoints', {
            configurable: true,
            value: maxTouchPoints,
        });
    };

    beforeEach(() => {
        window.localStorage.clear();
        __resetPwaInstallPromptForTests();
        mockMatchMedia(false);
        setNavigatorEnv('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0');
    });

    afterEach(() => {
        window.localStorage.clear();
        __resetPwaInstallPromptForTests();
        window.matchMedia = originalMatchMedia;
        setNavigatorEnv(originalUserAgent, originalPlatform, originalMaxTouchPoints);
    });

    it('não renderiza sem beforeinstallprompt fora do iOS Safari ou quando já instalado', () => {
        const { unmount } = render(<MobileInstallAppCard />);
        expect(screen.queryByTestId('mobile-install-app-card')).not.toBeInTheDocument();
        unmount();

        mockMatchMedia(true);
        setNavigatorEnv(
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
            'iPhone',
            5,
        );
        render(<MobileInstallAppCard />);
        expect(screen.queryByTestId('mobile-install-app-card')).not.toBeInTheDocument();
    });

    it('renderiza e dispara prompt() ao clicar em Instalar app no beforeinstallprompt', async () => {
        const user = userEvent.setup();
        const promptSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

        render(<MobileInstallAppCard />);

        act(() => {
            const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
                platforms: string[];
                userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
                prompt: () => Promise<void>;
            };
            event.platforms = ['web'];
            event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
            event.prompt = promptSpy;
            window.dispatchEvent(event);
        });

        const card = await screen.findByTestId('mobile-install-app-card');
        expect(card).toBeInTheDocument();
        expect(card).not.toHaveClass('lg:hidden');
        expect(screen.getByText(/Adicionar atalho na área de trabalho/i)).toBeInTheDocument();
        expect(screen.getByText(/Criar atalho/i)).toBeInTheDocument();

        const button = screen.getByRole('button', { name: /Instalar app.*Criar atalho/i });
        await user.click(button);
        expect(promptSpy).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('mobile-install-app-card')).not.toBeInTheDocument();
    });

    it('renderiza instrução do iOS Safari e persiste dispensa no localStorage', async () => {
        const user = userEvent.setup();
        setNavigatorEnv(
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
            'iPhone',
            5,
        );

        render(<MobileInstallAppCard />);
        expect(screen.getByText(/Adicionar à Tela de Início/i)).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: /Entendi/i }));
        expect(screen.queryByTestId('mobile-install-app-card')).not.toBeInTheDocument();
        expect(window.localStorage.getItem(DISMISS_STORAGE_KEY)).not.toBeNull();
    });
});
