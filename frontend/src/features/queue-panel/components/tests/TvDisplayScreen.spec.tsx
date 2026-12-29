import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TvPanelSnapshot } from '../../types';
import { TvDisplayScreen } from '../TvDisplayScreen';

vi.mock('@/shared/components/ui/BrandLogo', () => ({
    BrandLogo: ({ tone }: { tone?: string }) => (
        <div data-testid="clinic-logo" data-tone={tone ?? 'light'} />
    ),
}));

function makeSnapshot(theme: 'light' | 'dark'): TvPanelSnapshot {
    return {
        panel: {
            id: 'panel-1',
            name: 'Recepção',
            patientDisplayMode: 'first_name_initial',
            showProfessionalName: true,
            showUpcomingQueue: true,
            soundEnabled: true,
            ttsEnabled: true,
            theme,
            footerMessage: null,
            isActive: true,
        },
        clinicDate: '2026-12-29',
        serverTime: '2026-12-29T12:00:00.000Z',
        currentCall: null,
        recentCalls: [],
        upcomingQueue: [],
    };
}

describe('[UNIT TEST]: Painel de chamadas da TV', () => {
    it.each([
        ['light', 'light'],
        ['dark', 'dark'],
    ] as const)(
        'exibe a logo da clínica no cabeçalho com tom compatível com o tema %s',
        (theme, expectedTone) => {
            render(
                <TvDisplayScreen
                    snapshot={makeSnapshot(theme)}
                    now={new Date('2026-12-29T12:00:00.000Z')}
                    connection="online"
                    audioArmed
                    onActivate={vi.fn()}
                />,
            );

            expect(screen.getByTestId('clinic-logo')).toHaveAttribute(
                'data-tone',
                expectedTone,
            );
            expect(screen.getByText('Painel de Chamadas')).toBeInTheDocument();
            expect(screen.getByText('Recepção')).toBeInTheDocument();
        },
    );
});
