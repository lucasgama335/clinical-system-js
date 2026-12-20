import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStorageProvider } from '../storage/local-storage.provider';

describe('[UNIT TEST]: LocalStorageProvider', () => {
    let baseDir: string;
    let provider: LocalStorageProvider;

    beforeEach(async () => {
        baseDir = await mkdtemp(path.join(os.tmpdir(), 'clinical-local-storage-'));
        provider = new LocalStorageProvider(baseDir);
    });

    afterEach(async () => {
        await rm(baseDir, { recursive: true, force: true });
    });

    describe('[constructor]', () => {
        it('deve expor driver local e resolver baseDir absoluto', () => {
            expect(provider.driver).toBe('local');
        });

        it.each(['', '   '])('deve rejeitar baseDir vazio (%j)', (invalidBaseDir) => {
            expect(() => new LocalStorageProvider(invalidBaseDir)).toThrow('Configuração de storage local inválida: "baseDir" não pode estar vazio.');
        });
    });

    describe('[method]: #createUploadTarget', () => {
        it('deve gerar destino PUT local com URL encodada, Content-Type e expiração', async () => {
            const before = Date.now();
            const target = await provider.createUploadTarget({
                uploadId: '  upload/id 1  ',
                key: 'user_avatar/2026/12/object.png',
                mimeType: ' image/png ',
                sizeBytes: 1024,
                expiresInSeconds: 120,
            });

            expect(target).toMatchObject({
                strategy: 'local',
                uploadUrl: '/api/uploads/upload%2Fid%201/content',
                method: 'PUT',
                headers: { 'Content-Type': 'image/png' },
            });
            expect(target.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 120 * 1000);
            expect(target.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 120 * 1000);
        });

        it('deve rejeitar uploadId vazio, MIME vazio, expiração inválida e chave inválida', async () => {
            const base = {
                uploadId: 'upload-1',
                key: 'user_avatar/file.png',
                mimeType: 'image/png',
                sizeBytes: 10,
                expiresInSeconds: 60,
            };

            await expect(provider.createUploadTarget({ ...base, uploadId: '' })).rejects.toThrow('ID do upload inválido.');
            await expect(provider.createUploadTarget({ ...base, uploadId: '   ' })).rejects.toThrow('ID do upload inválido.');
            await expect(provider.createUploadTarget({ ...base, mimeType: '' })).rejects.toThrow('Tipo MIME do upload inválido.');
            await expect(provider.createUploadTarget({ ...base, mimeType: '  ' })).rejects.toThrow('Tipo MIME do upload inválido.');

            for (const expiresInSeconds of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
                await expect(provider.createUploadTarget({ ...base, expiresInSeconds })).rejects.toThrow(
                    'Tempo de expiração do upload inválido.',
                );
            }

            await expect(provider.createUploadTarget({ ...base, key: '../escape.png' })).rejects.toThrow('Chave de armazenamento inválida.');
        });
    });

    describe('[storage operations]', () => {
        it('deve gravar (atomicamente, sobrescrevendo), inspecionar, ler em stream e remover objeto', async () => {
            const key = 'user_avatar/2026/12/object.png';
            const firstBody = Buffer.from('primeiro-conteudo');
            const secondBody = Buffer.from('segundo-conteudo-maior');

            await provider.putObject(key, firstBody, 'image/png');
            await provider.putObject(key, new Uint8Array(secondBody), 'image/png');

            const filePath = path.join(baseDir, key);
            expect(await readFile(filePath)).toEqual(secondBody);
            expect(await readdir(path.dirname(filePath))).toEqual(['object.png']);

            const head = await provider.headObject(key);
            expect(head).toEqual({ sizeBytes: secondBody.byteLength, contentType: null });

            const object = await provider.getObjectStream(key);
            expect(object).not.toBeNull();
            expect(object?.sizeBytes).toBe(secondBody.byteLength);
            expect(object?.contentType).toBeNull();

            const chunks: Buffer[] = [];
            for await (const chunk of object!.stream) {
                chunks.push(Buffer.from(chunk));
            }
            expect(Buffer.concat(chunks)).toEqual(secondBody);

            await provider.deleteObject(key);
            expect(await provider.headObject(key)).toBeNull();
            expect(await provider.getObjectStream(key)).toBeNull();
            await expect(provider.deleteObject(key)).resolves.toBeUndefined();
        });

        it.each(['', '  ', 'a\0b.png', '../fora.png', 'sub/../../fora.png'])(
            'deve rejeitar chave inválida (%j) em todas as operações',
            async (invalidKey) => {
                await expect(provider.putObject(invalidKey, Buffer.from('x'), 'image/png')).rejects.toThrow('Chave de armazenamento inválida.');
                await expect(provider.headObject(invalidKey)).rejects.toThrow('Chave de armazenamento inválida.');
                await expect(provider.getObjectStream(invalidKey)).rejects.toThrow('Chave de armazenamento inválida.');
                await expect(provider.deleteObject(invalidKey)).rejects.toThrow('Chave de armazenamento inválida.');
            },
        );

        it('deve rejeitar chave absoluta', async () => {
            const absoluteKey = path.join(baseDir, 'absoluto.png');
            await expect(provider.putObject(absoluteKey, Buffer.from('x'), 'image/png')).rejects.toThrow('Chave de armazenamento inválida.');
            await expect(provider.headObject(absoluteKey)).rejects.toThrow('Chave de armazenamento inválida.');
            await expect(provider.getObjectStream(absoluteKey)).rejects.toThrow('Chave de armazenamento inválida.');
            await expect(provider.deleteObject(absoluteKey)).rejects.toThrow('Chave de armazenamento inválida.');
        });

        it('deve retornar null para headObject de diretório', async () => {
            await mkdir(path.join(baseDir, 'subdir'));
            expect(await provider.headObject('subdir')).toBeNull();
        });

        it('deve normalizar chaves com ".." que permanecem dentro do baseDir', async () => {
            await provider.putObject('a/../dentro.png', Buffer.from('ok'), 'image/png');
            expect(await provider.headObject('dentro.png')).toEqual({ sizeBytes: 2, contentType: null });
        });

        it('deve propagar erros de filesystem diferentes de ENOENT', async () => {
            await writeFile(path.join(baseDir, 'arquivo.png'), 'conteudo');
            await mkdir(path.join(baseDir, 'subdir'));

            await expect(provider.putObject('arquivo.png/filho.png', Buffer.from('x'), 'image/png')).rejects.toThrow();
            await expect(provider.deleteObject('subdir')).rejects.toThrow();
        });

        it('deve inspecionar estatísticas do arquivo persistido', async () => {
            await provider.putObject('a/b.txt', Buffer.from('12345'), 'text/plain');
            const stats = await stat(path.join(baseDir, 'a', 'b.txt'));
            expect(stats.isFile()).toBe(true);
            expect(stats.size).toBe(5);
        });
    });
});
