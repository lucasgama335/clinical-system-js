import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DepartmentMultiSelect } from '../DepartmentMultiSelect';

const departments = [
    { id: 'd1', name: 'Odontologia' },
    { id: 'd2', name: 'Cardiologia' },
    { id: 'd3', name: 'Fisioterapia' },
    { id: 'd4', name: 'Pediatria' },
    { id: 'd5', name: 'Ginecologia' },
    { id: 'd6', name: 'Ortopedia' },
];

describe('[UNIT TEST]: Seletor múltiplo de departamentos do financeiro', () => {
    it('abre a lista apenas ao clicar no input do filtro', () => {
        const onChange = vi.fn();
        render(
            <DepartmentMultiSelect departments={departments} selectedIds={[]} onChange={onChange} />,
        );

        expect(
            screen.queryByRole('checkbox', { name: 'Selecionar todos' }),
        ).not.toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: 'Odontologia' })).not.toBeInTheDocument();

        const trigger = screen.getByRole('button', { name: 'Todos os departamentos' });
        expect(trigger).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(trigger);
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('checkbox', { name: 'Selecionar todos' })).toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'Odontologia' })).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(
            screen.queryByRole('checkbox', { name: 'Selecionar todos' }),
        ).not.toBeInTheDocument();
    });

    it('permite marcar mais de um departamento e remover pelos chips', () => {
        const onChange = vi.fn();
        const { rerender } = render(
            <DepartmentMultiSelect departments={departments} selectedIds={['d1']} onChange={onChange} />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Odontologia' }));
        expect(screen.getByRole('checkbox', { name: 'Odontologia' })).toBeChecked();
        fireEvent.click(screen.getByRole('checkbox', { name: 'Cardiologia' }));
        expect(onChange).toHaveBeenLastCalledWith(['d1', 'd2']);

        rerender(
            <DepartmentMultiSelect
                departments={departments}
                selectedIds={['d1', 'd2']}
                onChange={onChange}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Remover Odontologia' }));
        expect(onChange).toHaveBeenLastCalledWith(['d2']);
    });

    it('filtra departamentos pela busca e limpa a seleção', () => {
        const onChange = vi.fn();
        render(
            <DepartmentMultiSelect
                departments={departments}
                selectedIds={['d1', 'd2']}
                onChange={onChange}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: '2 departamentos selecionados' }));
        fireEvent.change(screen.getByLabelText('Buscar departamento'), {
            target: { value: 'cardio' },
        });
        expect(screen.queryByRole('checkbox', { name: 'Odontologia' })).not.toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'Cardiologia' })).toBeChecked();

        fireEvent.click(screen.getByRole('button', { name: 'Limpar' }));
        expect(onChange).toHaveBeenLastCalledWith([]);
    });

    it('seleciona todos os departamentos e desmarca todos ao clicar novamente', () => {
        const onChange = vi.fn();
        const allIds = departments.map((department) => department.id);
        const { rerender } = render(
            <DepartmentMultiSelect departments={departments} selectedIds={[]} onChange={onChange} />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Todos os departamentos' }));
        const selectAll = screen.getByRole('checkbox', { name: 'Selecionar todos' });
        expect(selectAll).not.toBeChecked();

        fireEvent.click(selectAll);
        expect(onChange).toHaveBeenLastCalledWith(allIds);

        rerender(
            <DepartmentMultiSelect
                departments={departments}
                selectedIds={allIds}
                onChange={onChange}
            />,
        );
        expect(screen.getByRole('checkbox', { name: 'Selecionar todos' })).toBeChecked();

        fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos' }));
        expect(onChange).toHaveBeenLastCalledWith([]);
    });

    it('não abre a lista quando o componente está desabilitado', () => {
        const onChange = vi.fn();
        render(
            <DepartmentMultiSelect
                departments={departments}
                selectedIds={[]}
                onChange={onChange}
                disabled
            />,
        );

        const trigger = screen.getByRole('button', { name: 'Todos os departamentos' });
        expect(trigger).toBeDisabled();
        fireEvent.click(trigger);
        expect(
            screen.queryByRole('checkbox', { name: 'Selecionar todos' }),
        ).not.toBeInTheDocument();
        expect(onChange).not.toHaveBeenCalled();
    });
});
