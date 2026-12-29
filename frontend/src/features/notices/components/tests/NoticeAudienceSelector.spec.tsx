import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NoticeAudienceType } from '../../types';
import { NoticeAudienceSelector } from '../NoticeAudienceSelector';

const DEPARTMENTS = [
    { id: 'd1', name: 'Recepção' },
    { id: 'd2', name: 'Financeiro' },
];
const USERS = [
    { id: 'u1', name: 'Maria Oliveira', email: 'maria@teste.local' },
    { id: 'u2', name: 'João Silva', email: 'joao@teste.local' },
];

function renderSelector(props: Partial<Parameters<typeof NoticeAudienceSelector>[0]> = {}) {
    const base: Parameters<typeof NoticeAudienceSelector>[0] = {
        audienceType: 'all' as NoticeAudienceType,
        departmentIds: [],
        userIds: [],
        departments: DEPARTMENTS,
        users: USERS,
        loading: false,
        errorMessage: undefined,
        onAudienceTypeChange: vi.fn(),
        onToggleDepartment: vi.fn(),
        onToggleUser: vi.fn(),
        ...props,
    };
    return { ...render(<NoticeAudienceSelector {...base} />), props: base };
}

describe('[INTEGRATION TEST]: NoticeAudienceSelector', () => {
    it('permite alternar o tipo de público e exige seleção quando aplicável', () => {
        const { props } = renderSelector();

        fireEvent.click(screen.getByRole('radio', { name: /Departamentos específicos/ }));
        expect(props.onAudienceTypeChange).toHaveBeenCalledWith('departments');

        fireEvent.click(screen.getByRole('radio', { name: /Usuários específicos/ }));
        expect(props.onAudienceTypeChange).toHaveBeenCalledWith('users');
    });

    it('lista departamentos, marca selecionados, busca e propaga seleção', () => {
        const { props } = renderSelector({
            audienceType: 'departments',
            departmentIds: ['d1'],
            errorMessage: 'Selecione ao menos um departamento.',
        });

        expect(screen.getByText(/Departamentos \(1 selecionado\)/)).toBeInTheDocument();
        expect(screen.getByText('Selecione ao menos um departamento.')).toBeInTheDocument();
        expect(screen.getByLabelText('Recepção')).toBeChecked();
        expect(screen.getByLabelText('Financeiro')).not.toBeChecked();

        fireEvent.click(screen.getByLabelText('Financeiro'));
        expect(props.onToggleDepartment).toHaveBeenCalledWith('d2');

        fireEvent.change(screen.getByLabelText('Buscar departamentos para o aviso'), {
            target: { value: 'fin' },
        });
        expect(screen.queryByLabelText('Recepção')).not.toBeInTheDocument();
        expect(screen.getByLabelText('Financeiro')).toBeInTheDocument();
    });

    it('lista usuários com nome/e-mail, busca por e-mail e propaga seleção', () => {
        const { props } = renderSelector({
            audienceType: 'users',
            userIds: ['u2'],
        });

        expect(screen.getByText(/Usuários \(1 selecionado\)/)).toBeInTheDocument();
        expect(screen.getByText('maria@teste.local')).toBeInTheDocument();
        expect(screen.getByLabelText(/João Silva/)).toBeChecked();

        fireEvent.click(screen.getByLabelText(/Maria Oliveira/));
        expect(props.onToggleUser).toHaveBeenCalledWith('u1');

        fireEvent.change(screen.getByLabelText('Buscar usuários para o aviso'), {
            target: { value: 'maria@' },
        });
        expect(screen.queryByLabelText(/João Silva/)).not.toBeInTheDocument();
        expect(screen.getByLabelText(/Maria Oliveira/)).toBeInTheDocument();
    });

    it('exibe carregamento e estado vazio de opções', () => {
        const { rerender } = renderSelector({ audienceType: 'departments', loading: true });
        expect(screen.getByText('Carregando departamentos...')).toBeInTheDocument();

        rerender(
            <NoticeAudienceSelector
                audienceType="departments"
                departmentIds={[]}
                userIds={[]}
                departments={[]}
                users={[]}
                loading={false}
                onAudienceTypeChange={vi.fn()}
                onToggleDepartment={vi.fn()}
                onToggleUser={vi.fn()}
            />,
        );
        expect(screen.getByText('Nenhum departamento disponível.')).toBeInTheDocument();
    });
});
