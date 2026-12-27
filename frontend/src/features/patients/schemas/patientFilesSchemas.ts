import { z } from 'zod';

export const patientFileKindSchema = z.enum(['image', 'pdf', 'docx']);

export const patientFileViewSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    uploadId: z.string(),
    title: z.string().nullable(),
    description: z.string().nullable(),
    originalFilename: z.string(),
    mimeType: z.string(),
    kind: patientFileKindSchema,
    sizeBytes: z.number().int().nonnegative(),
    contentUrl: z.string(),
    uploadedBy: z
        .object({
            id: z.string().nullable(),
            name: z.string(),
        })
        .nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const patientFilesListResponseSchema = z.object({
    files: z.array(patientFileViewSchema),
    meta: z.object({
        page: z.number().int().positive(),
        limit: z.number().int().positive(),
        total: z.number().int().nonnegative(),
        totalPages: z.number().int().positive(),
    }),
});

export const patientFileResponseSchema = z.object({
    file: patientFileViewSchema,
});

export type PatientFileKind = z.infer<typeof patientFileKindSchema>;
export type ApiPatientFile = z.infer<typeof patientFileViewSchema>;
export type PatientFilesListResponse = z.infer<typeof patientFilesListResponseSchema>;

export interface PatientFilesFilterParams {
    search?: string;
    kind?: PatientFileKind;
    page?: number;
    limit?: number;
}
