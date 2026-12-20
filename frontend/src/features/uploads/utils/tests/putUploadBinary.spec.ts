import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UploadTarget } from '../../schemas/uploadSchemas';
import { putUploadBinary } from '../putUploadBinary';

const localTarget: UploadTarget = {
    strategy: 'local',
    uploadUrl: '/api/uploads/u1/binary',
    method: 'PUT',
    headers: { 'Content-Type': 'image/png' },
    expiresAt: '2026-01-01T12:00:00.000Z',
};

const s3Target: UploadTarget = {
    strategy: 's3',
    uploadUrl: 'https://bucket.s3.amazonaws.com/u1',
    method: 'PUT',
    headers: { 'Content-Type': 'image/png', 'x-amz-acl': 'private' },
    expiresAt: '2026-01-01T12:00:00.000Z',
};

function makeFile() {
    return new File(['conteudo'], 'foto.png', { type: 'image/png' });
}

describe('[UNIT TEST]: envio binário de upload', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('delega o envio local ao uploader informado', async () => {
        const file = makeFile();
        const controller = new AbortController();
        const localPut = vi.fn().mockResolvedValue(undefined);

        await putUploadBinary({
            target: localTarget,
            file,
            localPut,
            signal: controller.signal,
        });

        expect(localPut).toHaveBeenCalledWith(
            localTarget.uploadUrl,
            file,
            localTarget.headers,
            controller.signal,
        );
    });

    it('envia via fetch para destino S3 com as opções corretas', async () => {
        const file = makeFile();
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
        vi.stubGlobal('fetch', fetchMock);

        await putUploadBinary({ target: s3Target, file, localPut: vi.fn() });

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        expect(url).toBe(s3Target.uploadUrl);
        expect(init).toMatchObject({
            method: 'PUT',
            headers: s3Target.headers,
            body: file,
            credentials: 'omit',
            mode: 'cors',
        });
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('lança erro quando o armazenamento responde com falha', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));

        await expect(
            putUploadBinary({ target: s3Target, file: makeFile(), localPut: vi.fn() }),
        ).rejects.toThrow('Falha no envio da imagem para o armazenamento (503).');
    });

    it('propaga abort externo para o fetch', async () => {
        const controller = new AbortController();
        controller.abort('cancelado');
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
        vi.stubGlobal('fetch', fetchMock);

        await putUploadBinary({
            target: s3Target,
            file: makeFile(),
            localPut: vi.fn(),
            signal: controller.signal,
        });

        const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        expect((init.signal as AbortSignal).aborted).toBe(true);
    });

    it('aborta o envio S3 após o timeout de 60 segundos', async () => {
        vi.useFakeTimers();
        const fetchMock = vi.fn((_url: string, init: RequestInit) => {
            return new Promise<never>((_resolve, reject) => {
                init.signal?.addEventListener('abort', () => {
                    reject(init.signal?.reason);
                });
            });
        });
        vi.stubGlobal('fetch', fetchMock);

        const assertion = expect(
            putUploadBinary({
                target: s3Target,
                file: makeFile(),
                localPut: vi.fn(),
            }),
        ).rejects.toMatchObject({
            name: 'TimeoutError',
            message: 'Tempo limite excedido ao enviar o arquivo.',
        });

        await vi.advanceTimersByTimeAsync(60_000);
        await assertion;
    });
});
