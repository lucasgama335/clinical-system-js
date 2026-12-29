import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EmailBodyEditor } from '../EmailBodyEditor';

const variables = [
    { key: 'primeiro_nome', label: 'Primeiro nome do paciente' },
    { key: 'data', label: 'Data da consulta' },
];

describe('[UNIT TEST]: Editor de corpo de e-mail', () => {
    it('exibe o valor inicial e insere variável no conteúdo pelo botão', async () => {
        const onChange = vi.fn();
        render(
            <EmailBodyEditor
                value="<p>Olá, paciente!</p>"
                onChange={onChange}
                variables={variables}
                ariaLabel="Conteúdo do e-mail alternativo"
            />,
        );

        const editor = await screen.findByRole('textbox', { name: 'Conteúdo do e-mail alternativo' });
        expect(editor).toHaveTextContent('Olá, paciente!');

        fireEvent.click(screen.getByRole('button', { name: /Inserir Primeiro nome do paciente/i }));
        await waitFor(() => {
            expect(onChange).toHaveBeenCalled();
        });
        const lastHtml = onChange.mock.calls.at(-1)?.[0] as string;
        expect(lastHtml).toContain('{{primeiro_nome}}');
    });

    it('sincroniza o conteúdo quando o valor externo muda (troca de modelo em edição)', async () => {
        const onChange = vi.fn();
        const { rerender } = render(
            <EmailBodyEditor value="<p>Primeiro modelo</p>" onChange={onChange} variables={variables} />,
        );
        const editor = await screen.findByRole('textbox', { name: 'Conteúdo do e-mail' });
        expect(editor).toHaveTextContent('Primeiro modelo');

        rerender(<EmailBodyEditor value="<p>Segundo modelo</p>" onChange={onChange} variables={variables} />);
        await waitFor(() => {
            expect(screen.getByRole('textbox', { name: 'Conteúdo do e-mail' })).toHaveTextContent('Segundo modelo');
        });
        expect(onChange).not.toHaveBeenCalled();
    });
});
