import { useAppStore } from '@/shared/stores/appStore';
import { openSafeBlobInNewTab } from '@/shared/utils/openSafeBlob';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchUploadBlob, uploadCouncilDocumentFile } from '../../api/uploadsApi';
import type { UploadSummary } from '../../schemas/uploadSchemas';
import { ProfessionalCouncilDocumentUploadControl } from '../ProfessionalCouncilDocumentUploadControl';

vi.mock('../../api/uploadsApi', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../api/uploadsApi')>();
    return {
        ...actual,
        uploadCouncilDocumentFile: vi.fn(),
        fetchUploadBlob: vi.fn(),
    };
});

vi.mock('@/shared/utils/openSafeBlob', () => ({
    openSafeBlobInNewTab: vi.fn(),
}));

const uploadCouncilDocumentFileMock = vi.mocked(uploadCouncilDocumentFile);
const fetchUploadBlobMock = vi.mocked(fetchUploadBlob);
const openSafeBlobInNewTabMock = vi.mocked(openSafeBlobInNewTab);

const UPLOAD_SUMMARY: UploadSummary = {
    id: '11111111-1111-4111-8111-111111111111',
    purpose: 'professional_council_document',
    status: 'ready',
    originalFilename: 'carteira.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    contentUrl: '/api/uploads/11111111-1111-4111-8111-111111111111/content',
    expiresAt: null,
    claimedAt: null,
    createdAt: '2026-01-01T12:00:00.000Z',
};

function makePdfFile(name = 'carteira.pdf'): File {
    return new File([new Uint8Array(1024)], name, { type: 'application/pdf' });
}

function getFileInput(container: HTMLElement): HTMLInputElement {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) {
        throw new Error('Input de arquivo não encontrado.');
    }
    return input;
}

function renderControl(
    overrides: Partial<{
        documentUrl: string | null;
        documentName: string | null;
        canEdit: boolean;
        disabled: boolean;
        onUploadComplete: (upload: UploadSummary) => Promise<string | null | void>;
        onRemove: () => Promise<void>;
    }> = {},
) {
    const props = {
        documentUrl: null as string | null,
        documentName: null as string | null,
        canEdit: true,
        disabled: false,
        onUploadComplete: vi.fn().mockResolvedValue('/api/uploads/novo/content'),
        onRemove: vi.fn().mockResolvedValue(undefined),
        ...overrides,
    };
    const result = render(<ProfessionalCouncilDocumentUploadControl {...props} />);
    return { ...result, props };
}

