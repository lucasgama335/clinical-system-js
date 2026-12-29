import { describe, expect, it } from 'vitest';
import { AVATAR_MAX_SIZE_BYTES } from '../policies/uploads.policies';
import { completeUploadBodySchema, initUploadBodySchema, uploadContentTypeHeaderSchema, uploadIdParamsSchema } from '../schemas/uploads.schemas';
import { UPLOAD_UUID } from './factories/uploads.factory';

describe('[UNIT TEST]: Módulo de Uploads - Schemas', () => {
    const validInitPayload = {
        purpose: 'user_avatar',
        originalFilename: '  avatar.png  ',
        mimeType: '  IMAGE/PNG  ',
        sizeBytes: 1024,
    };

    describe('[schema]: initUploadBodySchema', () => {
        it('deve aceitar payload válido normalizando nome e MIME', () => {
            const parsed = initUploadBodySchema.parse(validInitPayload);

            expect(parsed).toEqual({
                purpose: 'user_avatar',
                originalFilename: 'avatar.png',
                mimeType: 'image/png',
                sizeBytes: 1024,
            });
        });

        it('deve aceitar o limite exato de tamanho e todos os MIME types permitidos', () => {
            for (const mimeType of ['image/jpeg', 'image/png', 'image/webp']) {
                expect(initUploadBodySchema.safeParse({ ...validInitPayload, mimeType, sizeBytes: AVATAR_MAX_SIZE_BYTES }).success).toBe(true);
            }
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, purpose: 'patient_avatar' }).success).toBe(true);
        });

        it('deve aceitar PDF e imagens até 10 MB para documento do conselho e rejeitar acima do limite', () => {
            expect(
                initUploadBodySchema.safeParse({
                    purpose: 'professional_council_document',
                    originalFilename: 'carteira.pdf',
                    mimeType: 'application/pdf',
                    sizeBytes: 10 * 1024 * 1024,
                }).success,
            ).toBe(true);
            expect(
                initUploadBodySchema.safeParse({
                    purpose: 'professional_council_document',
                    originalFilename: 'carteira.png',
                    mimeType: 'image/png',
                    sizeBytes: 10 * 1024 * 1024 + 1,
                }).success,
            ).toBe(false);
            expect(
                initUploadBodySchema.safeParse({
                    purpose: 'professional_council_document',
                    originalFilename: 'carteira.gif',
                    mimeType: 'image/gif',
                    sizeBytes: 1024,
                }).success,
            ).toBe(false);
        });

        it('deve rejeitar finalidade inválida, nome vazio/contendo NUL ou acima de 255 caracteres', () => {
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, purpose: 'other' }).success).toBe(false);
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, originalFilename: '   ' }).success).toBe(false);
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, originalFilename: 'a\0b.png' }).success).toBe(false);
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, originalFilename: `${'a'.repeat(252)}.png` }).success).toBe(false);
        });

        it('deve rejeitar MIME type não permitido ou inválido e tamanho fora da faixa', () => {
            const invalidMime = initUploadBodySchema.safeParse({ ...validInitPayload, mimeType: 'image/gif' });
            expect(invalidMime.success).toBe(false);
            if (!invalidMime.success) {
                expect(invalidMime.error.issues[0]?.path).toEqual(['mimeType']);
                expect(invalidMime.error.issues[0]?.message).toContain('image/jpeg, image/png, image/webp');
            }

            expect(initUploadBodySchema.safeParse({ ...validInitPayload, mimeType: '   ' }).success).toBe(false);
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, mimeType: 'x'.repeat(101) }).success).toBe(false);

            const tooLarge = initUploadBodySchema.safeParse({ ...validInitPayload, sizeBytes: AVATAR_MAX_SIZE_BYTES + 1 });
            expect(tooLarge.success).toBe(false);
            if (!tooLarge.success) {
                expect(tooLarge.error.issues[0]?.path).toEqual(['sizeBytes']);
                expect(tooLarge.error.issues[0]?.message).toContain('5 MB');
            }

            expect(initUploadBodySchema.safeParse({ ...validInitPayload, sizeBytes: 0 }).success).toBe(false);
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, sizeBytes: -1 }).success).toBe(false);
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, sizeBytes: 1.5 }).success).toBe(false);
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, sizeBytes: '1024' }).success).toBe(false);
        });

        it('deve rejeitar campos extras (strict)', () => {
            expect(initUploadBodySchema.safeParse({ ...validInitPayload, extra: true }).success).toBe(false);
        });
    });

    describe('[schema]: uploadContentTypeHeaderSchema', () => {
        it('deve normalizar Content-Type removendo parâmetros, espaços e maiúsculas', () => {
            expect(uploadContentTypeHeaderSchema.parse('  IMAGE/PNG ; charset=utf-8')).toBe('image/png');
            expect(uploadContentTypeHeaderSchema.parse('image/jpeg')).toBe('image/jpeg');
        });

        it('deve rejeitar header ausente, vazio ou inválido', () => {
            expect(uploadContentTypeHeaderSchema.safeParse(undefined).success).toBe(false);
            expect(uploadContentTypeHeaderSchema.safeParse('').success).toBe(false);
            expect(uploadContentTypeHeaderSchema.safeParse('   ').success).toBe(false);
            expect(uploadContentTypeHeaderSchema.safeParse('; charset=utf-8').success).toBe(false);
            expect(uploadContentTypeHeaderSchema.safeParse(`${'image/'.concat('a'.repeat(100))}`).success).toBe(false);
        });
    });

    describe('[schema]: uploadIdParamsSchema', () => {
        it('deve aceitar UUID válido e rejeitar ID inválido', () => {
            expect(uploadIdParamsSchema.safeParse({ id: UPLOAD_UUID }).success).toBe(true);
            expect(uploadIdParamsSchema.safeParse({ id: 'nao-uuid' }).success).toBe(false);
        });
    });

    describe('[schema]: completeUploadBodySchema', () => {
        it('deve aceitar corpo ausente ou objeto vazio e rejeitar campos extras', () => {
            expect(completeUploadBodySchema.safeParse(undefined).success).toBe(true);
            expect(completeUploadBodySchema.safeParse({}).success).toBe(true);
            expect(completeUploadBodySchema.safeParse({ extra: true }).success).toBe(false);
        });
    });
});
