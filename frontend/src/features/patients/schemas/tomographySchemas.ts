import { z } from 'zod';

const uploadedBySchema = z.object({
    id: z.string().nullable(),
    name: z.string(),
});

export const patientTomographyViewSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    studyInstanceUid: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    modality: z.string().nullable(),
    studyDate: z.string().nullable(),
    bodyPartExamined: z.string().nullable(),
    dicomPatientName: z.string().nullable(),
    dicomPatientId: z.string().nullable(),
    hasPatientDataMismatch: z.boolean(),
    seriesCount: z.number().int().nonnegative(),
    instanceCount: z.number().int().nonnegative(),
    totalSizeBytes: z.number().nonnegative(),
    uploadedBy: uploadedBySchema.nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const patientTomographyInstanceSchema = z.object({
    id: z.string(),
    instanceNumber: z.number().int().nullable(),
    imagePositionPatient: z.array(z.number()).nullable(),
});

export const patientTomographySeriesSchema = z.object({
    id: z.string(),
    seriesInstanceUid: z.string(),
    description: z.string().nullable(),
    protocolName: z.string().nullable(),
    modality: z.string().nullable(),
    seriesNumber: z.number().int().nullable(),
    bodyPartExamined: z.string().nullable(),
    sliceThickness: z.number().nullable(),
    rows: z.number().int().nullable(),
    columns: z.number().int().nullable(),
    instanceCount: z.number().int().nonnegative(),
    instances: z.array(patientTomographyInstanceSchema),
});

export const tomographyAnnotationPointSchema = z.tuple([z.number(), z.number(), z.number()]);

export const tomographyAnnotationViewSchema = z.enum([
    'stack',
    'axial',
    'sagittal',
    'coronal',
]);

export const tomographyAnnotationToolSchema = z.enum(['pen', 'rect', 'ellipse', 'arrow', 'text']);

const tomographyAnnotationBaseSchema = z.object({
    id: z.string(),
    seriesId: z.string(),
    view: tomographyAnnotationViewSchema,
    sliceIndex: z.number().int().nonnegative(),
    color: z.string(),
    lineWidth: z.number().positive(),
});

export const tomographyAnnotationSchema = z.discriminatedUnion('tool', [
    tomographyAnnotationBaseSchema.extend({
        tool: z.literal('pen'),
        points: z.array(tomographyAnnotationPointSchema).min(2),
    }),
    tomographyAnnotationBaseSchema.extend({
        tool: z.literal('rect'),
        start: tomographyAnnotationPointSchema,
        end: tomographyAnnotationPointSchema,
    }),
    tomographyAnnotationBaseSchema.extend({
        tool: z.literal('ellipse'),
        start: tomographyAnnotationPointSchema,
        end: tomographyAnnotationPointSchema,
    }),
    tomographyAnnotationBaseSchema.extend({
        tool: z.literal('arrow'),
        start: tomographyAnnotationPointSchema,
        end: tomographyAnnotationPointSchema,
    }),
    tomographyAnnotationBaseSchema.extend({
        tool: z.literal('text'),
        point: tomographyAnnotationPointSchema,
        text: z.string(),
        fontSize: z.number().positive(),
    }),
]);

export const patientTomographyDetailSchema = patientTomographyViewSchema
    .omit({ seriesCount: true, instanceCount: true })
    .extend({
        series: z.array(patientTomographySeriesSchema),
        annotations: z.array(tomographyAnnotationSchema),
    });

export const savePatientTomographyAnnotationsResponseSchema = z.object({
    annotations: z.array(tomographyAnnotationSchema),
});

export const patientTomographiesListResponseSchema = z.object({
    tomographies: z.array(patientTomographyViewSchema),
    meta: z.object({
        page: z.number().int().positive(),
        limit: z.number().int().positive(),
        total: z.number().int().nonnegative(),
        totalPages: z.number().int().positive(),
    }),
});

export const patientTomographyDetailResponseSchema = z.object({
    tomography: patientTomographyDetailSchema,
});

export const patientTomographyImportStatusSchema = z.enum([
    'pending_upload',
    'queued',
    'processing',
    'completed',
    'failed',
    'cancelled',
]);

export const patientTomographyImportViewSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    status: patientTomographyImportStatusSchema,
    title: z.string(),
    originalFilename: z.string(),
    errorCode: z.string().nullable(),
    errorMessage: z.string().nullable(),
    resultSummary: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    completedAt: z.string().nullable(),
    expiresAt: z.string().nullable(),
});

export const patientTomographyUploadTargetSchema = z.object({
    strategy: z.enum(['local', 's3']),
    uploadUrl: z.string(),
    method: z.literal('PUT'),
    headers: z.record(z.string(), z.string()),
    expiresAt: z.string(),
});

export const createPatientTomographyImportResponseSchema = z.object({
    import: patientTomographyImportViewSchema,
    target: patientTomographyUploadTargetSchema,
});

export const completePatientTomographyImportResponseSchema = z.object({
    import: patientTomographyImportViewSchema,
});

export const patientTomographyImportsResponseSchema = z.object({
    imports: z.array(patientTomographyImportViewSchema),
});

export type PatientTomographyView = z.infer<typeof patientTomographyViewSchema>;
export type PatientTomographyDetail = z.infer<typeof patientTomographyDetailSchema>;
export type PatientTomographySeries = z.infer<typeof patientTomographySeriesSchema>;
export type PatientTomographyInstance = z.infer<typeof patientTomographyInstanceSchema>;
export type PatientTomographyImportView = z.infer<typeof patientTomographyImportViewSchema>;
export type PatientTomographyUploadTarget = z.infer<typeof patientTomographyUploadTargetSchema>;
export type PatientTomographyImportStatus = z.infer<typeof patientTomographyImportStatusSchema>;
export type TomographyAnnotation = z.infer<typeof tomographyAnnotationSchema>;
export type TomographyAnnotationPoint = z.infer<typeof tomographyAnnotationPointSchema>;
export type TomographyAnnotationTool = z.infer<typeof tomographyAnnotationToolSchema>;
export type TomographyAnnotationView = z.infer<typeof tomographyAnnotationViewSchema>;
