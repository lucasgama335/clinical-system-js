import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { EmptyState } from '../EmptyState';
import { Input } from '../FormFields';
import { Pagination } from '../Pagination';
import { PasswordStrengthMeter } from '../PasswordStrengthMeter';
import { Switch } from '../Switch';

describe('[UNIT TEST]: primitivos de interface', () => {
    describe('Button', () => {
        it('renderiza conteúdo e executa clique', async () => {
            const onClick = vi.fn();
            const user = userEvent.setup();
            render(<Button onClick={onClick}>Salvar</Button>);

            const button = screen.getByRole('button', { name: 'Salvar' });
            expect(button).toHaveAttribute('type', 'button');
            await user.click(button);
            expect(onClick).toHaveBeenCalledTimes(1);
        });

        it('fica desabilitado e ocupado em estado de carregamento', () => {
            const onClick = vi.fn();
            render(
                <Button loading onClick={onClick}>
                    Enviar
                </Button>,
            );

            const button = screen.getByRole('button', { name: 'Enviar' });
            expect(button).toBeDisabled();
            expect(button).toHaveAttribute('aria-busy', 'true');
        });

        it('não dispara clique quando desabilitado', async () => {
            const onClick = vi.fn();
            const user = userEvent.setup();
            render(
                <Button disabled onClick={onClick}>
                    Bloqueado
                </Button>,
            );

            await user.click(screen.getByRole('button', { name: 'Bloqueado' }));
            expect(onClick).not.toHaveBeenCalled();
        });
    });

    describe('Pagination', () => {
        it('não renderiza com uma página ou menos', () => {
            const { container } = render(
                <Pagination page={1} totalPages={1} onPageChange={vi.fn()} />,
            );
            expect(container).toBeEmptyDOMElement();
        });

        it('exibe a página atual e navega para anterior e próxima', async () => {
            const onPageChange = vi.fn();
            const user = userEvent.setup();
            render(<Pagination page={2} totalPages={3} onPageChange={onPageChange} />);

            const nav = screen.getByRole('navigation', { name: 'Paginação' });
            expect(nav).toHaveTextContent('Página 2 de 3');

            await user.click(screen.getByRole('button', { name: 'Anterior' }));
            expect(onPageChange).toHaveBeenLastCalledWith(1);

            await user.click(screen.getByRole('button', { name: 'Próxima' }));
            expect(onPageChange).toHaveBeenLastCalledWith(3);
        });

        it('desabilita anterior na primeira página e próxima na última', () => {
            const { rerender } = render(
                <Pagination page={1} totalPages={3} onPageChange={vi.fn()} />,
            );
            expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Próxima' })).toBeEnabled();

            rerender(<Pagination page={3} totalPages={3} onPageChange={vi.fn()} />);
            expect(screen.getByRole('button', { name: 'Anterior' })).toBeEnabled();
            expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
        });

        it('desabilita ambos os botões quando disabled', () => {
            render(<Pagination page={2} totalPages={4} onPageChange={vi.fn()} disabled />);
            expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
        });
    });

    describe('Switch', () => {
        it('reflete o estado e alterna ao clicar', async () => {
            const onChange = vi.fn();
            const user = userEvent.setup();
            const { rerender } = render(
                <Switch checked={false} onChange={onChange} ariaLabel="Modo escuro" />,
            );

            const control = screen.getByRole('switch', { name: 'Modo escuro' });
            expect(control).toHaveAttribute('aria-checked', 'false');
            await user.click(control);
            expect(onChange).toHaveBeenCalledWith(true);

            rerender(<Switch checked={true} onChange={onChange} ariaLabel="Modo escuro" />);
            expect(control).toHaveAttribute('aria-checked', 'true');
            await user.click(control);
            expect(onChange).toHaveBeenLastCalledWith(false);
        });

        it('não alterna quando desabilitado', async () => {
            const onChange = vi.fn();
            const user = userEvent.setup();
            render(
                <Switch checked={false} onChange={onChange} ariaLabel="Notificações" disabled />,
            );

            await user.click(screen.getByRole('switch', { name: 'Notificações' }));
            expect(onChange).not.toHaveBeenCalled();
        });
    });

    describe('Avatar', () => {
        it('mostra imagem quando src está presente', () => {
            render(<Avatar name="Ana Souza" src="https://exemplo.com/foto.png" />);
            const img = screen.getByRole('img', { name: 'Foto de Ana Souza' });
            expect(img).toHaveAttribute('src', 'https://exemplo.com/foto.png');
        });

        it('exibe iniciais sem imagem', () => {
            render(<Avatar name="Ana Souza" />);
            expect(screen.getByLabelText('Ana Souza')).toHaveTextContent('AS');
        });

        it('cai para iniciais quando a imagem falha ao carregar', () => {
            render(<Avatar name="Bruno Lima" src="https://exemplo.com/quebrada.png" />);
            const img = screen.getByRole('img', { name: 'Foto de Bruno Lima' });
            fireEvent.error(img);

            expect(screen.queryByRole('img')).not.toBeInTheDocument();
            expect(screen.getByLabelText('Bruno Lima')).toHaveTextContent('BL');
        });
    });

    describe('PasswordStrengthMeter', () => {
        it('lista os requisitos e a força no modo completo', () => {
            render(<PasswordStrengthMeter password="Abcdef1!" />);

            expect(screen.getByText('Força da senha')).toBeInTheDocument();
            expect(screen.getByText('Forte')).toBeInTheDocument();
            expect(screen.getByText('8+ caracteres')).toBeInTheDocument();
            expect(screen.getByText('1 letra maiúscula')).toBeInTheDocument();
            expect(screen.getByText('1 número')).toBeInTheDocument();
            expect(screen.getByText('1 símbolo especial')).toBeInTheDocument();
        });

        it('não renderiza nada no modo compacto sem senha', () => {
            const { container } = render(<PasswordStrengthMeter password="" compact />);
            expect(container).toBeEmptyDOMElement();
        });

        it('mostra a força estimada no modo compacto', () => {
            render(<PasswordStrengthMeter password="abcdefgh" compact />);
            expect(screen.getByText(/Força estimada:/)).toHaveTextContent('Fraca');
        });
    });

    describe('Input', () => {
        it('exibe erro com aria-invalid e descrição', () => {
            render(
                <Input label="E-mail" error="E-mail inválido." requiredMark defaultValue="valor" />,
            );

            const input = screen.getByLabelText(/E-mail/);
            expect(input).toHaveAttribute('aria-invalid', 'true');
            expect(input).toHaveAccessibleDescription('E-mail inválido.');
            expect(screen.getByRole('alert')).toHaveTextContent('E-mail inválido.');
        });

        it('exibe texto de ajuda quando não há erro', () => {
            render(<Input label="Telefone" helperText="Opcional" />);

            const input = screen.getByLabelText('Telefone');
            expect(input).not.toHaveAttribute('aria-invalid');
            expect(input).toHaveAccessibleDescription('Opcional');
            expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        });

        it('alterna a visibilidade da senha', async () => {
            const user = userEvent.setup();
            render(<Input label="Senha" type="password" />);

            const input = screen.getByLabelText('Senha');
            expect(input).toHaveAttribute('type', 'password');

            await user.click(screen.getByRole('button', { name: 'Mostrar senha' }));
            expect(input).toHaveAttribute('type', 'text');

            await user.click(screen.getByRole('button', { name: 'Ocultar senha' }));
            expect(input).toHaveAttribute('type', 'password');
        });

        it('renderiza ação de rótulo e encaminha ref', () => {
            render(
                <Input
                    label="Senha"
                    labelAction={<a href="/recuperar-senha">Esqueceu a senha?</a>}
                />,
            );

            expect(screen.getByRole('link', { name: 'Esqueceu a senha?' })).toHaveAttribute(
                'href',
                '/recuperar-senha',
            );
        });
    });

    describe('EmptyState', () => {
        it('exibe título, descrição e ação', () => {
            render(
                <EmptyState
                    icon={<span aria-hidden="true">∅</span>}
                    title="Nenhum paciente"
                    description="Cadastre o primeiro paciente para começar."
                    action={<button type="button">Novo paciente</button>}
                />,
            );

            expect(screen.getByRole('heading', { name: 'Nenhum paciente' })).toBeInTheDocument();
            expect(
                screen.getByText('Cadastre o primeiro paciente para começar.'),
            ).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Novo paciente' })).toBeInTheDocument();
        });

        it('omite a área de ação quando não informada', () => {
            render(
                <EmptyState
                    icon={<span aria-hidden="true">∅</span>}
                    title="Vazio"
                    description="Sem registros."
                />,
            );

            expect(screen.getByText('Sem registros.')).toBeInTheDocument();
            expect(screen.queryByRole('button')).not.toBeInTheDocument();
        });
    });
});
