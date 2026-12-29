import { z } from 'zod';

export const uploadPurposeSchema = z.enum([
    'user_avatar',
    'patient_avatar',
    'document_signature_file',
    'patient_file',
    'budget_contract_file',
    'professional_council_document',
]);
export const uploadStatusSchema = z.enum(['pending', 'ready', 'claimed', 'deleted']);
export const uploadStorageDriverSchema = z.enum(['local', 's3']);

const isoTimestampSchema = z.iso.datetime({ offset: true });

export const uploadSummarySchema = z.object({
    id: z.uuid(),
    purpose: uploadPurposeSchema,
    status: uploadStatusSchema,
    originalFilename: z.string(),
    mimeType: z.string(),
    sizeBytes: z.number().int().positive(),
    contentUrl: z.string().min(1),
    expiresAt: isoTimestampSchema.nullable(),
    claimedAt: isoTimestampSchema.nullable(),
    createdAt: isoTimestampSchema,
});

export const uploadTargetSchema = z.object({
    strategy: uploadStorageDriverSchema,
    uploadUrl: z.string().min(1),
    method: z.literal('PUT'),
    headers: z.record(z.string(), z.string()),
    expiresAt: isoTimestampSchema,
});

export const initUploadResponseSchema = z.object({
    upload: uploadSummarySchema,
    target: uploadTargetSchema,
});

export const completeUploadResponseSchema = z.object({
    upload: uploadSummarySchema,
});

export type UploadSummary = z.infer<typeof uploadSummarySchema>;
export type UploadTarget = z.infer<typeof uploadTargetSchema>;
export type InitUploadResponse = z.infer<typeof initUploadResponseSchema>;
export type CompleteUploadResponse = z.infer<typeof completeUploadResponseSchema>;

export interface InitUploadPayload {
    purpose: z.infer<typeof uploadPurposeSchema>;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
}
