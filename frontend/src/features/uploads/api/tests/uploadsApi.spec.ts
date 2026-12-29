import { apiClient } from '@/shared/api/httpClient';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    fetchUploadBlob,
    getUploadErrorMessage,
    resolveAvatarObjectUrl,
    uploadAvatarFile,
    uploadCouncilDocumentFile,
} from '../uploadsApi';
import { clearAvatarObjectUrlCache } from '../../utils/avatarObjectUrlCache';

const server = setupServer();

const UPLOAD_ID = '123e4567-e89b-12d3-a456-426614174000';
const uploadSummary = {
    id: UPLOAD_ID,
    purpose: 'user_avatar',
    status: 'pending',
    originalFilename: 'foto.png',
    mimeType: 'image/png',
    sizeBytes: 1024,
    contentUrl: `/api/uploads/${UPLOAD_ID}/content`,
    expiresAt: '2026-01-01T12:00:00.000Z',
    claimedAt: null,
    createdAt: '2026-01-01T11:00:00.000Z',
};

const localTarget = {
    strategy: 'local',
    uploadUrl: `/api/uploads/${UPLOAD_ID}/binary`,
    method: 'PUT',
    headers: {
        'Content-Type': 'image/png',
        'X-Custom': 'ok',
        'Content-Length': '999',
        Host: 'evil.example',
    },
    expiresAt: '2026-01-01T12:00:00.000Z',
};

function makePngFile(name = 'foto.png') {
    return new File([new Uint8Array(1024)], name, { type: 'image/png' });
}

