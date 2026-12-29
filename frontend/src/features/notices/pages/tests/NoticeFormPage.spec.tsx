import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiNotice, NoticeAudienceOptions } from '../../types';
import { NoticeFormPage } from '../NoticeFormPage';

const mocks = vi.hoisted(() => ({
    useMyPermissions: vi.fn(),
    useCreateNotice: vi.fn(),
    useUpdateNotice: vi.fn(),
    useNoticeDetail: vi.fn(),
    useNoticeAudienceOptions: vi.fn(),
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: mocks.useMyPermissions,
}));

vi.mock('../../api/noticesQueries', () => ({
    useCreateNotice: mocks.useCreateNotice,
    useUpdateNotice: mocks.useUpdateNotice,
    useNoticeDetail: mocks.useNoticeDetail,
    useNoticeAudienceOptions: mocks.useNoticeAudienceOptions,
}));

const OPTIONS: NoticeAudienceOptions = {
    departments: [
        { id: 'd1', name: 'Recepção' },
        { id: 'd2', name: 'Financeiro' },
    ],
    users: [
        { id: 'u1', name: 'Maria Oliveira', email: 'maria@teste.local' },
        { id: 'u2', name: 'João Silva', email: 'joao@teste.local' },
    ],
};

const EXISTING_NOTICE: ApiNotice = {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Aviso existente',
    message: 'Mensagem existente',
    audienceType: 'all',
    isBlocking: false,
    isActive: true,
    expiresAt: null,
    createdById: 'u-admin',
    updatedById: null,
    createdAt: '2026-12-29T12:00:00.000Z',
    updatedAt: '2026-12-29T12:00:00.000Z',
    audience: { departments: [], users: [] },
    viewsCount: 0,
};

function renderPage(initialEntry = '/app/avisos/novo') {
    return render(
        <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
                <Route path="/app/avisos" element={<div>lista de avisos</div>} />
                <Route path="/app/avisos/novo" element={<NoticeFormPage />} />
                <Route path="/app/avisos/:noticeId/editar" element={<NoticeFormPage />} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('[INTEGRATION TEST]: NoticeFormPage', () => {
    let createNotice: ReturnType<typeof vi.fn>;
    let updateNotice: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.clearAllMocks();
        createNotice = vi.fn().mockResolvedValue({ ...EXISTING_NOTICE, id: 'novo' });
        updateNotice = vi.fn().mockResolvedValue(EXISTING_NOTICE);
        mocks.useMyPermissions.mockReturnValue({
            isLoading: false,
            can: (code: string) => code === 'notices:show' || code === 'notices:manage',
        });
        mocks.useCreateNotice.mockReturnValue({ mutateAsync: createNotice, isPending: false });
        mocks.useUpdateNotice.mockReturnValue({ mutateAsync: updateNotice, isPending: false });
        mocks.useNoticeDetail.mockReturnValue({
            data: undefined,
            isLoading: false,
            isError: false,
            error: null,
        });
        mocks.useNoticeAudienceOptions.mockReturnValue({
            data: OPTIONS,
            isLoading: false,
            isError: false,
            error: null,
            refetch: vi.fn(),
        });
    });

    it('valida campos obrigatórios e seleção de público antes de criar o aviso', async () => {
        renderPage();

        fireEvent.click(screen.getByRole('button', { name: 'Criar aviso' }));
        expect(
            await screen.findByText('O título do aviso deve ter no mínimo 2 caracteres.'),
        ).toBeInTheDocument();
        expect(screen.getByText('A mensagem do aviso é obrigatória.')).toBeInTheDocument();
        expect(createNotice).not.toHaveBeenCalled();

        fireEvent.change(screen.getByRole('textbox', { name: /Título do aviso/ }), {
            target: { value: '  Reunião geral  ' },
        });
        fireEvent.change(screen.getByRole('textbox', { name: /^Mensagem/ }), {
            target: { value: 'Amanhã às 9h no auditório.' },
        });
        fireEvent.click(screen.getByRole('radio', { name: /Usuários específicos/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Criar aviso' }));

        expect(await screen.findByText('Selecione ao menos um usuário.')).toBeInTheDocument();
        expect(createNotice).not.toHaveBeenCalled();

        fireEvent.click(screen.getByLabelText(/Maria Oliveira/));
        fireEvent.change(screen.getByLabelText(/Expira em/), {
            target: { value: '2099-01-02T10:30' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Criar aviso' }));

        await waitFor(() =>
            expect(createNotice).toHaveBeenCalledWith({
                title: 'Reunião geral',
                message: 'Amanhã às 9h no auditório.',
                audienceType: 'users',
                userIds: ['u1'],
                isBlocking: false,
                isActive: true,
                expiresAt: new Date('2099-01-02T10:30').toISOString(),
            }),
        );
        expect(await screen.findByText('lista de avisos')).toBeInTheDocument();
    });

    it('carrega aviso existente e envia atualização com bloqueio e público por departamento', async () => {
        mocks.useNoticeDetail.mockReturnValue({
            data: EXISTING_NOTICE,
            isLoading: false,
            isError: false,
            error: null,
        });
        renderPage(`/app/avisos/${EXISTING_NOTICE.id}/editar`);

        expect(screen.getByRole('textbox', { name: /Título do aviso/ })).toHaveValue(
            'Aviso existente',
        );
        expect(screen.getByRole('textbox', { name: /^Mensagem/ })).toHaveValue(
            'Mensagem existente',
        );

        fireEvent.click(screen.getByRole('switch', { name: 'Aviso bloqueante' }));
        fireEvent.click(screen.getByRole('radio', { name: /Departamentos específicos/ }));
        fireEvent.click(screen.getByLabelText('Financeiro'));
        fireEvent.click(screen.getByRole('switch', { name: 'Aviso ativo' }));
        fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

        await waitFor(() =>
            expect(updateNotice).toHaveBeenCalledWith({
                id: EXISTING_NOTICE.id,
                payload: {
                    title: 'Aviso existente',
                    message: 'Mensagem existente',
                    audienceType: 'departments',
                    departmentIds: ['d2'],
                    isBlocking: true,
                    isActive: false,
                    expiresAt: null,
                },
            }),
        );
        expect(await screen.findByText('lista de avisos')).toBeInTheDocument();
    });

    it('bloqueia o formulário sem as permissões necessárias', () => {
        mocks.useMyPermissions.mockReturnValue({
            isLoading: false,
            can: (code: string) => code === 'notices:show',
        });
        renderPage();

        expect(screen.getByText('Acesso restrito')).toBeInTheDocument();
        expect(
            screen.getByText(
                'Você precisa das permissões notices:show e notices:manage para criar novos avisos.',
            ),
        ).toBeInTheDocument();
    });
});
