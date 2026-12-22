import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useEffectiveSeasonalOverride } from '@/features/seasonal/hooks/useEffectiveSeasonalOverride';
import { useAppStore } from '@/shared/stores/appStore';
import { resetGlobalStores } from '@/test/testUtils';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SeasonalPreferencesSection } from '../SeasonalPreferencesSection';

vi.mock('@/features/auth/api/authQueries', () => ({
    useCurrentUser: vi.fn(),
}));

vi.mock('@/features/seasonal/hooks/useEffectiveSeasonalOverride', () => ({
    useEffectiveSeasonalOverride: vi.fn(),
}));

function mockCurrentUser(isSuperUser: boolean) {
    vi.mocked(useCurrentUser).mockReturnValue({
        data: { isSuperUser },
    } as unknown as ReturnType<typeof useCurrentUser>);
}

describe('[UNIT TEST]: SeasonalPreferencesSection', () => {
    beforeEach(() => {
        resetGlobalStores();
        mockCurrentUser(false);
        vi.mocked(useEffectiveSeasonalOverride).mockImplementation(
            () => useAppStore((s) => s.seasonalPreviewOverride) || 'auto',
        );
    });

    afterEach(() => {
        resetGlobalStores();
        vi.clearAllMocks();
    });

    it('permite ativar e desativar os efeitos sazonais', () => {
        render(<SeasonalPreferencesSection />);

        const toggle = screen.getByRole('switch', { name: 'Ativar ou desativar efeitos sazonais' });
        expect(toggle).toHaveAttribute('aria-checked', 'true');
        expect(screen.queryByRole('button', { name: /^Automático/ })).not.toBeInTheDocument();

        fireEvent.click(toggle);
        expect(useAppStore.getState().seasonalEffectsEnabled).toBe(false);
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Efeitos sazonais desativados',
        });

        fireEvent.click(toggle);
        expect(useAppStore.getState().seasonalEffectsEnabled).toBe(true);
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Efeitos sazonais ativados',
        });
    });

    it('permite ao super administrador testar um tema e voltar ao automático', () => {
        mockCurrentUser(true);
        render(<SeasonalPreferencesSection />);

        const auto = screen.getByRole('button', { name: /^Automático/ });
        expect(auto).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(screen.getByRole('button', { name: /^Halloween/ }));

        expect(useAppStore.getState().seasonalPreviewOverride).toBe('halloween');
        expect(useAppStore.getState().seasonalEffectsEnabled).toBe(true);
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Testando: Halloween',
        });
        expect(screen.getByRole('button', { name: /^Halloween/ })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(auto).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(screen.getByRole('button', { name: 'Voltar ao automático' }));

        expect(useAppStore.getState().seasonalPreviewOverride).toBe('auto');
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Modo automático restaurado',
        });
        expect(screen.getByRole('button', { name: /^Automático/ })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(
            screen.queryByRole('button', { name: 'Voltar ao automático' }),
        ).not.toBeInTheDocument();
    });
});
