import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BudgetActionsMenu } from '../PatientBudgetsTab';

describe('[UNIT TEST]: Menu de ações do orçamento', () => {
    it('abre em portal, executa a ação escolhida e fecha ao pressionar Escape', () => {
        const onApprove = vi.fn();
        const onDelete = vi.fn();
        render(
            <BudgetActionsMenu
                budgetNumber={7}
                disabled={false}
                busy={false}
                actions={[
                    { key: 'approve', label: 'Aprovar', icon: <span aria-hidden="true">✓</span>, onClick: onApprove },
                    { key: 'delete', label: 'Excluir', icon: <span aria-hidden="true">×</span>, onClick: onDelete, tone: 'danger' },
                ]}
            />,
        );

        const trigger = screen.getByRole('button', { name: 'Ações do orçamento nº 7' });
        fireEvent.click(trigger);
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('menu', { name: 'Ações do orçamento nº 7' })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Aprovar' })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Excluir' })).toHaveClass('text-red-600');

        fireEvent.click(screen.getByRole('menuitem', { name: 'Aprovar' }));
        expect(onApprove).toHaveBeenCalledOnce();
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();

        fireEvent.click(trigger);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });
});