describe('[INTEGRATION TEST]: controle de upload do documento do conselho', () => {
    beforeEach(() => {
        useAppStore.setState({ toasts: [] });
        uploadCouncilDocumentFileMock.mockReset();
        fetchUploadBlobMock.mockReset();
        openSafeBlobInNewTabMock.mockReset();
    });

    afterEach(() => {
        useAppStore.setState({ toasts: [] });
        vi.restoreAllMocks();
    });

    it('exibe estado sem documento e abre o seletor de arquivo', async () => {
        const user = userEvent.setup();
        const { container } = renderControl();

        expect(screen.getByText('Nenhum documento anexado.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Enviar documento' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Visualizar' })).not.toBeInTheDocument();

        const input = getFileInput(container);
        const clickSpy = vi.spyOn(input, 'click');
        await user.click(screen.getByRole('button', { name: 'Enviar documento' }));
        expect(clickSpy).toHaveBeenCalledTimes(1);
    });

    it('rejeita arquivo inválido com alerta inline e toast', async () => {
        const { container } = renderControl();

        fireEvent.change(getFileInput(container), {
            target: { files: [new File(['texto'], 'documento.txt', { type: 'text/plain' })] },
        });

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Formato inválido. Selecione um arquivo PDF ou uma imagem JPEG, PNG ou WebP.',
        );
        expect(uploadCouncilDocumentFileMock).not.toHaveBeenCalled();
        expect(useAppStore.getState().toasts).toEqual([
            expect.objectContaining({
                variant: 'error',
                title: 'Arquivo inválido',
            }),
        ]);
    });

    it('envia o arquivo válido, chama callback e exibe nome e ações', async () => {
        uploadCouncilDocumentFileMock.mockResolvedValue(UPLOAD_SUMMARY);
        const onUploadComplete = vi.fn().mockResolvedValue(UPLOAD_SUMMARY.contentUrl);
        const { container, rerender, props } = renderControl({ onUploadComplete });

        fireEvent.change(getFileInput(container), { target: { files: [makePdfFile()] } });

        await waitFor(() => {
            expect(onUploadComplete).toHaveBeenCalledWith(UPLOAD_SUMMARY);
        });
        expect(uploadCouncilDocumentFileMock).toHaveBeenCalledWith(
            expect.any(File),
            expect.any(AbortSignal),
        );
        expect(useAppStore.getState().toasts).toEqual([
            expect.objectContaining({
                variant: 'success',
                title: 'Documento enviado',
            }),
        ]);

        rerender(
            <ProfessionalCouncilDocumentUploadControl
                {...props}
                documentUrl={UPLOAD_SUMMARY.contentUrl}
            />,
        );
        expect(screen.getByText('carteira.pdf')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Visualizar' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Alterar documento' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Remover' })).toBeInTheDocument();
    });

    it('exibe erro inline e toast quando o upload falha', async () => {
        uploadCouncilDocumentFileMock.mockRejectedValue(new Error('Arquivo corrompido.'));
        const { container } = renderControl();

        fireEvent.change(getFileInput(container), { target: { files: [makePdfFile()] } });

        expect(await screen.findByRole('alert')).toHaveTextContent('Arquivo corrompido.');
        expect(useAppStore.getState().toasts[0]).toMatchObject({
            variant: 'error',
            title: 'Falha ao enviar documento',
            description: 'Arquivo corrompido.',
        });
    });

    it('confirma a remoção do documento e chama o callback', async () => {
        const user = userEvent.setup();
        const onRemove = vi.fn().mockResolvedValue(undefined);
        renderControl({ documentUrl: '/api/uploads/atual/content', onRemove });

        await user.click(screen.getByRole('button', { name: 'Remover' }));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('Remover documento?')).toBeInTheDocument();

        await user.click(within(dialog).getByRole('button', { name: 'Remover documento' }));

        await waitFor(() => {
            expect(onRemove).toHaveBeenCalledTimes(1);
        });
        expect(useAppStore.getState().toasts).toEqual([
            expect.objectContaining({
                variant: 'info',
                title: 'Documento removido',
            }),
        ]);
    });

    it('cancela a remoção sem chamar o callback', async () => {
        const user = userEvent.setup();
        const onRemove = vi.fn().mockResolvedValue(undefined);
        renderControl({ documentUrl: '/api/uploads/atual/content', onRemove });

        await user.click(screen.getByRole('button', { name: 'Remover' }));
        const dialog = await screen.findByRole('dialog');
        await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

        expect(onRemove).not.toHaveBeenCalled();
    });

    it('visualiza o documento baixando o blob e abrindo em nova aba', async () => {
        const user = userEvent.setup();
        const blob = new Blob(['pdf'], { type: 'application/pdf' });
        fetchUploadBlobMock.mockResolvedValue(blob);
        const fakeWindow = { closed: false } as unknown as Window;
        const openSpy = vi.spyOn(window, 'open').mockReturnValue(fakeWindow);
        renderControl({
            documentUrl: '/api/uploads/atual/content',
            documentName: 'carteira.pdf',
        });

        await user.click(screen.getByRole('button', { name: 'Visualizar' }));

        await waitFor(() => {
            expect(fetchUploadBlobMock).toHaveBeenCalledWith('/api/uploads/atual/content');
            expect(openSafeBlobInNewTabMock).toHaveBeenCalledWith(
                blob,
                'carteira.pdf',
                fakeWindow,
            );
        });
        expect(openSpy).toHaveBeenCalledWith('', '_blank');
    });

    it('em modo somente leitura permite visualizar mas não exibe upload/remoção', () => {
        renderControl({
            documentUrl: '/api/uploads/atual/content',
            canEdit: false,
        });

        expect(screen.getByRole('button', { name: 'Visualizar' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Alterar documento' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();
    });
});
