import type { ApiPermission } from '@/features/permissions/types';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PermissionTemplateApplyModal } from '../PermissionTemplateApplyModal';

const mocks = vi.hoisted(() => ({
    templates: vi.fn(),
    detail: vi.fn(),
}));

vi.mock('@/features/permissions/api/permissionsQueries', () => ({
    usePermissionTemplates: mocks.templates,
    usePermissionTemplateDetail: mocks.detail,
}));

const usersShow: ApiPermission = {
    id: 'perm-users-show',
    code: 'users:show',
    description: 'Ver usuários',
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
};
const financialShow: ApiPermission = {
    id: 'perm-financial-show',
    code: 'financial:show',
    description: 'Ver financeiro',
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
};

const templatesData = {
    templates: [
        {
            id: 'tpl-1',
            name: 'Recepção',
            description: 'Modelo da recepção',
            permissionCount: 2,
            createdAt: '2026-01-01T10:00:00.000Z',
            updatedAt: '2026-01-01T10:00:00.000Z',
        },
    ],
    meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
};

const templateDetail = {
    id: 'tpl-1',
    name: 'Recepção',
    description: 'Modelo da recepção',
    permissions: [usersShow, financialShow],
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
};

function queryResult(data: unknown) {
    return {
        data,
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
    };
}

describe('[INTEGRATION TEST]: Modal de aplicar modelo de permissões', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.templates.mockReturnValue(queryResult(templatesData));
        mocks.detail.mockImplementation((id?: string) =>
            id ? queryResult(templateDetail) : queryResult(undefined),
        );
    });

    it('mostra o modelo, informa permissões ignoradas e aplica apenas as concedíveis', async () => {
        const onApply = vi.fn();
        const onClose = vi.fn();
        render(
            <PermissionTemplateApplyModal
                open
                mode="department"
                canManagePermission={(code) => code === 'users:show'}
                onApply={onApply}
                onClose={onClose}
            />,
        );

        expect(
            screen.getByText(/As permissões atualmente selecionadas no departamento serão substituídas/),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Recepção/ }));

        await waitFor(() => expect(screen.getByText('users:show')).toBeInTheDocument());
        expect(screen.queryByText('financial:show')).not.toBeInTheDocument();
        expect(screen.getByText(/1 aplicável/)).toBeInTheDocument();
        expect(screen.getByText(/1 ignorada por falta de permissão/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Aplicar modelo' }));

        expect(onApply).toHaveBeenCalledWith([usersShow]);
        expect(onClose).toHaveBeenCalled();
    });

    it('avisa no modo usuário que permissões diretas serão substituídas e conflitos removidos', () => {
        render(
            <PermissionTemplateApplyModal
                open
                mode="user"
                canManagePermission={() => true}
                onApply={vi.fn()}
                onClose={vi.fn()}
            />,
        );

        expect(
            screen.getByText(/As permissões diretas atuais serão substituídas pelo modelo/),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Aplicar modelo' })).toBeDisabled();
    });
});
