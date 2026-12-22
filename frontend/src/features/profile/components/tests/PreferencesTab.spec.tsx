import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useUpdateDefaultDashboard } from '@/features/dashboard/api/dashboardQueries';
import { useEffectiveSeasonalOverride } from '@/features/seasonal/hooks/useEffectiveSeasonalOverride';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { resetGlobalStores } from '@/test/testUtils';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreferencesTab } from '../PreferencesTab';

vi.mock('@/features/auth/api/authQueries', () => ({ useCurrentUser: vi.fn() }));
vi.mock('@/features/auth/hooks/useMyPermissions', () => ({ useMyPermissions: vi.fn() }));
vi.mock('@/features/dashboard/api/dashboardQueries', () => ({
    useUpdateDefaultDashboard: vi.fn(),
}));
vi.mock('@/features/seasonal/hooks/useEffectiveSeasonalOverride', () => ({
    useEffectiveSeasonalOverride: vi.fn(),
}));

describe('[INTEGRATION TEST]: PreferencesTab', () => {
    let mutateAsync: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        resetGlobalStores();
        mutateAsync = vi.fn().mockResolvedValue({ id: 'user-1' });
        vi.mocked(useCurrentUser).mockReturnValue({
            data: { isSuperUser: false, defaultDashboard: 'professional' },
        } as unknown as ReturnType<typeof useCurrentUser>);
        vi.mocked(useMyPermissions).mockReturnValue({
            can: () => false,
            isLoading: false,
        } as unknown as ReturnType<typeof useMyPermissions>);
        vi.mocked(useUpdateDefaultDashboard).mockReturnValue({
            isPending: false,
            variables: undefined,
            mutateAsync,
        } as unknown as ReturnType<typeof useUpdateDefaultDashboard>);
        vi.mocked(useEffectiveSeasonalOverride).mockImplementation(
            () => useAppStore((s) => s.seasonalPreviewOverride) || 'auto',
        );
    });

    afterEach(() => {
        resetGlobalStores();
        vi.clearAllMocks();
    });

    it('exibe o resumo e as seções e atualiza o resumo ao mudar preferências', () => {
        render(<PreferencesTab />);
        const summary = () => screen.getByLabelText('Resumo das preferências atuais');

        expect(
            screen.getByRole('heading', { name: 'Preferências do sistema' }),
        ).toBeInTheDocument();
        expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'profile-panel-preferences');
        for (const title of [
            'Aparência',
            'Cor de destaque',
            'Barra de navegação',
            'Efeitos sazonais',
            'Acessibilidade',
        ]) {
            expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
        }
        expect(
            screen.queryByRole('heading', { name: 'Dashboard inicial' }),
        ).not.toBeInTheDocument();

        expect(summary()).toHaveTextContent('Claro');
        expect(summary()).toHaveTextContent('Azul Vértice');
        expect(summary()).toHaveTextContent('Flutuante · Cor primária');
        expect(summary()).toHaveTextContent('Padrão');

        fireEvent.click(screen.getByRole('button', { name: /Escuro/ }));
        expect(summary()).toHaveTextContent('Escuro');

        fireEvent.click(screen.getByRole('switch', { name: 'Reduzir animações de transição' }));
        expect(summary()).toHaveTextContent('Reduzidas');

        fireEvent.click(screen.getByRole('button', { name: /^Acoplada/ }));
        expect(summary()).toHaveTextContent('Acoplada · Neutra');

        fireEvent.click(screen.getByRole('button', { name: /Esmeralda/ }));
        expect(summary()).toHaveTextContent('Esmeralda');
    });

    it('exibe o dashboard inicial apenas com permissão e salva a escolha', async () => {
        vi.mocked(useMyPermissions).mockReturnValue({
            can: (permission: string) => permission === PERMISSIONS.DASHBOARD_ADMIN,
            isLoading: false,
        } as unknown as ReturnType<typeof useMyPermissions>);
        render(<PreferencesTab />);

        expect(screen.getByRole('heading', { name: 'Dashboard inicial' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Dashboard do profissional/ })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        const administrative = screen.getByRole('button', {
            name: /Dashboard administrativa/,
        });
        expect(administrative).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(administrative);

        await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith('administrative'));
        await waitFor(() =>
            expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
                title: 'Dashboard inicial salva',
            }),
        );
    });
});
