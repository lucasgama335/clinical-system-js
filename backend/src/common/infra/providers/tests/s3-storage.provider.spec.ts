import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { S3StorageProvider, type S3StorageProviderConfig } from '../storage/s3-storage.provider';

const s3 = vi.hoisted(() => {
    const send = vi.fn();
    const clients: unknown[] = [];
    class S3Client {
        send = send;
        constructor(config: unknown) {
            clients.push(config);
        }
    }
    class PutObjectCommand {
        input: unknown;
        constructor(input: unknown) {
            this.input = input;
        }
    }
    class GetObjectCommand {
        input: unknown;
        constructor(input: unknown) {
            this.input = input;
        }
    }
    class HeadObjectCommand {
        input: unknown;
        constructor(input: unknown) {
            this.input = input;
        }
    }
    class DeleteObjectCommand {
        input: unknown;
        constructor(input: unknown) {
            this.input = input;
        }
    }
    return { send, clients, S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand };
});

vi.mock('@aws-sdk/client-s3', () => ({
    S3Client: s3.S3Client,
    PutObjectCommand: s3.PutObjectCommand,
    GetObjectCommand: s3.GetObjectCommand,
    HeadObjectCommand: s3.HeadObjectCommand,
    DeleteObjectCommand: s3.DeleteObjectCommand,
}));

const getSignedUrlMock = vi.hoisted(() => vi.fn());
vi.mock('@aws-sdk/s3-request-presigner', () => ({
    getSignedUrl: getSignedUrlMock,
}));

const BASE_CONFIG: S3StorageProviderConfig = {
    bucket: 'clinical-bucket',
    region: 'us-east-1',
    accessKeyId: 'access-key',
    secretAccessKey: 'secret-key',
};

function getCommandInput(callIndex = 0): Record<string, unknown> {
    const command = s3.send.mock.calls[callIndex]?.[0] as { input: Record<string, unknown> } | undefined;
    return command?.input ?? {};
}

function s3Error(name: string, extra: Record<string, unknown> = {}): Error {
    return Object.assign(new Error(name), { name, ...extra });
}

