import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EvolutionAiImprovementNotice, ImproveTextButton } from '../EvolutionAiControls';

describe('[UNIT TEST]: Controles visuais de melhoria com IA', () => {
    it('dispara a melhoria quando o botão está ocioso', () => {
        const onClick = vi.fn();
        render(
            <ImproveTextButton label="Subjetivo" state="idle" onClick={onClick} />,
        );

        const button = screen.getByRole('button', { name: 'Melhorar Subjetivo com IA' });
        expect(button).toBeEnabled();
        expect(button).toHaveTextContent('Melhorar com IA');
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledOnce();
    });

    it('mostra estado de carregamento e impede cliques durante a melhoria', () => {
        const onClick = vi.fn();
        render(
            <ImproveTextButton label="Plano" state="improving" onClick={onClick} />,
        );

        const button = screen.getByRole('button', { name: 'Melhorar Plano com IA' });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute('aria-busy', 'true');
        expect(button).toHaveTextContent('Melhorando...');
        expect(button.closest('span')).toHaveAttribute('title', 'Aguardando resposta da IA...');
        fireEvent.click(button);
        expect(onClick).not.toHaveBeenCalled();
    });

    it('expõe o motivo no tooltip quando está desabilitado', () => {
        render(
            <ImproveTextButton
                label="Queixa principal"
                state="disabled"
                disabledReason="Digite o texto do campo para melhorar com IA."
                onClick={vi.fn()}
            />,
        );

        const button = screen.getByRole('button', {
            name: 'Melhorar Queixa principal com IA indisponível',
        });
        expect(button).toBeDisabled();
        expect(button).toHaveTextContent('Melhorar com IA');
        expect(button.closest('span')).toHaveAttribute(
            'title',
            'Digite o texto do campo para melhorar com IA.',
        );
    });

    it('mostra aviso de revisão e aciona o desfazer da melhoria', () => {
        const onUndo = vi.fn();
        render(<EvolutionAiImprovementNotice onUndo={onUndo} />);

        expect(
            screen.getByText('Sugestão gerada por IA. Revise o conteúdo antes de salvar.'),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
        expect(onUndo).toHaveBeenCalledOnce();
    });
});
