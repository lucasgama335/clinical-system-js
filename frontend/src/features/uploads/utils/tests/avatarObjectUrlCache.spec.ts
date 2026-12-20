import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    clearAvatarObjectUrlCache,
    evictAvatarObjectUrl,
    getCachedAvatarObjectUrl,
    getOrFetchAvatarObjectUrl,
    isProtectedUploadUrl,
    type AvatarFetchErrorMeta,
} from '../avatarObjectUrlCache';

const createObjectURL = vi.fn();
const revokeObjectURL = vi.fn();
let objectUrlCounter = 0;

function imageBlob() {
    return new Blob(['imagem'], { type: 'image/png' });
}

function classifyByMeta(error: unknown): AvatarFetchErrorMeta {
    return (error as { meta?: AvatarFetchErrorMeta }).meta ?? {};
}

function errorWithMeta(meta: AvatarFetchErrorMeta): Error & { meta: AvatarFetchErrorMeta } {
    return Object.assign(new Error('falha'), { meta });
}

describe('[UNIT TEST]: cache de object URLs de avatares', () => {
    beforeEach(() => {
        objectUrlCounter = 0;
        createObjectURL.mockImplementation(() => {
            objectUrlCounter += 1;
            return `blob:avatar-${objectUrlCounter}`;
        });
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
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));
    });

    afterEach(() => {
        clearAvatarObjectUrlCache();
        vi.useRealTimers();
    });

    it('identifica URLs protegidas de upload', () => {
        expect(isProtectedUploadUrl('/api/uploads/u1/content')).toBe(true);
        expect(isProtectedUploadUrl('  /uploads/u1/content  ')).toBe(true);
        expect(isProtectedUploadUrl('/api/uploads/u1/content')).toBe(true);
        expect(isProtectedUploadUrl('blob:http://localhost/abc')).toBe(false);
        expect(isProtectedUploadUrl('data:image/png;base64,abc')).toBe(false);
        expect(isProtectedUploadUrl('https://cdn.exemplo.com/foto.png')).toBe(false);
        expect(isProtectedUploadUrl('/api/users/me')).toBe(false);
        expect(isProtectedUploadUrl('')).toBe(false);
        expect(isProtectedUploadUrl(null)).toBe(false);
        expect(isProtectedUploadUrl('   ')).toBe(false);
    });

    it('busca a imagem uma vez e reutiliza o object URL em cache', async () => {
        const fetcher = vi.fn().mockResolvedValue(imageBlob());

        const first = await getOrFetchAvatarObjectUrl('/api/uploads/a/content', fetcher);
        const second = await getOrFetchAvatarObjectUrl('/api/uploads/a/content', fetcher);

        expect(first).toBe('blob:avatar-1');
        expect(second).toBe('blob:avatar-1');
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(getCachedAvatarObjectUrl('/api/uploads/a/content')).toBe('blob:avatar-1');
    });

    it('deduplica requisições concorrentes para a mesma URL', async () => {
        let resolveFetch: ((blob: Blob) => void) | undefined;
        const fetcher = vi.fn(
            () =>
                new Promise<Blob>((resolve) => {
                    resolveFetch = resolve;
                }),
        );

        const first = getOrFetchAvatarObjectUrl('/api/uploads/b/content', fetcher);
        const second = getOrFetchAvatarObjectUrl('/api/uploads/b/content', fetcher);
        expect(fetcher).toHaveBeenCalledTimes(1);

        resolveFetch?.(imageBlob());
        await expect(Promise.all([first, second])).resolves.toEqual([
            'blob:avatar-1',
            'blob:avatar-1',
        ]);
    });

    it('rejeita blobs vazios ou que não são imagem e aplica cache negativo curto', async () => {
        const emptyFetcher = vi
            .fn()
            .mockResolvedValueOnce(new Blob([], { type: 'image/png' }))
            .mockResolvedValueOnce(imageBlob());

        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/empty/content', emptyFetcher),
        ).resolves.toBeNull();
        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/empty/content', emptyFetcher),
        ).resolves.toBeNull();
        expect(emptyFetcher).toHaveBeenCalledTimes(1);
        expect(createObjectURL).not.toHaveBeenCalled();

        vi.advanceTimersByTime(10_000);
        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/empty/content', emptyFetcher),
        ).resolves.toBe('blob:avatar-1');
        expect(emptyFetcher).toHaveBeenCalledTimes(2);

        const nonImageFetcher = vi
            .fn()
            .mockResolvedValueOnce(new Blob(['texto'], { type: 'text/plain' }))
            .mockResolvedValueOnce(imageBlob());
        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/text/content', nonImageFetcher),
        ).resolves.toBeNull();
        expect(nonImageFetcher).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(10_000);
        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/text/content', nonImageFetcher),
        ).resolves.toBe('blob:avatar-2');
        expect(nonImageFetcher).toHaveBeenCalledTimes(2);
    });

    it('não guarda em cache negativo erros 401 para permitir nova tentativa', async () => {
        const fetcher = vi
            .fn()
            .mockRejectedValueOnce(errorWithMeta({ status: 401 }))
            .mockResolvedValueOnce(imageBlob());

        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/unauth/content', fetcher, classifyByMeta),
        ).resolves.toBeNull();
        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/unauth/content', fetcher, classifyByMeta),
        ).resolves.toBe('blob:avatar-1');
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it('aplica cache negativo de 60s para 403 e 404', async () => {
        const forbiddenFetcher = vi.fn().mockRejectedValue(errorWithMeta({ status: 403 }));
        await expect(
            getOrFetchAvatarObjectUrl(
                '/api/uploads/forbidden/content',
                forbiddenFetcher,
                classifyByMeta,
            ),
        ).resolves.toBeNull();
        expect(forbiddenFetcher).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(59_999);
        await expect(
            getOrFetchAvatarObjectUrl(
                '/api/uploads/forbidden/content',
                forbiddenFetcher,
                classifyByMeta,
            ),
        ).resolves.toBeNull();
        expect(forbiddenFetcher).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(1);
        forbiddenFetcher.mockResolvedValueOnce(imageBlob());
        await expect(
            getOrFetchAvatarObjectUrl(
                '/api/uploads/forbidden/content',
                forbiddenFetcher,
                classifyByMeta,
            ),
        ).resolves.toBe('blob:avatar-1');

        const notFoundFetcher = vi.fn().mockRejectedValue(errorWithMeta({ status: 404 }));
        await expect(
            getOrFetchAvatarObjectUrl(
                '/api/uploads/notfound/content',
                notFoundFetcher,
                classifyByMeta,
            ),
        ).resolves.toBeNull();
        vi.advanceTimersByTime(59_000);
        await getOrFetchAvatarObjectUrl(
            '/api/uploads/notfound/content',
            notFoundFetcher,
            classifyByMeta,
        );
        expect(notFoundFetcher).toHaveBeenCalledTimes(1);
    });

    it('respeita retryAfterMs e usa fallback transitório para erros desconhecidos', async () => {
        const rateLimitedFetcher = vi
            .fn()
            .mockRejectedValue(errorWithMeta({ status: 429, retryAfterMs: 5_000 }));
        await expect(
            getOrFetchAvatarObjectUrl(
                '/api/uploads/rate/content',
                rateLimitedFetcher,
                classifyByMeta,
            ),
        ).resolves.toBeNull();
        vi.advanceTimersByTime(4_999);
        await getOrFetchAvatarObjectUrl(
            '/api/uploads/rate/content',
            rateLimitedFetcher,
            classifyByMeta,
        );
        expect(rateLimitedFetcher).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        rateLimitedFetcher.mockResolvedValueOnce(imageBlob());
        await expect(
            getOrFetchAvatarObjectUrl(
                '/api/uploads/rate/content',
                rateLimitedFetcher,
                classifyByMeta,
            ),
        ).resolves.toBe('blob:avatar-1');

        const unknownFetcher = vi.fn().mockRejectedValue(new Error('rede'));
        await getOrFetchAvatarObjectUrl(
            '/api/uploads/unknown/content',
            unknownFetcher,
            classifyByMeta,
        );
        vi.advanceTimersByTime(10_000);
        unknownFetcher.mockResolvedValueOnce(imageBlob());
        await expect(
            getOrFetchAvatarObjectUrl(
                '/api/uploads/unknown/content',
                unknownFetcher,
                classifyByMeta,
            ),
        ).resolves.toBe('blob:avatar-2');
        expect(unknownFetcher).toHaveBeenCalledTimes(2);
    });

    it('descarta respostas em voo quando o cache é limpo', async () => {
        let resolveFetch: ((blob: Blob) => void) | undefined;
        const fetcher = vi.fn(
            () =>
                new Promise<Blob>((resolve) => {
                    resolveFetch = resolve;
                }),
        );

        const pending = getOrFetchAvatarObjectUrl('/api/uploads/slow/content', fetcher);
        clearAvatarObjectUrlCache();
        resolveFetch?.(imageBlob());

        await expect(pending).resolves.toBeNull();
        expect(createObjectURL).not.toHaveBeenCalled();
        expect(getCachedAvatarObjectUrl('/api/uploads/slow/content')).toBeNull();
    });

    it('evita manter mais de 150 avatares e revoga os mais antigos', async () => {
        const fetcher = vi.fn().mockImplementation(async () => imageBlob());

        for (let index = 0; index < 151; index += 1) {
            await getOrFetchAvatarObjectUrl(`/api/uploads/${index}/content`, fetcher);
        }

        expect(getCachedAvatarObjectUrl('/api/uploads/0/content')).toBeNull();
        expect(getCachedAvatarObjectUrl('/api/uploads/150/content')).toBe('blob:avatar-151');
        expect(revokeObjectURL).not.toHaveBeenCalled();

        vi.advanceTimersByTime(10_000);
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:avatar-1');
    });

    it('remove do cache e agenda a revogação do object URL ao remover avatar', async () => {
        await getOrFetchAvatarObjectUrl('/api/uploads/evict/content', async () => imageBlob());
        expect(getCachedAvatarObjectUrl('/api/uploads/evict/content')).toBe('blob:avatar-1');

        evictAvatarObjectUrl('/api/uploads/evict/content');
        expect(getCachedAvatarObjectUrl('/api/uploads/evict/content')).toBeNull();
        expect(revokeObjectURL).not.toHaveBeenCalled();

        vi.advanceTimersByTime(10_000);
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:avatar-1');
    });

    it('revoga imediatamente quando a remoção não é atrasada e ignora URLs ausentes', async () => {
        await getOrFetchAvatarObjectUrl('/api/uploads/now/content', async () => imageBlob());

        evictAvatarObjectUrl('/api/uploads/now/content', false);
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:avatar-1');

        evictAvatarObjectUrl('/api/uploads/inexistente/content');
        evictAvatarObjectUrl(null);
        evictAvatarObjectUrl(undefined);
        expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    });

    it('limpa todos os cache e revoga URLs pendentes ao encerrar a sessão', async () => {
        await getOrFetchAvatarObjectUrl('/api/uploads/one/content', async () => imageBlob());
        await getOrFetchAvatarObjectUrl('/api/uploads/two/content', async () => imageBlob());
        evictAvatarObjectUrl('/api/uploads/one/content');

        clearAvatarObjectUrlCache();
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:avatar-1');
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:avatar-2');
        expect(getCachedAvatarObjectUrl('/api/uploads/two/content')).toBeNull();

        vi.advanceTimersByTime(10_000);
        expect(revokeObjectURL).toHaveBeenCalledTimes(2);
    });

    it('permite tentar novamente após limpar cache negativo com evict', async () => {
        const fetcher = vi.fn().mockRejectedValueOnce(errorWithMeta({ status: 500 }));
        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/retry/content', fetcher),
        ).resolves.toBeNull();

        evictAvatarObjectUrl('/api/uploads/retry/content');
        fetcher.mockResolvedValueOnce(imageBlob());
        await expect(
            getOrFetchAvatarObjectUrl('/api/uploads/retry/content', fetcher),
        ).resolves.toBe('blob:avatar-1');
        expect(fetcher).toHaveBeenCalledTimes(2);
    });
});
