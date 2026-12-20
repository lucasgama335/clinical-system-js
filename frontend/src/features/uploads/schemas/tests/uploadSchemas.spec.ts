import { describe, expect, it } from 'vitest';
import {
    completeUploadResponseSchema,
    initUploadResponseSchema,
    uploadSummarySchema,
    uploadTargetSchema,
} from '../uploadSchemas';

const uploadSummary = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    purpose: 'user_avatar',
    status: 'pending',
    originalFilename: 'foto.png',
    mimeType: 'image/png',
    sizeBytes: 2048,
    contentUrl: '/api/uploads/123e4567-e89b-12d3-a456-426614174000/content',
    expiresAt: '2026-01-01T12:00:00.000Z',
    claimedAt: null,
    createdAt: '2026-01-01T11:00:00.000Z',
};

const uploadTarget = {
    strategy: 'local',
    uploadUrl: '/api/uploads/123e4567-e89b-12d3-a456-426614174000/binary',
    method: 'PUT',
    headers: { 'Content-Type': 'image/png' },
    expiresAt: '2026-01-01T12:00:00.000Z',
};

describe('[UNIT TEST]: schemas de upload', () => {
    it('valida o resumo do upload', () => {
        const parsed = uploadSummarySchema.parse(uploadSummary);
        expect(parsed).toEqual(uploadSummary);
        expect(
            uploadSummarySchema.parse({
                ...uploadSummary,
                purpose: 'patient_avatar',
                status: 'ready',
            }).status,
        ).toBe('ready');
    });

    it('rejeita resumo com UUID, status, tamanho ou data inválidos', () => {
        expect(uploadSummarySchema.safeParse({ ...uploadSummary, id: 'nao-uuid' }).success).toBe(
            false,
        );
        expect(uploadSummarySchema.safeParse({ ...uploadSummary, purpose: 'other' }).success).toBe(
            false,
        );
        expect(uploadSummarySchema.safeParse({ ...uploadSummary, status: 'done' }).success).toBe(
            false,
        );
        expect(uploadSummarySchema.safeParse({ ...uploadSummary, sizeBytes: 0 }).success).toBe(
            false,
        );
        expect(uploadSummarySchema.safeParse({ ...uploadSummary, sizeBytes: 1.5 }).success).toBe(
            false,
        );
        expect(uploadSummarySchema.safeParse({ ...uploadSummary, contentUrl: '' }).success).toBe(
            false,
        );
        expect(
            uploadSummarySchema.safeParse({ ...uploadSummary, createdAt: '01/01/2026' }).success,
        ).toBe(false);
    });

    it('valida o destino de upload local e S3', () => {
        expect(uploadTargetSchema.parse(uploadTarget)).toEqual(uploadTarget);
        const s3Target = {
            ...uploadTarget,
            strategy: 's3',
            method: 'PUT',
            headers: { 'x-amz-acl': 'private' },
            expiresAt: '2026-01-01T12:00:00-03:00',
        };
        expect(uploadTargetSchema.parse(s3Target)).toEqual(s3Target);
    });

    it('rejeita destino com método ou estratégia inválidos', () => {
        expect(uploadTargetSchema.safeParse({ ...uploadTarget, method: 'POST' }).success).toBe(
            false,
        );
        expect(uploadTargetSchema.safeParse({ ...uploadTarget, strategy: 'gcs' }).success).toBe(
            false,
        );
        expect(uploadTargetSchema.safeParse({ ...uploadTarget, uploadUrl: '' }).success).toBe(
            false,
        );
    });

    it('valida respostas de início e conclusão do upload', () => {
        expect(
            initUploadResponseSchema.parse({ upload: uploadSummary, target: uploadTarget }),
        ).toEqual({ upload: uploadSummary, target: uploadTarget });

        expect(
            completeUploadResponseSchema.parse({
                upload: { ...uploadSummary, status: 'ready' },
            }).upload.status,
        ).toBe('ready');
    });

    it('rejeita respostas sem campos obrigatórios', () => {
        expect(initUploadResponseSchema.safeParse({ upload: uploadSummary }).success).toBe(false);
        expect(completeUploadResponseSchema.safeParse({}).success).toBe(false);
    });
});
