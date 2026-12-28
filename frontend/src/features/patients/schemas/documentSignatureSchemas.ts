import { z } from 'zod';

export const documentSignatureTargetTypeSchema = z.enum(['clinical_evolution', 'patient_document', 'budget_contract']);
export const documentSignatureMethodSchema = z.enum(['autentique', 'upload']);
export const documentSignatureStatusSchema = z.enum([
    'creating',
    'pending',
    'partially_signed',
    'signed',
    'rejected',
    'expired',
    'failed',
    'cancelled',
]);
export const documentSignatureSignerRoleSchema = z.enum(['patient', 'guardian', 'professional']);
export const documentSignatureSignerStatusSchema = z.enum([
    'pending',
    'viewed',
    'signed',
    'rejected',
    'failed',
]);

export const apiDocumentSignatureSignerSchema = z.object({
    id: z.string(),
    role: documentSignatureSignerRoleSchema,
    name: z.string(),
    phoneLast4: z.string().nullable(),
    status: documentSignatureSignerStatusSchema,
    signatureUrl: z.string().nullable(),
    waMeUrl: z.string().nullable(),
    sentAt: z.string().nullable(),
    viewedAt: z.string().nullable(),
    signedAt: z.string().nullable(),
    rejectedAt: z.string().nullable(),
    rejectionReason: z.string().nullable(),
});

export const apiDocumentSignatureSchema = z.object({
    id: z.string(),
    targetType: documentSignatureTargetTypeSchema,
    targetId: z.string(),
    documentType: z.string(),
    method: documentSignatureMethodSchema,
    status: documentSignatureStatusSchema,
    title: z.string(),
    originalFilename: z.string(),
    autentiqueSandbox: z.boolean(),
    whatsappDeliveryMode: z.enum(['system', 'wa_me']).default('system'),
    signedAt: z.string().nullable(),
    lastError: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    files: z.object({
        originalUrl: z.string().nullable(),
        signedUrl: z.string().nullable(),
        certificateUrl: z.string().nullable(),
    }),
    signers: z.array(apiDocumentSignatureSignerSchema),
});

export const documentSignatureResponseSchema = z.object({
    signature: apiDocumentSignatureSchema.nullable(),
});
