import { Avatar } from '@/shared/components/ui/Avatar';
import { useAuthStore } from '@/shared/stores/authStore';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveAvatarObjectUrl } from '../../../../features/uploads/api/uploadsApi';
import {
    clearAvatarObjectUrlCache,
    getOrFetchAvatarObjectUrl,
} from '../../../../features/uploads/utils/avatarObjectUrlCache';

vi.mock('@/features/uploads/api/uploadsApi', () => ({
    resolveAvatarObjectUrl: vi.fn(),
}));

const resolveAvatarMock = vi.mocked(resolveAvatarObjectUrl);
const createObjectURLMock = vi.fn(() => 'blob:avatar-u1');

describe('[INTEGRATION TEST]: Avatar com URLs protegidas', () => {
    beforeEach(() => {
        resolveAvatarMock.mockReset();
        createObjectURLMock.mockReset();
        createObjectURLMock.mockReturnValue('blob:avatar-u1');
        Object.defineProperty(URL, 'createObjectURL', {
            configurable: true,
            writable: true,
            value: createObjectURLMock,
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
            configurable: true,
            writable: true,
            value: vi.fn(),
        });
        useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
    });

    afterEach(() => {
        clearAvatarObjectUrlCache();
        useAuthStore.setState({ accessToken: null, status: 'loading' });
    });

    it('exibe iniciais quando o usuário não está autenticado', () => {
        useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });
        render(<Avatar name="Ana Souza" src="/api/uploads/u1/content" />);

        expect(screen.getByLabelText('Ana Souza')).toHaveTextContent('AS');
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
        expect(resolveAvatarMock).not.toHaveBeenCalled();
    });

    it('carrega e exibe a imagem protegida autenticada', async () => {
        resolveAvatarMock.mockImplementationOnce((url) =>
            getOrFetchAvatarObjectUrl(url, async () => new Blob(['imagem'], { type: 'image/png' })),
        );
        render(<Avatar name="Ana Souza" src="/api/uploads/u1/content" />);

        const img = await screen.findByRole('img', { name: 'Foto de Ana Souza' });
        expect(img).toHaveAttribute('src', 'blob:avatar-u1');
        expect(resolveAvatarMock).toHaveBeenCalledWith('/api/uploads/u1/content');
    });

    it('volta para iniciais quando o carregamento da imagem protegida falha', async () => {
        resolveAvatarMock.mockResolvedValue(null);
        render(<Avatar name="Bruno Lima" src="/uploads/b1/content" />);

        await waitFor(() => {
            expect(resolveAvatarMock).toHaveBeenCalled();
        });
        expect(screen.getByLabelText('Bruno Lima')).toHaveTextContent('BL');
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('exibe imagem pública diretamente e cai para iniciais em erro de carregamento', () => {
        render(<Avatar name="Carla Dias" src="https://cdn.exemplo.com/carla.png" />);

        const img = screen.getByRole('img', { name: 'Foto de Carla Dias' });
        expect(img).toHaveAttribute('src', 'https://cdn.exemplo.com/carla.png');

        fireEvent.error(img);
        expect(screen.getByLabelText('Carla Dias')).toHaveTextContent('CD');
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('trata src nulo como ausência de imagem', () => {
        render(<Avatar name="Davi Rocha" src={null} />);
        expect(screen.getByLabelText('Davi Rocha')).toHaveTextContent('DR');
    });
});
