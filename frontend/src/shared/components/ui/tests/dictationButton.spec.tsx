import { DictationButton, DictationInterimPreview } from '../DictationButton';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

describe('[UNIT TEST]: DictationButton', () => {
    it('renderiza o botão de ditar e dispara a alternância', () => {
        const onToggle = vi.fn();
        render(<DictationButton label="Subjetivo" state="idle" onToggle={onToggle} />);

        const button = screen.getByRole('button', { name: 'Iniciar ditado por voz em Subjetivo' });
        expect(button).toBeEnabled();
        expect(button).toHaveAttribute('aria-pressed', 'false');
        expect(button).toHaveTextContent('Ditar');

        fireEvent.click(button);
        expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('mostra o cronômetro e o rótulo de parar durante a gravação', () => {
        const onToggle = vi.fn();
        render(
            <DictationButton
                label="Plano"
                state="recording"
                elapsedMs={72_000}
                onToggle={onToggle}
            />,
        );

        const button = screen.getByRole('button', { name: 'Parar ditado por voz em Plano' });
        expect(button).toBeEnabled();
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(button).toHaveTextContent('01:12');

        fireEvent.click(button);
        expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('previne o blur do campo ao clicar no microfone com o mouse', () => {
        render(<DictationButton label="Objetivo" state="idle" onToggle={vi.fn()} />);
        const button = screen.getByRole('button');
        const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

        button.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
    });

    it('desabilita e exibe o motivo quando o ditado está indisponível', () => {
        const onToggle = vi.fn();
        const reason = 'Ditado por voz não disponível neste navegador ou dispositivo.';
        render(
            <DictationButton
                label="Queixa principal"
                state="disabled"
                disabledReason={reason}
                onToggle={onToggle}
            />,
        );

        const button = screen.getByRole('button', {
            name: 'Ditado por voz indisponível em Queixa principal',
        });
        expect(button).toBeDisabled();
        expect(button.parentElement).toHaveAttribute('title', reason);

        fireEvent.click(button);
        expect(onToggle).not.toHaveBeenCalled();
    });

    it('mostra os estados de verificação e finalização desabilitados e permite cancelar o preparo', () => {
        const onToggle = vi.fn();
        const { rerender } = render(
            <DictationButton label="Avaliação" state="checking" onToggle={onToggle} />,
        );
        const checking = screen.getByRole('button', {
            name: 'Verificando ditado por voz em Avaliação',
        });
        expect(checking).toBeDisabled();
        expect(checking).toHaveTextContent('Verificando…');

        rerender(<DictationButton label="Avaliação" state="preparing" onToggle={onToggle} />);
        const preparing = screen.getByRole('button', {
            name: 'Cancelar preparo do ditado por voz em Avaliação',
        });
        expect(preparing).toBeEnabled();
        expect(preparing).toHaveTextContent('Preparando…');
        fireEvent.click(preparing);
        expect(onToggle).toHaveBeenCalledTimes(1);

        rerender(<DictationButton label="Avaliação" state="stopping" onToggle={onToggle} />);
        const stopping = screen.getByRole('button', {
            name: 'Finalizando ditado por voz em Avaliação',
        });
        expect(stopping).toBeDisabled();
        expect(stopping).toHaveTextContent('Finalizando…');
    });
});

describe('[UNIT TEST]: DictationInterimPreview', () => {
    it('não renderiza nada sem texto interino', () => {
        const { container } = render(<DictationInterimPreview text="" />);
        expect(container).toBeEmptyDOMElement();
    });

    it('exibe o texto interino em região aria-live', () => {
        render(<DictationInterimPreview text="paciente relata dor" />);

        const preview = screen.getByText('paciente relata dor').closest('p');
        expect(preview).toHaveAttribute('aria-live', 'polite');
    });
});