describe('[INTEGRATION TEST]: API de uploads', () => {
    const createObjectURL = vi.fn(() => 'blob:avatar-resolved');
    const revokeObjectURL = vi.fn();

    beforeAll(() => {
        server.listen({ onUnhandledFrame: 'error' });
    });

    beforeEach(() => {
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
        server.resetHandlers();
        clearAvatarObjectUrlCache();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    afterAll(() => {
        server.close();
    });

    describe('uploadAvatarFile', () => {
        it('executa o fluxo local completo: iniciar, enviar binário e concluir', async () => {
            let initBody: unknown = null;
            const captured: { headers?: Headers } = {};
            let putSize = 0;
            let completeCalls = 0;

            server.use(
                http.post('*/uploads/init', async ({ request }) => {
                    initBody = await request.json();
                    return HttpResponse.json({ upload: uploadSummary, target: localTarget });
                }),
                http.put(`*/uploads/${UPLOAD_ID}/binary`, async ({ request }) => {
                    captured.headers = request.headers;
                    putSize = (await request.arrayBuffer()).byteLength;
                    return new HttpResponse(null, { status: 200 });
                }),
                http.post(`*/uploads/${UPLOAD_ID}/complete`, () => {
                    completeCalls += 1;
                    return HttpResponse.json({
                        upload: { ...uploadSummary, status: 'ready', claimedAt: null },
                    });
                }),
            );

            const file = makePngFile();
            const result = await uploadAvatarFile({ file, purpose: 'user_avatar' });

            expect(initBody).toEqual({
                purpose: 'user_avatar',
                originalFilename: 'foto.png',
                mimeType: 'image/png',
                sizeBytes: 1024,
            });
            expect(putSize).toBe(1024);
            expect(captured.headers?.get('x-custom')).toBe('ok');
            expect(result).toMatchObject({ id: UPLOAD_ID, status: 'ready' });
            expect(completeCalls).toBe(1);
        });

        it('remove cabeçalhos proibidos antes de enviar ao destino', async () => {
            const postSpy = vi
                .spyOn(apiClient, 'post')
                .mockResolvedValueOnce({ data: { upload: uploadSummary, target: localTarget } })
                .mockResolvedValueOnce({
                    data: { upload: { ...uploadSummary, status: 'ready' } },
                });
            const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValueOnce({ data: null });

            const file = makePngFile();
            await uploadAvatarFile({ file, purpose: 'patient_avatar' });

            expect(postSpy).toHaveBeenNthCalledWith(
                1,
                '/uploads/init',
                expect.objectContaining({ purpose: 'patient_avatar' }),
                expect.objectContaining({ signal: undefined }),
            );
            expect(putSpy).toHaveBeenCalledWith(
                `/uploads/${UPLOAD_ID}/binary`,
                file,
                expect.objectContaining({
                    headers: {
                        'Content-Type': 'image/png',
                        'X-Custom': 'ok',
                    },
                    timeout: 30_000,
                }),
            );
        });

        it('usa fetch com estratégia S3 e sinaliza o envio', async () => {
            const s3Target = {
                ...localTarget,
                strategy: 's3',
                uploadUrl: 'https://bucket.s3.amazonaws.com/avatar',
            };
            const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
            vi.stubGlobal('fetch', fetchMock);
            server.use(
                http.post('*/uploads/init', () =>
                    HttpResponse.json({ upload: uploadSummary, target: s3Target }),
                ),
                http.post(`*/uploads/${UPLOAD_ID}/complete`, () =>
                    HttpResponse.json({
                        upload: { ...uploadSummary, status: 'ready' },
                    }),
                ),
            );

            const file = makePngFile();
            const controller = new AbortController();
            const result = await uploadAvatarFile({
                file,
                purpose: 'user_avatar',
                signal: controller.signal,
            });

            expect(fetchMock).toHaveBeenCalledTimes(1);
            const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
            expect(url).toBe('https://bucket.s3.amazonaws.com/avatar');
            expect(init).toMatchObject({
                method: 'PUT',
                body: file,
                headers: {
                    'Content-Type': 'image/png',
                    'X-Custom': 'ok',
                },
                credentials: 'omit',
                mode: 'cors',
            });
            expect(result.status).toBe('ready');
        });

        it('valida o arquivo antes de chamar a API', async () => {
            const fetchMock = vi.fn();
            vi.stubGlobal('fetch', fetchMock);
            const invalidFile = new File(['texto'], 'arquivo.txt', { type: 'text/plain' });

            await expect(
                uploadAvatarFile({ file: invalidFile, purpose: 'user_avatar' }),
            ).rejects.toThrow('Formato inválido. Selecione uma imagem JPEG, PNG ou WebP.');
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('propaga erro quando o servidor rejeita a conclusão do upload', async () => {
            server.use(
                http.post('*/uploads/init', () =>
                    HttpResponse.json({ upload: uploadSummary, target: localTarget }),
                ),
                http.put(
                    `*/uploads/${UPLOAD_ID}/binary`,
                    () => new HttpResponse(null, { status: 200 }),
                ),
                http.post(`*/uploads/${UPLOAD_ID}/complete`, () =>
                    HttpResponse.json(
                        { code: 'UPLOAD_EXPIRED', message: 'Envio expirado.' },
                        { status: 410 },
                    ),
                ),
            );

            await expect(
                uploadAvatarFile({ file: makePngFile(), purpose: 'user_avatar' }),
            ).rejects.toMatchObject({
                response: expect.objectContaining({ status: 410 }),
            });
        });
    });

    describe('uploadCouncilDocumentFile', () => {
        it('envia PDF pelo fluxo completo com a finalidade professional_council_document', async () => {
            let initBody: unknown = null;
            let putSize = 0;
            const pdfSummary = {
                ...uploadSummary,
                purpose: 'professional_council_document',
                originalFilename: 'carteira.pdf',
                mimeType: 'application/pdf',
            };
            server.use(
                http.post('*/uploads/init', async ({ request }) => {
                    initBody = await request.json();
                    return HttpResponse.json({ upload: pdfSummary, target: localTarget });
                }),
                http.put(`*/uploads/${UPLOAD_ID}/binary`, async ({ request }) => {
                    putSize = (await request.arrayBuffer()).byteLength;
                    return new HttpResponse(null, { status: 200 });
                }),
                http.post(`*/uploads/${UPLOAD_ID}/complete`, () =>
                    HttpResponse.json({
                        upload: { ...pdfSummary, status: 'ready', claimedAt: null },
                    }),
                ),
            );

            const file = new File([new Uint8Array(2048)], 'carteira.pdf', {
                type: 'application/pdf',
            });
            const result = await uploadCouncilDocumentFile(file);

            expect(initBody).toEqual({
                purpose: 'professional_council_document',
                originalFilename: 'carteira.pdf',
                mimeType: 'application/pdf',
                sizeBytes: 2048,
            });
            expect(putSize).toBe(2048);
            expect(result).toMatchObject({
                id: UPLOAD_ID,
                purpose: 'professional_council_document',
                status: 'ready',
            });
        });

        it('valida formato no cliente antes de chamar a API', async () => {
            await expect(
                uploadCouncilDocumentFile(new File(['texto'], 'documento.txt', { type: 'text/plain' })),
            ).rejects.toThrow(
                'Formato inválido. Selecione um arquivo PDF ou uma imagem JPEG, PNG ou WebP.',
            );
        });
    });

    describe('getUploadErrorMessage', () => {
        it('prioriza a mensagem retornada pela API', () => {
            const error = {
                isAxiosError: true,
                response: {
                    status: 413,
                    data: { code: 'UPLOAD_SIZE_EXCEEDED', message: 'Imagem muito grande.' },
                    headers: {},
                },
            };

            expect(getUploadErrorMessage(error)).toBe('Imagem muito grande.');
        });

        it('usa mensagens amigáveis por código quando a API não envia texto', () => {
            const base = {
                isAxiosError: true,
                response: { status: 415, data: { code: '' }, headers: {} },
            };
            expect(getUploadErrorMessage(base)).toBe(
                'Não foi possível enviar a imagem. Tente novamente.',
            );

            const codes: [string, string][] = [
                [
                    'UPLOAD_UNSUPPORTED_FORMAT',
                    'Formato não suportado. Envie uma imagem JPEG, PNG ou WebP.',
                ],
                [
                    'UPLOAD_MIME_MISMATCH',
                    'O conteúdo do arquivo não corresponde ao formato declarado.',
                ],
                ['UPLOAD_IMAGE_TOO_LARGE', 'A imagem excede o limite de resolução permitido.'],
                ['UPLOAD_SIZE_EXCEEDED', 'A imagem excede o tamanho máximo permitido (5 MB).'],
                ['UPLOAD_EMPTY_IMAGE', 'O arquivo de imagem está vazio.'],
                [
                    'UPLOAD_CORRUPTED_IMAGE',
                    'Não foi possível processar a imagem. Ela pode estar corrompida.',
                ],
                [
                    'UPLOAD_SIZE_MISMATCH',
                    'O tamanho enviado não confere com o informado. Tente novamente.',
                ],
                [
                    'UPLOAD_EXPIRED',
                    'O envio expirou antes da conclusão. Selecione a imagem novamente.',
                ],
                ['UPLOAD_INVALID_STATE', 'O upload não está em um estado válido para conclusão.'],
                [
                    'UPLOAD_CLAIM_FAILED',
                    'Não foi possível vincular a imagem enviada. Tente novamente.',
                ],
            ];

            for (const [code, message] of codes) {
                expect(
                    getUploadErrorMessage({
                        isAxiosError: true,
                        response: { status: 400, data: { code }, headers: {} },
                    }),
                ).toBe(message);
            }
        });

        it('traduz timeout, erro de rede, erro comum e valor desconhecido', () => {
            expect(
                getUploadErrorMessage(
                    new DOMException('Tempo limite excedido ao enviar o arquivo.', 'TimeoutError'),
                ),
            ).toBe('Tempo limite excedido ao enviar a imagem. Tente novamente.');

            expect(getUploadErrorMessage({ isAxiosError: true, response: undefined })).toBe(
                'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.',
            );

            expect(getUploadErrorMessage(new Error('Falha personalizada.'))).toBe(
                'Falha personalizada.',
            );
            expect(getUploadErrorMessage(new Error('   '))).toBe(
                'Não foi possível enviar a imagem. Tente novamente.',
            );
            expect(getUploadErrorMessage('desconhecido')).toBe(
                'Não foi possível enviar a imagem. Tente novamente.',
            );
        });
    });

    describe('busca de avatar protegido', () => {
        it('baixa o blob pelo cliente autenticado e cria object URL em cache', async () => {
            let authorization: string | null = null;
            let calls = 0;
            server.use(
                http.get(`*/uploads/${UPLOAD_ID}/content`, ({ request }) => {
                    calls += 1;
                    authorization = request.headers.get('authorization');
                    return new HttpResponse(new Blob(['imagem'], { type: 'image/png' }), {
                        headers: { 'Content-Type': 'image/png' },
                    });
                }),
            );
            const { useAuthStore } = await import('@/shared/stores/authStore');
            useAuthStore.setState({ accessToken: 'token-avatar', status: 'authenticated' });

            const first = await resolveAvatarObjectUrl(`/api/uploads/${UPLOAD_ID}/content`);
            const second = await resolveAvatarObjectUrl(`/api/uploads/${UPLOAD_ID}/content`);

            expect(first).toBe('blob:avatar-resolved');
            expect(second).toBe('blob:avatar-resolved');
            expect(calls).toBe(1);
            expect(authorization).toBe('Bearer token-avatar');
            expect(createObjectURL).toHaveBeenCalledTimes(1);
            useAuthStore.setState({ accessToken: null, status: 'loading' });
        });

        it('retorna blob diretamente em fetchUploadBlob', async () => {
            server.use(
                http.get('*/uploads/blob/content', () => HttpResponse.json({ invalid: true })),
            );

            const blob = await fetchUploadBlob(`/api/uploads/blob/content`);
            expect(blob).toBeInstanceOf(Blob);
        });

        it('aplica cache negativo respeitando Retry-After em 429', async () => {
            let calls = 0;
            server.use(
                http.get('*/uploads/rate/content', () => {
                    calls += 1;
                    return HttpResponse.json(
                        { message: 'Muitas requisições.' },
                        { status: 429, headers: { 'Retry-After': '7' } },
                    );
                }),
            );

            await expect(resolveAvatarObjectUrl('/api/uploads/rate/content')).resolves.toBeNull();
            await expect(resolveAvatarObjectUrl('/api/uploads/rate/content')).resolves.toBeNull();
            expect(calls).toBe(1);
        });

        it('não guarda em cache erro 401 para permitir nova tentativa', async () => {
            let calls = 0;
            let refreshCalls = 0;
            server.use(
                http.post('*/auth/refresh', () => {
                    refreshCalls += 1;
                    return new HttpResponse(null, { status: 401 });
                }),
                http.get('*/uploads/unauth/content', () => {
                    calls += 1;
                    return new HttpResponse(null, { status: 401 });
                }),
            );

            await expect(resolveAvatarObjectUrl('/api/uploads/unauth/content')).resolves.toBeNull();
            await expect(resolveAvatarObjectUrl('/api/uploads/unauth/content')).resolves.toBeNull();
            expect(calls).toBe(2);
            expect(refreshCalls).toBeGreaterThanOrEqual(1);
        });
    });
});
