import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { detectImageMimeType, InvalidImageError, processImage } from '../domain/image-processor';
import { AVATAR_IMAGE_PROCESSING, type ImageProcessingPolicy } from '../policies/uploads.policies';

describe('[UNIT TEST]: Módulo de Uploads - Image Processor', () => {
    let pngBuffer: Buffer;
    let jpegBuffer: Buffer;
    let webpBuffer: Buffer;
    let smallPngBuffer: Buffer;

    beforeAll(async () => {
        pngBuffer = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 30, b: 30 } } })
            .png()
            .toBuffer();
        jpegBuffer = await sharp({ create: { width: 120, height: 80, channels: 3, background: { r: 30, g: 120, b: 200 } } })
            .jpeg()
            .toBuffer();
        webpBuffer = await sharp({ create: { width: 90, height: 90, channels: 4, background: { r: 30, g: 200, b: 60, alpha: 1 } } })
            .webp()
            .toBuffer();
        smallPngBuffer = await sharp({ create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 0, b: 0 } } })
            .png()
            .toBuffer();
    });

    describe('[function]: detectImageMimeType', () => {
        it('deve detectar assinaturas de PNG, JPEG e WebP', () => {
            expect(detectImageMimeType(pngBuffer)).toBe('image/png');
            expect(detectImageMimeType(jpegBuffer)).toBe('image/jpeg');
            expect(detectImageMimeType(webpBuffer)).toBe('image/webp');
        });

        it('deve retornar null para conteúdo desconhecido ou curto demais', () => {
            expect(detectImageMimeType(Buffer.from('nao e imagem'))).toBeNull();
            expect(detectImageMimeType(Buffer.from([0x89, 0x50]))).toBeNull();
            expect(detectImageMimeType(Buffer.from('RIFF0000NOPE'))).toBeNull();
        });
    });

    describe('[function]: processImage', () => {
        it('deve processar PNG válido redimensionando para dentro de 512x512 e converter para WebP', async () => {
            const result = await processImage({ buffer: pngBuffer, declaredMimeType: 'image/png', policy: AVATAR_IMAGE_PROCESSING });

            expect(result.mimeType).toBe('image/webp');
            expect(result.extension).toBe('webp');
            expect(result.width).toBe(512);
            expect(result.height).toBe(384);
            expect(result.sizeBytes).toBe(result.buffer.byteLength);
            expect(detectImageMimeType(result.buffer)).toBe('image/webp');
        });

        it('deve aceitar JPEG e WebP com MIME declarado em caixa alta/espaços', async () => {
            const jpegResult = await processImage({ buffer: jpegBuffer, declaredMimeType: ' IMAGE/JPEG ', policy: AVATAR_IMAGE_PROCESSING });
            expect(jpegResult).toMatchObject({ mimeType: 'image/webp', extension: 'webp', width: 120, height: 80 });

            const webpResult = await processImage({ buffer: webpBuffer, declaredMimeType: 'image/webp', policy: AVATAR_IMAGE_PROCESSING });
            expect(webpResult).toMatchObject({ mimeType: 'image/webp', extension: 'webp', width: 90, height: 90 });
        });

        it('deve suportar formatos de saída JPEG e PNG conforme política', async () => {
            const jpegPolicy: ImageProcessingPolicy = { ...AVATAR_IMAGE_PROCESSING, outputMimeType: 'image/jpeg', outputExtension: 'jpg', quality: 80 };
            const jpegOut = await processImage({ buffer: pngBuffer, declaredMimeType: 'image/png', policy: jpegPolicy });
            expect(jpegOut).toMatchObject({ mimeType: 'image/jpeg', extension: 'jpg' });
            expect(detectImageMimeType(jpegOut.buffer)).toBe('image/jpeg');

            const pngPolicy: ImageProcessingPolicy = { ...AVATAR_IMAGE_PROCESSING, outputMimeType: 'image/png', outputExtension: 'png' };
            const pngOut = await processImage({ buffer: jpegBuffer, declaredMimeType: 'image/jpeg', policy: pngPolicy });
            expect(pngOut).toMatchObject({ mimeType: 'image/png', extension: 'png' });
            expect(detectImageMimeType(pngOut.buffer)).toBe('image/png');
        });

        it('deve rejeitar buffer vazio com EMPTY_IMAGE', async () => {
            await expect(processImage({ buffer: Buffer.alloc(0), declaredMimeType: 'image/png', policy: AVATAR_IMAGE_PROCESSING })).rejects.toMatchObject({
                code: 'EMPTY_IMAGE',
            });
        });

        it('deve rejeitar formato não suportado com UNSUPPORTED_FORMAT', async () => {
            await expect(
                processImage({ buffer: Buffer.from('apenas texto'), declaredMimeType: 'image/png', policy: AVATAR_IMAGE_PROCESSING }),
            ).rejects.toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
        });

        it('deve rejeitar divergência entre conteúdo real e MIME declarado com MIME_MISMATCH', async () => {
            await expect(processImage({ buffer: pngBuffer, declaredMimeType: 'image/jpeg', policy: AVATAR_IMAGE_PROCESSING })).rejects.toMatchObject({
                code: 'MIME_MISMATCH',
            });
        });

        it('deve rejeitar imagem truncada/corrompida com CORRUPTED_IMAGE', async () => {
            const truncated = pngBuffer.subarray(0, Math.min(40, pngBuffer.byteLength));

            await expect(processImage({ buffer: truncated, declaredMimeType: 'image/png', policy: AVATAR_IMAGE_PROCESSING })).rejects.toMatchObject({
                code: 'CORRUPTED_IMAGE',
            });
        });

        it('deve rejeitar imagem cuja quantidade de pixels excede o limite com IMAGE_TOO_LARGE', async () => {
            const restrictivePolicy: ImageProcessingPolicy = { ...AVATAR_IMAGE_PROCESSING, maxInputPixels: 50 };

            await expect(processImage({ buffer: smallPngBuffer, declaredMimeType: 'image/png', policy: restrictivePolicy })).rejects.toMatchObject({
                code: 'IMAGE_TOO_LARGE',
            });
        });

        it('deve expor InvalidImageError como Error com code e name', () => {
            const error = new InvalidImageError('CORRUPTED_IMAGE', 'corrompida');

            expect(error).toBeInstanceOf(Error);
            expect(error.name).toBe('InvalidImageError');
            expect(error.code).toBe('CORRUPTED_IMAGE');
            expect(error.message).toBe('corrompida');
        });
    });
});
