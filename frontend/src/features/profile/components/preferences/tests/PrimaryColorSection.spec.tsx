import { useAppStore } from '@/shared/stores/appStore';
import { DEFAULT_PRIMARY_COLOR } from '@/shared/utils/themeColor';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PrimaryColorSection } from '../PrimaryColorSection';

describe('[UNIT TEST]: PrimaryColorSection', () => {
    beforeEach(() => {
        useAppStore.setState({ primaryColor: DEFAULT_PRIMARY_COLOR, toasts: [] });
    });

    afterEach(() => {
        useAppStore.setState({ primaryColor: DEFAULT_PRIMARY_COLOR, toasts: [] });
    });

    it('seleciona uma cor da paleta e restaura o padrão', () => {
        render(<PrimaryColorSection />);

        const esmeralda = screen.getByRole('button', { name: /Esmeralda/ });
        expect(esmeralda).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByRole('button', { name: /Azul Vértice/ })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        const reset = screen.getByRole('button', { name: 'Restaurar padrão' });
        expect(reset).toBeDisabled();

        fireEvent.click(esmeralda);

        expect(useAppStore.getState().primaryColor).toBe('#047857');
        expect(esmeralda).toHaveAttribute('aria-pressed', 'true');
        expect(reset).toBeEnabled();

        fireEvent.click(reset);

        expect(useAppStore.getState().primaryColor).toBe(DEFAULT_PRIMARY_COLOR);
        expect(screen.getByRole('button', { name: /Azul Vértice/ })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(reset).toBeDisabled();
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Cor padrão restaurada',
        });
    });

    it('aplica a cor escolhida no seletor nativo do navegador', () => {
        render(<PrimaryColorSection />);

        const picker = screen.getByLabelText('Selecionar cor de destaque personalizada');
        fireEvent.change(picker, { target: { value: '#112233' } });

        expect(useAppStore.getState().primaryColor).toBe('#112233');
        expect(screen.getByLabelText('Código hexadecimal da cor de destaque')).toHaveValue(
            '#112233',
        );
    });

    it('não aplica hexadecimal inválido e exibe mensagem de erro', () => {
        render(<PrimaryColorSection />);
        const input = screen.getByLabelText('Código hexadecimal da cor de destaque');

        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '#12' } });
        fireEvent.blur(input);

        expect(useAppStore.getState().primaryColor).toBe(DEFAULT_PRIMARY_COLOR);
        expect(input).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByRole('alert')).toHaveTextContent(/cor hexadecimal válida/i);
        expect(input).toHaveValue('#12');
    });

    it('mantém o texto digitado e só aplica o hex válido ao confirmar', () => {
        render(<PrimaryColorSection />);
        const input = screen.getByLabelText('Código hexadecimal da cor de destaque');
        fireEvent.focus(input);

        fireEvent.change(input, { target: { value: '#12345' } });
        expect(input).toHaveValue('#12345');
        expect(useAppStore.getState().primaryColor).toBe(DEFAULT_PRIMARY_COLOR);
        expect(screen.getByRole('button', { name: 'Aplicar' })).toBeDisabled();

        fireEvent.change(input, { target: { value: '#123456' } });
        expect(input).toHaveValue('#123456');
        expect(useAppStore.getState().primaryColor).toBe(DEFAULT_PRIMARY_COLOR);

        const apply = screen.getByRole('button', { name: 'Aplicar' });
        expect(apply).toBeEnabled();
        fireEvent.click(apply);

        expect(useAppStore.getState().primaryColor).toBe('#123456');
        expect(input).toHaveValue('#123456');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('aplica com Enter e descarta o rascunho com Escape', () => {
        render(<PrimaryColorSection />);
        const input = screen.getByLabelText('Código hexadecimal da cor de destaque');

        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '#abcdef' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(useAppStore.getState().primaryColor).toBe('#abcdef');
        expect(input).toHaveValue('#ABCDEF');

        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '#000000' } });
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(input).toHaveValue('#ABCDEF');
        expect(useAppStore.getState().primaryColor).toBe('#abcdef');
    });
});
