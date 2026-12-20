import { useAppStore } from '@/shared/stores/appStore';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveAvatarObjectUrl, uploadAvatarFile } from '../../api/uploadsApi';
import type { UploadSummary } from '../../schemas/uploadSchemas';
import { AvatarUploadControl } from '../AvatarUploadControl';

vi.mock('../../api/uploadsApi', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../api/uploadsApi')>();
    return {
        ...actual,
        uploadAvatarFile: vi.fn(),
        resolveAvatarObjectUrl: vi.fn(),
    };
});

const uploadAvatarFileMock = vi.mocked(uploadAvatarFile);
const resolveAvatarObjectUrlMock = vi.mocked(resolveAvatarObjectUrl);

const createObjectURL = vi.fn(() => 'blob:preview-1');
const revokeObjectURL = vi.fn();

function makeImageFile(name = 'foto.png', type = 'image/png', size = 1024): File {
    return new File([new Uint8Array(size)], name, { type });
}

function getFileInput(container: HTMLElement): HTMLInputElement {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) {
        throw new Error('Input de arquivo não encontrado.');
    }
    return input;
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function renderControl(
    overrides: Partial<{
        name: string;
        avatarUrl: string | null;
        purpose: 'user_avatar' | 'patient_avatar';
        variant: 'default' | 'compact' | 'minimal';
        disabled: boolean;
        onUploadComplete: (uploadId: string) => Promise<string | null | void>;
        onRemoveAvatar: () => Promise<void>;
        children: ReactNode;
    }> = {},
) {
    const props = {
        name: 'Ana Souza',
        avatarUrl: null as string | null,
        purpose: 'user_avatar' as const,
        onUploadComplete: vi.fn().mockResolvedValue(null),
        onRemoveAvatar: vi.fn().mockResolvedValue(undefined),
        ...overrides,
    };
    const result = render(<AvatarUploadControl {...props} />);
    return { ...result, props };
}