describe('[UNIT TEST]: S3StorageProvider', () => {
    let provider: S3StorageProvider;

    beforeEach(() => {
        vi.clearAllMocks();
        s3.clients.length = 0;
        provider = new S3StorageProvider(BASE_CONFIG);
    });

    describe('[constructor]', () => {
        it('deve expor driver s3 e montar cliente com credenciais, região e opções padrão', () => {
            expect(provider.driver).toBe('s3');
            expect(s3.clients).toHaveLength(1);
            expect(s3.clients[0]).toEqual({
                region: 'us-east-1',
                credentials: { accessKeyId: 'access-key', secretAccessKey: 'secret-key' },
                forcePathStyle: false,
                requestChecksumCalculation: 'WHEN_REQUIRED',
                responseChecksumValidation: 'WHEN_REQUIRED',
            });
        });

        it('deve aplicar trim, endpoint e forcePathStyle quando informados', () => {
            new S3StorageProvider({
                bucket: '  bucket  ',
                region: '  sa-east-1  ',
                accessKeyId: '  key  ',
                secretAccessKey: '  secret  ',
                endpoint: '  https://minio.local:9000  ',
                forcePathStyle: true,
            });

            expect(s3.clients[1]).toEqual({
                region: 'sa-east-1',
                credentials: { accessKeyId: 'key', secretAccessKey: 'secret' },
                endpoint: 'https://minio.local:9000',
                forcePathStyle: true,
                requestChecksumCalculation: 'WHEN_REQUIRED',
                responseChecksumValidation: 'WHEN_REQUIRED',
            });
        });

        it('deve omitir endpoint quando vazio/espaços', () => {
            new S3StorageProvider({ ...BASE_CONFIG, endpoint: '   ' });

            expect(s3.clients[1]).not.toHaveProperty('endpoint');
        });

        it.each([
            { field: 'bucket', config: { ...BASE_CONFIG, bucket: '' } },
            { field: 'bucket', config: { ...BASE_CONFIG, bucket: '   ' } },
            { field: 'region', config: { ...BASE_CONFIG, region: '' } },
            { field: 'region', config: { ...BASE_CONFIG, region: '  ' } },
            { field: 'accessKeyId', config: { ...BASE_CONFIG, accessKeyId: '' } },
            { field: 'accessKeyId', config: { ...BASE_CONFIG, accessKeyId: '  ' } },
            { field: 'secretAccessKey', config: { ...BASE_CONFIG, secretAccessKey: '' } },
            { field: 'secretAccessKey', config: { ...BASE_CONFIG, secretAccessKey: '   ' } },
        ])('deve rejeitar configuração com campo $field vazio', ({ field, config }) => {
            expect(() => new S3StorageProvider(config)).toThrow(`Configuração S3 inválida: "${field}" não pode estar vazio.`);
        });
    });

    describe('[method]: #createUploadTarget', () => {
        const baseParams = {
            uploadId: '11111111-1111-4111-8111-111111111111',
            key: 'user_avatar/2026/12/object.png',
            mimeType: ' image/png ',
            sizeBytes: 1024,
            expiresInSeconds: 300,
        };

        it('deve gerar URL assinada com PutObjectCommand e metadados corretos', async () => {
            getSignedUrlMock.mockResolvedValueOnce('https://signed.example/put');
            const before = Date.now();

            const target = await provider.createUploadTarget(baseParams);

            expect(target).toMatchObject({
                strategy: 's3',
                uploadUrl: 'https://signed.example/put',
                method: 'PUT',
                headers: { 'Content-Type': 'image/png' },
            });
            expect(target.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 300 * 1000);
            expect(target.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 300 * 1000);

            expect(getSignedUrlMock).toHaveBeenCalledOnce();
            expect(getSignedUrlMock).toHaveBeenCalledWith(expect.any(s3.S3Client), expect.any(s3.PutObjectCommand), { expiresIn: 300 });
            const command = getSignedUrlMock.mock.calls[0]?.[1] as { input: unknown };
            expect(command.input).toEqual({
                Bucket: 'clinical-bucket',
                Key: 'user_avatar/2026/12/object.png',
                ContentType: 'image/png',
                ContentLength: 1024,
            });
        });

        it('deve truncar expiração fracionária e aceitar exatamente o limite de 7 dias', async () => {
            getSignedUrlMock.mockResolvedValue('https://signed.example/put');

            await provider.createUploadTarget({ ...baseParams, expiresInSeconds: 30.9 });
            expect(getSignedUrlMock.mock.calls[0]?.[2]).toEqual({ expiresIn: 30 });

            await provider.createUploadTarget({ ...baseParams, expiresInSeconds: 7 * 24 * 60 * 60 });
            expect(getSignedUrlMock.mock.calls[1]?.[2]).toEqual({ expiresIn: 604800 });
        });

        it.each([
            '',
            ' key',
            'key ',
            'chave\0nula',
            '/absoluta',
            'pasta\\arquivo',
            'a//b',
            'a/./b',
            'a/../b',
            'a/',
            '.',
            '..',
        ])('deve rejeitar chave inválida (%j)', async (key) => {
            await expect(provider.createUploadTarget({ ...baseParams, key })).rejects.toThrow('Chave de armazenamento inválida.');
            expect(getSignedUrlMock).not.toHaveBeenCalled();
        });

        it.each(['', '   '])('deve rejeitar MIME type vazio (%j)', async (mimeType) => {
            await expect(provider.createUploadTarget({ ...baseParams, mimeType })).rejects.toThrow('Configuração S3 inválida: "mimeType" não pode estar vazio.');
        });

        it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('deve rejeitar tamanho inválido (%s)', async (sizeBytes) => {
            await expect(provider.createUploadTarget({ ...baseParams, sizeBytes })).rejects.toThrow('Tamanho do upload inválido.');
        });

        it.each([0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])('deve rejeitar expiração inválida (%s)', async (expiresInSeconds) => {
            await expect(provider.createUploadTarget({ ...baseParams, expiresInSeconds })).rejects.toThrow(/Tempo de expiração do upload inválido/);
        });

        it('deve rejeitar expiração acima do limite SigV4', async () => {
            await expect(provider.createUploadTarget({ ...baseParams, expiresInSeconds: 604801 })).rejects.toThrow(
                'Tempo de expiração do upload inválido para assinatura S3.',
            );
        });

        it('deve propagar erro de assinatura', async () => {
            getSignedUrlMock.mockRejectedValueOnce(new Error('presign failed'));

            await expect(provider.createUploadTarget(baseParams)).rejects.toThrow('presign failed');
        });
    });

    describe('[method]: #putObject', () => {
        it('deve enviar PutObjectCommand com corpo, MIME e Content-Length', async () => {
            const body = Buffer.from('conteudo');
            s3.send.mockResolvedValueOnce({});

            await provider.putObject('user_avatar/file.png', body, ' image/png ');

            expect(s3.send).toHaveBeenCalledOnce();
            const command = s3.send.mock.calls[0]?.[0];
            expect(command).toBeInstanceOf(s3.PutObjectCommand);
            expect(getCommandInput()).toEqual({
                Bucket: 'clinical-bucket',
                Key: 'user_avatar/file.png',
                Body: body,
                ContentType: 'image/png',
                ContentLength: body.byteLength,
            });
        });

        it('deve aceitar Uint8Array e calcular Content-Length', async () => {
            s3.send.mockResolvedValueOnce({});
            await provider.putObject('key.bin', new Uint8Array([1, 2, 3]), 'application/octet-stream');
            expect(getCommandInput().ContentLength).toBe(3);
        });

        it('deve rejeitar chave inválida e contentType vazio', async () => {
            await expect(provider.putObject('../bad', Buffer.from('x'), 'image/png')).rejects.toThrow('Chave de armazenamento inválida.');
            await expect(provider.putObject('ok.png', Buffer.from('x'), '   ')).rejects.toThrow('Configuração S3 inválida: "contentType" não pode estar vazio.');
            expect(s3.send).not.toHaveBeenCalled();
        });

        it('deve propagar erro do cliente S3', async () => {
            s3.send.mockRejectedValueOnce(new Error('network error'));
            await expect(provider.putObject('ok.png', Buffer.from('x'), 'image/png')).rejects.toThrow('network error');
        });
    });

    describe('[method]: #headObject', () => {
        it('deve retornar tamanho e contentType do objeto', async () => {
            s3.send.mockResolvedValueOnce({ ContentLength: 42, ContentType: 'image/png' });

            const head = await provider.headObject('user_avatar/file.png');

            expect(s3.send.mock.calls[0]?.[0]).toBeInstanceOf(s3.HeadObjectCommand);
            expect(getCommandInput()).toEqual({ Bucket: 'clinical-bucket', Key: 'user_avatar/file.png' });
            expect(head).toEqual({ sizeBytes: 42, contentType: 'image/png' });
        });

        it('deve retornar contentType null quando ContentType estiver ausente', async () => {
            s3.send.mockResolvedValueOnce({ ContentLength: 0 });
            expect(await provider.headObject('key.png')).toEqual({ sizeBytes: 0, contentType: null });
        });

        it('deve lançar erro quando ContentLength não vier na resposta', async () => {
            s3.send.mockResolvedValueOnce({});
            await expect(provider.headObject('key.png')).rejects.toThrow('Resposta inválida do S3: ContentLength ausente.');
        });

        it.each([
            s3Error('NotFound'),
            s3Error('NoSuchKey'),
            s3Error('AnyError', { $metadata: { httpStatusCode: 404 } }),
        ])('deve retornar null para objeto inexistente ($name)', async (error) => {
            s3.send.mockRejectedValueOnce(error);
            expect(await provider.headObject('key.png')).toBeNull();
        });

        it.each([
            s3Error('NoSuchBucket', { $metadata: { httpStatusCode: 404 } }),
            s3Error('AccessDenied', { $metadata: { httpStatusCode: 403 } }),
            s3Error('InternalError', { $metadata: { httpStatusCode: 500 } }),
        ])('deve propagar erro que não é objeto inexistente ($name)', async (error) => {
            s3.send.mockRejectedValueOnce(error);
            await expect(provider.headObject('key.png')).rejects.toBe(error);
        });

        it('deve propagar erro não-objeto e rejeitar chave inválida', async () => {
            await expect(provider.headObject(' bad')).rejects.toThrow('Chave de armazenamento inválida.');
            s3.send.mockRejectedValueOnce('boom');
            await expect(provider.headObject('key.png')).rejects.toBe('boom');
        });
    });

    describe('[method]: #getObjectStream', () => {
        it('deve retornar stream legível com tamanho e contentType', async () => {
            const body = Readable.from(Buffer.from('abc'));
            s3.send.mockResolvedValueOnce({ Body: body, ContentLength: 3, ContentType: 'image/png' });

            const object = await provider.getObjectStream('user_avatar/file.png');

            expect(s3.send.mock.calls[0]?.[0]).toBeInstanceOf(s3.GetObjectCommand);
            expect(getCommandInput()).toEqual({ Bucket: 'clinical-bucket', Key: 'user_avatar/file.png' });
            expect(object?.stream).toBe(body);
            expect(object?.sizeBytes).toBe(3);
            expect(object?.contentType).toBe('image/png');
        });

        it('deve retornar sizeBytes null e contentType null quando metadados ausentes', async () => {
            s3.send.mockResolvedValueOnce({ Body: Readable.from([]) });
            const object = await provider.getObjectStream('key.png');
            expect(object).toMatchObject({ sizeBytes: null, contentType: null });
            expect(object?.stream).toBeInstanceOf(Readable);
        });

        it.each([{ Body: new Uint8Array([1, 2]) }, { Body: undefined }, { Body: 'texto' }, {}])(
            'deve rejeitar Body que não seja Readable',
            async (response) => {
                s3.send.mockResolvedValueOnce(response);
                await expect(provider.getObjectStream('key.png')).rejects.toThrow('Resposta inválida do S3: corpo do objeto não é um stream legível.');
            },
        );

        it('deve retornar null para NotFound/NoSuchKey/404 e propagar demais erros', async () => {
            s3.send
                .mockRejectedValueOnce(s3Error('NotFound'))
                .mockRejectedValueOnce(s3Error('NoSuchKey'))
                .mockRejectedValueOnce(s3Error('Other', { $metadata: { httpStatusCode: 404 } }));

            expect(await provider.getObjectStream('key.png')).toBeNull();
            expect(await provider.getObjectStream('key.png')).toBeNull();
            expect(await provider.getObjectStream('key.png')).toBeNull();

            const bucketError = s3Error('NoSuchBucket', { $metadata: { httpStatusCode: 404 } });
            s3.send.mockRejectedValueOnce(bucketError);
            await expect(provider.getObjectStream('key.png')).rejects.toBe(bucketError);

            await expect(provider.getObjectStream('/abs')).rejects.toThrow('Chave de armazenamento inválida.');
        });
    });

    describe('[method]: #deleteObject', () => {
        it('deve enviar DeleteObjectCommand', async () => {
            s3.send.mockResolvedValueOnce({});

            await provider.deleteObject('user_avatar/file.png');

            expect(s3.send.mock.calls[0]?.[0]).toBeInstanceOf(s3.DeleteObjectCommand);
            expect(getCommandInput()).toEqual({ Bucket: 'clinical-bucket', Key: 'user_avatar/file.png' });
        });

        it('deve ignorar NotFound/404 e propagar outros erros', async () => {
            s3.send
                .mockRejectedValueOnce(s3Error('NotFound'))
                .mockRejectedValueOnce(s3Error('Whatever', { $metadata: { httpStatusCode: 404 } }));

            await expect(provider.deleteObject('key.png')).resolves.toBeUndefined();
            await expect(provider.deleteObject('key.png')).resolves.toBeUndefined();

            const bucketError = s3Error('NoSuchBucket', { $metadata: { httpStatusCode: 404 } });
            s3.send.mockRejectedValueOnce(bucketError);
            await expect(provider.deleteObject('key.png')).rejects.toBe(bucketError);

            await expect(provider.deleteObject('')).rejects.toThrow('Chave de armazenamento inválida.');
        });
    });
});
