import { createPaginationSchema } from '@/common/schemas/common.schemas';
import z from 'zod';

export const patientTomographiesListQuerySchema = createPaginationSchema(10, 50, 1000);

export const patientTomographyParamsSchema = z.object({
    id: z.uuid('ID de paciente inválido.'),
    tomographyId: z.uuid('ID de tomografia inválido.'),
});

export const patientTomographyInstanceParamsSchema = z.object({
    id: z.uuid('ID de paciente inválido.'),
    tomographyId: z.uuid('ID de tomografia inválido.'),
    instanceId: z.uuid('ID de instância DICOM inválido.'),
});

export const patientTomographyImportParamsSchema = z.object({
    id: z.uuid('ID de paciente inválido.'),
    importId: z.uuid('ID de importação inválido.'),
});

export const createPatientTomographyImportSchema = z
    .object({
        title: z
            .string({ error: 'Informe o título da tomografia.' })
            .trim()
            .min(2, 'O título da tomografia deve ter pelo menos 2 caracteres.')
            .max(200, 'O título da tomografia deve ter no máximo 200 caracteres.'),
        originalFilename: z
            .string({ error: 'Informe o nome do arquivo.' })
            .trim()
            .min(1, 'O nome do arquivo não pode estar vazio.')
            .max(255, 'O nome do arquivo deve ter no máximo 255 caracteres.')
            .refine((value) => !value.includes('\0'), 'O nome do arquivo contém caracteres inválidos.'),
        sizeBytes: z
            .number({ error: 'Informe o tamanho do arquivo em bytes.' })
            .int('O tamanho do arquivo deve ser um número inteiro.')
            .positive('O tamanho do arquivo deve ser maior que zero.'),
    })
    .strict();

export const updatePatientTomographySchema = z
    .object({
        title: z
            .string({ error: 'Informe o título da tomografia.' })
            .trim()
            .min(2, 'O título da tomografia deve ter pelo menos 2 caracteres.')
            .max(200, 'O título da tomografia deve ter no máximo 200 caracteres.'),
    })
    .strict();

const tomographyAnnotationPointSchema = z.tuple([z.number(), z.number(), z.number()]);

const tomographyAnnotationBaseSchema = z.object({
    id: z.string().trim().min(1).max(100),
    seriesId: z.uuid('ID de s\u00e9rie inv\u00e1lido.'),
    view: z.enum(['stack', 'axial', 'sagittal', 'coronal']),
    sliceIndex: z.number().int().min(0),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor da anota\u00e7\u00e3o inv\u00e1lida.'),
    lineWidth: z.number().min(1).max(20),
});

export const patientTomographyAnnotationSchema = z.discriminatedUnion('tool', [
    tomographyAnnotationBaseSchema
        .extend({
            tool: z.literal('pen'),
            points: z.array(tomographyAnnotationPointSchema).min(2).max(3000),
        })
        .strict(),
    tomographyAnnotationBaseSchema
        .extend({
            tool: z.literal('rect'),
            start: tomographyAnnotationPointSchema,
            end: tomographyAnnotationPointSchema,
        })
        .strict(),
    tomographyAnnotationBaseSchema
        .extend({
            tool: z.literal('ellipse'),
            start: tomographyAnnotationPointSchema,
            end: tomographyAnnotationPointSchema,
        })
        .strict(),
    tomographyAnnotationBaseSchema
        .extend({
            tool: z.literal('arrow'),
            start: tomographyAnnotationPointSchema,
            end: tomographyAnnotationPointSchema,
        })
        .strict(),
    tomographyAnnotationBaseSchema
        .extend({
            tool: z.literal('text'),
            point: tomographyAnnotationPointSchema,
            text: z.string().trim().min(1).max(200),
            fontSize: z.number().min(8).max(96),
        })
        .strict(),
]);

export const updatePatientTomographyAnnotationsSchema = z
    .object({
        annotations: z.array(patientTomographyAnnotationSchema).max(500),
        expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(),
    })
    .strict();

export const patientTomographyImportsListQuerySchema = z.object({
    active: z
        .enum(['true', 'false'])
        .optional()
        .transform((value) => value === 'true'),
});

export type PatientTomographiesListQuery = z.infer<typeof patientTomographiesListQuerySchema>;
export type PatientTomographyParams = z.infer<typeof patientTomographyParamsSchema>;
export type PatientTomographyInstanceParams = z.infer<typeof patientTomographyInstanceParamsSchema>;
export type PatientTomographyImportParams = z.infer<typeof patientTomographyImportParamsSchema>;
export type CreatePatientTomographyImportDTO = z.infer<typeof createPatientTomographyImportSchema>;
export type UpdatePatientTomographyDTO = z.infer<typeof updatePatientTomographySchema>;
export type UpdatePatientTomographyAnnotationsDTO = z.infer<typeof updatePatientTomographyAnnotationsSchema>;
export type PatientTomographyAnnotationDTO = z.infer<typeof patientTomographyAnnotationSchema>;
export type PatientTomographyImportsListQuery = z.infer<typeof patientTomographyImportsListQuerySchema>;