describe('[INTEGRATION TEST]: controle de upload de avatar', () => {
    beforeEach(() => {
        useAppStore.setState({ toasts: [] });
        uploadAvatarFileMock.mockReset();
        resolveAvatarObjectUrlMock.mockReset();
        resolveAvatarObjectUrlMock.mockResolvedValue('blob:resolved');
        createObjectURL.mockClear();
        revokeObjectURL.mockClear();
        Object.defineProperty(URL, 'createObjectURL', {
            configurable: true,
            writable: true,
            value: createObjectURL,
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
            configurable: true,
            writable: true,
            value: revokeObjectURL,
        });
    });

    afterEach(() => {
        useAppStore.setState({ toasts: [] });
    });

    it('exibe estado sem avatar e abre o seletor ao clicar em adicionar', async () => {
        const user = userEvent.setup();
        const { container } = renderControl();

        expect(screen.getByRole('button', { name: 'Enviar foto' })).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Adicionar foto de Ana Souza' }),
        ).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();
        expect(screen.getByText('JPEG, PNG ou WebP até 5 MB.')).toBeInTheDocument();

        const input = getFileInput(container);
        const clickSpy = vi.spyOn(input, 'click');
        await user.click(screen.getByRole('button', { name: 'Enviar foto' }));
        expect(clickSpy).toHaveBeenCalledTimes(1);

        await user.click(screen.getByRole('button', { name: 'Adicionar foto de Ana Souza' }));
        expect(clickSpy).toHaveBeenCalledTimes(2);
    });

    it('rejeita arquivo inválido com alerta inline e toast de erro', async () => {
        const { container } = renderControl();

        fireEvent.change(getFileInput(container), {
            target: { files: [new File(['texto'], 'documento.txt', { type: 'text/plain' })] },
        });

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Formato inválido. Selecione uma imagem JPEG, PNG ou WebP.',
        );
        expect(uploadAvatarFileMock).not.toHaveBeenCalled();
        expect(useAppStore.getState().toasts).toEqual([
            expect.objectContaining({
                variant: 'error',
                title: 'Imagem inválida',
                description: 'Formato inválido. Selecione uma imagem JPEG, PNG ou WebP.',
            }),
        ]);
        expect(getFileInput(container).value).toBe('');
    });

    it('ignora seleção sem arquivo', () => {
        const { container } = renderControl();
        fireEvent.change(getFileInput(container), { target: { files: [] } });
        expect(uploadAvatarFileMock).not.toHaveBeenCalled();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('envia a imagem, mostra preview e toast de sucesso ao concluir', async () => {
        const pending = deferred<UploadSummary>();
        uploadAvatarFileMock.mockReturnValue(pending.promise);
        const onUploadComplete = vi.fn().mockResolvedValue('/api/uploads/u1/content');
        const { container } = renderControl({ onUploadComplete });
        const file = makeImageFile();

        fireEvent.change(getFileInput(container), { target: { files: [file] } });

        expect(createObjectURL).toHaveBeenCalledWith(file);
        expect(uploadAvatarFileMock).toHaveBeenCalledWith({
            file,
            purpose: 'user_avatar',
            signal: expect.any(AbortSignal),
        });
        await waitFor(() => {
            expect(screen.getByRole('status')).toHaveTextContent('Enviando foto...');
        });
        const submitButton = screen.getByRole('button', { name: /Enviar foto|Alterar foto/ });
        expect(submitButton).toBeDisabled();

        await act(async () => {
            pending.resolve({ id: 'upload-1' } as UploadSummary);
        });

        await waitFor(() => {
            expect(onUploadComplete).toHaveBeenCalledWith('upload-1');
            expect(resolveAvatarObjectUrlMock).toHaveBeenCalledWith('/api/uploads/u1/content');
        });
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
        await waitFor(() => {
            expect(screen.queryByRole('status')).not.toBeInTheDocument();
        });
        expect(useAppStore.getState().toasts).toEqual([
            expect.objectContaining({
                variant: 'success',
                title: 'Foto atualizada',
                description: 'A foto de Ana Souza foi salva com sucesso.',
            }),
        ]);
    });

    it('não resolve URL quando o callback de conclusão não devolve endereço', async () => {
        uploadAvatarFileMock.mockResolvedValue({ id: 'upload-2' } as UploadSummary);
        const onUploadComplete = vi.fn().mockResolvedValue(undefined);
        const { container } = renderControl({
            purpose: 'patient_avatar',
            onUploadComplete,
        });

        fireEvent.change(getFileInput(container), { target: { files: [makeImageFile()] } });

        await waitFor(() => {
            expect(useAppStore.getState().toasts).toHaveLength(1);
        });
        expect(onUploadComplete).toHaveBeenCalledWith('upload-2');
        expect(resolveAvatarObjectUrlMock).not.toHaveBeenCalled();
    });

    it('exibe erro inline e toast quando o upload falha, limpando o preview', async () => {
        uploadAvatarFileMock.mockRejectedValue(new Error('Imagem corrompida.'));
        const { container } = renderControl();

        fireEvent.change(getFileInput(container), { target: { files: [makeImageFile()] } });

        expect(await screen.findByRole('alert')).toHaveTextContent('Imagem corrompida.');
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
        expect(useAppStore.getState().toasts[0]).toMatchObject({
            variant: 'error',
            title: 'Falha ao enviar foto',
            description: 'Imagem corrompida.',
        });
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('confirma a remoção do avatar e exibe toast informativo', async () => {
        const user = userEvent.setup();
        const onRemoveAvatar = vi.fn().mockResolvedValue(undefined);
        renderControl({ avatarUrl: '/api/uploads/atual/content', onRemoveAvatar });

        expect(
            screen.getByRole('button', { name: 'Alterar foto de Ana Souza' }),
        ).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Remover' }));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('Remover foto?')).toBeInTheDocument();

        await user.click(within(dialog).getByRole('button', { name: 'Remover foto' }));

        await waitFor(() => {
            expect(onRemoveAvatar).toHaveBeenCalledTimes(1);
        });
        expect(useAppStore.getState().toasts).toEqual([
            expect.objectContaining({
                variant: 'info',
                title: 'Foto removida',
                description:
                    'A foto de Ana Souza foi removida. As iniciais voltaram a ser exibidas.',
            }),
        ]);
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });

    it('cancela a remoção sem chamar o callback', async () => {
        const user = userEvent.setup();
        const onRemoveAvatar = vi.fn().mockResolvedValue(undefined);
        renderControl({ avatarUrl: 'https://cdn.exemplo.com/ana.png', onRemoveAvatar });

        await user.click(screen.getByRole('button', { name: 'Remover' }));
        const dialog = await screen.findByRole('dialog');
        await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

        expect(onRemoveAvatar).not.toHaveBeenCalled();
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });

    it('exibe erro e mantém o diálogo quando a remoção falha', async () => {
        const user = userEvent.setup();
        const error = {
            isAxiosError: true,
            response: {
                status: 400,
                data: { message: 'Não foi possível remover agora.' },
                headers: {},
            },
        };
        const onRemoveAvatar = vi.fn().mockRejectedValue(error);
        renderControl({ avatarUrl: '/api/uploads/atual/content', onRemoveAvatar });

        await user.click(screen.getByRole('button', { name: 'Remover' }));
        const dialog = await screen.findByRole('dialog');
        await user.click(within(dialog).getByRole('button', { name: 'Remover foto' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Não foi possível remover agora.',
        );
        expect(useAppStore.getState().toasts[0]).toMatchObject({
            variant: 'error',
            title: 'Falha ao remover foto',
            description: 'Não foi possível remover agora.',
        });
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('desabilita ações quando o controle está desabilitado', async () => {
        const user = userEvent.setup();
        const { container } = renderControl({
            avatarUrl: '/api/uploads/atual/content',
            disabled: true,
        });

        expect(screen.getByRole('button', { name: 'Alterar foto' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Remover' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Alterar foto de Ana Souza' })).toBeDisabled();
        const input = getFileInput(container);
        expect(input).toBeDisabled();
        const clickSpy = vi.spyOn(input, 'click');

        await user.click(screen.getByRole('button', { name: 'Alterar foto', hidden: false }));
        expect(clickSpy).not.toHaveBeenCalled();
    });

    it('renderiza a variante compacta com conteúdo extra e ações', async () => {
        const user = userEvent.setup();
        const onRemoveAvatar = vi.fn().mockResolvedValue(undefined);
        const { rerender } = renderControl({
            variant: 'compact',
            avatarUrl: null,
            onRemoveAvatar,
            children: <p>Conteúdo adicional</p>,
        });

        expect(screen.getByText('Conteúdo adicional')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Enviar foto' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();

        rerender(
            <AvatarUploadControl
                name="Ana Souza"
                avatarUrl="/api/uploads/ana/content"
                purpose="user_avatar"
                variant="compact"
                onUploadComplete={vi.fn()}
                onRemoveAvatar={onRemoveAvatar}
            />,
        );
        expect(screen.getByRole('button', { name: 'Alterar foto' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Remover' }));
        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    });

    it('na variante minimal exibe botão de remoção apenas com avatar e habilitado', () => {
        const { rerender } = render(
            <AvatarUploadControl
                name="Carla"
                avatarUrl={null}
                purpose="user_avatar"
                variant="minimal"
                onUploadComplete={vi.fn()}
                onRemoveAvatar={vi.fn()}
            />,
        );
        expect(
            screen.queryByRole('button', { name: 'Remover foto de Carla' }),
        ).not.toBeInTheDocument();

        rerender(
            <AvatarUploadControl
                name="Carla"
                avatarUrl="/api/uploads/carla/content"
                purpose="user_avatar"
                variant="minimal"
                onUploadComplete={vi.fn()}
                onRemoveAvatar={vi.fn()}
            />,
        );
        expect(screen.getByRole('button', { name: 'Remover foto de Carla' })).toBeInTheDocument();

        rerender(
            <AvatarUploadControl
                name="Carla"
                avatarUrl="/api/uploads/carla/content"
                purpose="user_avatar"
                variant="minimal"
                disabled
                onUploadComplete={vi.fn()}
                onRemoveAvatar={vi.fn()}
            />,
        );
        expect(
            screen.queryByRole('button', { name: 'Remover foto de Carla' }),
        ).not.toBeInTheDocument();
    });

    it('cancela o envio e revoga o preview ao desmontar durante o upload', async () => {
        const pending = deferred<UploadSummary>();
        let receivedSignal: AbortSignal | undefined;
        uploadAvatarFileMock.mockImplementation(({ signal }: { signal?: AbortSignal }) => {
            receivedSignal = signal;
            return pending.promise;
        });
        const { container, unmount } = renderControl();

        fireEvent.change(getFileInput(container), { target: { files: [makeImageFile()] } });
        await waitFor(() => {
            expect(uploadAvatarFileMock).toHaveBeenCalled();
        });
        expect(receivedSignal?.aborted).toBe(false);

        unmount();
        expect(receivedSignal?.aborted).toBe(true);
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');

        await act(async () => {
            pending.resolve({ id: 'upload-tarde' } as UploadSummary);
        });
        expect(useAppStore.getState().toasts).toHaveLength(0);
    });
});
