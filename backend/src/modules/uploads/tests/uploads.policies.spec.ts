import { describe, expect, it } from 'vitest';
import {
    ALLOWED_IMAGE_MIME_TYPES,
    AVATAR_IMAGE_PROCESSING,
    AVATAR_MAX_SIZE_BYTES,
    getExtensionForMimeType,
    getUploadPolicy,
    isMimeTypeAllowed,
    MIME_TYPE_TO_EXTENSION,
    UPLOAD_POLICIES,
} from '../policies/uploads.policies';

describe('[UNIT TEST]: Módulo de Uploads - Policies', () => {
    it('deve definir política de avatar para usuário e paciente com limites e processamento de imagem', () => {
        for (const purpose of ['user_avatar', 'patient_avatar'] as const) {
            const policy = getUploadPolicy(purpose);

            expect(policy.purpose).toBe(purpose);
            expect(policy.ownerEntityType).toBe(purpose === 'user_avatar' ? 'user' : 'patient');
            expect(policy.maxSizeBytes).toBe(AVATAR_MAX_SIZE_BYTES);
            expect(policy.allowedMimeTypes).toEqual(ALLOWED_IMAGE_MIME_TYPES);
            expect(policy.imageProcessing).toEqual(AVATAR_IMAGE_PROCESSING);
        }

        expect(Object.keys(UPLOAD_POLICIES)).toEqual(['user_avatar', 'patient_avatar', 'document_signature_file', 'patient_file', 'budget_contract_file', 'professional_council_document']);
        expect(AVATAR_IMAGE_PROCESSING).toMatchObject({
            maxWidth: 512,
            maxHeight: 512,
            outputMimeType: 'image/webp',
            outputExtension: 'webp',
        });
    });

    it('deve definir política de arquivo de assinatura com PDF/imagens, limite de 20 MB e sem processamento de imagem', () => {
        const policy = getUploadPolicy('document_signature_file');
        expect(policy.ownerEntityType).toBe('patient');
        expect(policy.maxSizeBytes).toBe(20 * 1024 * 1024);
        expect(policy.allowedMimeTypes).toEqual(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
        expect(policy.imageProcessing).toBeNull();
    });

    it('deve definir política de documento do conselho com PDF/imagens, limite de 10 MB e dono usuário', () => {
        const policy = getUploadPolicy('professional_council_document');
        expect(policy.ownerEntityType).toBe('user');
        expect(policy.maxSizeBytes).toBe(10 * 1024 * 1024);
        expect(policy.allowedMimeTypes).toEqual(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
        expect(policy.imageProcessing).toBeNull();
    });

    it('deve validar MIME type permitido normalizando espaços e maiúsculas', () => {
        const policy = getUploadPolicy('user_avatar');

        expect(isMimeTypeAllowed(policy, 'image/jpeg')).toBe(true);
        expect(isMimeTypeAllowed(policy, '  IMAGE/PNG  ')).toBe(true);
        expect(isMimeTypeAllowed(policy, 'image/webp')).toBe(true);
        expect(isMimeTypeAllowed(policy, 'image/gif')).toBe(false);
        expect(isMimeTypeAllowed(policy, '')).toBe(false);
    });

    it('deve mapear MIME types permitidos para extensões e retornar null para desconhecidos', () => {
        expect(MIME_TYPE_TO_EXTENSION).toEqual({
            'application/pdf': 'pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
            'image/jpeg': 'jpg',
            'image/png': 'png',
            'image/webp': 'webp',
        });
        expect(getExtensionForMimeType('application/pdf')).toBe('pdf');
        expect(getExtensionForMimeType('image/jpeg')).toBe('jpg');
        expect(getExtensionForMimeType(' IMAGE/PNG ')).toBe('png');
        expect(getExtensionForMimeType('image/webp')).toBe('webp');
        expect(getExtensionForMimeType('image/gif')).toBeNull();
        expect(getExtensionForMimeType('toString')).toBeNull();
        expect(getExtensionForMimeType('__proto__')).toBeNull();
    });
});
