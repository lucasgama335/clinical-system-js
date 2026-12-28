import type { ApiClinicalEvolutionAiLimit } from '@/features/patients/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EvolutionAiUsageIndicator } from '../EvolutionAiUsageIndicator';

function expectedResetTime(iso: string): string {
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function makeLimit(overrides: Partial<ApiClinicalEvolutionAiLimit> = {}): ApiClinicalEvolutionAiLimit {
    return {
        limit: 30,
        windowSeconds: 900,
        used: 3,
        remaining: 27,
        resetAt: '2026-12-27T21:45:00.000Z',
        ...overrides,
    };
}

describe('[UNIT TEST]: EvolutionAiUsageIndicator', () => {
    it('não renderiza nada quando não há dados nem carregamento', () => {
        const { container } = render(<EvolutionAiUsageIndicator limit={undefined} />);
        expect(container).toBeEmptyDOMElement();
    });

    it('exibe estado de carregamento no modo completo', () => {
        render(<EvolutionAiUsageIndicator limit={undefined} isLoading />);
        expect(screen.getByText('Verificando limite de melhorias com IA...')).toBeInTheDocument();
    });

    it('não exibe placeholder de carregamento no modo compacto', () => {
        const { container } = render(
            <EvolutionAiUsageIndicator variant="compact" limit={undefined} isLoading />,
        );
        expect(container).toBeEmptyDOMElement();
    });

    it('exibe saldo, descrição da janela, barra de progresso e renovação no modo completo', () => {
        const limit = makeLimit();
        render(<EvolutionAiUsageIndicator limit={limit} />);

        const reset = expectedResetTime(limit.resetAt!);
        expect(screen.getByText('Melhorias com IA: 27 de 30 disponíveis')).toBeInTheDocument();
        expect(
            screen.getByText(`Renova às ${reset}. Limite de 30 a cada 15 minutos.`),
        ).toBeInTheDocument();

        const progressbar = screen.getByRole('progressbar', {
            name: 'Melhorias com IA disponíveis',
        });
        expect(progressbar).toHaveAttribute('aria-valuemax', '30');
        expect(progressbar).toHaveAttribute('aria-valuenow', '27');
        expect(screen.getByText('27/30')).toBeInTheDocument();
    });

    it('informa que a janela começa com a primeira melhoria quando ainda não há resetAt', () => {
        render(<EvolutionAiUsageIndicator limit={makeLimit({ resetAt: null })} />);

        expect(
            screen.getByText(
                'A janela começa com a primeira melhoria. Limite de 30 a cada 15 minutos.',
            ),
        ).toBeInTheDocument();
    });

    it('exibe estado de limite atingido quando não há melhorias restantes', () => {
        const limit = makeLimit({ used: 30, remaining: 0 });
        render(<EvolutionAiUsageIndicator limit={limit} />);

        const reset = expectedResetTime(limit.resetAt!);
        expect(screen.getByText('Limite de melhorias com IA atingido')).toBeInTheDocument();
        expect(
            screen.getByText(`Você usou 30 de 30 melhorias. Disponível novamente às ${reset}.`),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('progressbar', { name: 'Melhorias com IA disponíveis' }),
        ).toHaveAttribute('aria-valuenow', '0');
        expect(screen.getByText('0/30')).toBeInTheDocument();
    });

    it('formata janelas em horas, minutos e segundos', () => {
        const { rerender } = render(
            <EvolutionAiUsageIndicator limit={makeLimit({ windowSeconds: 3600, resetAt: null })} />,
        );
        expect(screen.getByText(/Limite de 30 a cada 1 hora\./)).toBeInTheDocument();

        rerender(
            <EvolutionAiUsageIndicator limit={makeLimit({ windowSeconds: 7200, resetAt: null })} />,
        );
        expect(screen.getByText(/Limite de 30 a cada 2 horas\./)).toBeInTheDocument();

        rerender(
            <EvolutionAiUsageIndicator limit={makeLimit({ windowSeconds: 90, resetAt: null })} />,
        );
        expect(screen.getByText(/Limite de 30 a cada 90 segundos\./)).toBeInTheDocument();
    });

    it('não renderiza indicador quando o limite configurado é zero', () => {
        const { container } = render(
            <EvolutionAiUsageIndicator limit={makeLimit({ limit: 0, remaining: 0 })} />,
        );
        expect(container).toBeEmptyDOMElement();
    });

    it('exibe versão compacta com contador e tooltip detalhado', () => {
        const limit = makeLimit();
        render(<EvolutionAiUsageIndicator variant="compact" limit={limit} />);

        const reset = expectedResetTime(limit.resetAt!);
        const pill = screen.getByText('IA: 27/30 melhorias').closest('[role="status"]');
        expect(pill).toHaveAttribute(
            'title',
            `Melhorias de texto com IA: 27 de 30 disponíveis. Renova às ${reset}. Limite de 30 a cada 15 minutos.`,
        );
    });

    it('exibe versão compacta com aviso de limite atingido', () => {
        const limit = makeLimit({ used: 30, remaining: 0 });
        render(<EvolutionAiUsageIndicator variant="compact" limit={limit} />);

        const reset = expectedResetTime(limit.resetAt!);
        const pill = screen.getByText('IA: limite atingido').closest('[role="status"]');
        expect(pill).toHaveAttribute(
            'title',
            `Limite de melhorias com IA atingido. Disponível novamente às ${reset}.`,
        );
    });
});
