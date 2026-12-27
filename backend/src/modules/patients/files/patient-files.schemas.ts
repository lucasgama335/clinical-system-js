import z from 'zod';

export const PATIENT_FILE_KINDS = ['image', 'pdf', 'docx'] as const;

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const optionalNullableTitleSchema = z
    .preprocess(
        emptyStringToNull,
        z.union([
            z
                .string({ error: 'O título do arquivo deve ser um texto.' })
                .trim()
                .max(200, 'O título do arquivo deve ter no máximo 200 caracteres.'),
            z.null(),
        ]).optional(),
    )
    .transform((value) => value ?? null);

const optionalNullableDescriptionSchema = z
    .preprocess(
        emptyStringToNull,
        z.union([
            z
                .string({ error: 'A descrição do arquivo deve ser um texto.' })
                .trim()
                .max(1000, 'A descrição do arquivo deve ter no máximo 1000 caracteres.'),
            z.null(),
        ]).optional(),
    )
    .transform((value) => value ?? null);

export const createPatientFileSchema = z
    .object({
        uploadId: z.uuid('ID de upload inválido.'),
        title: optionalNullableTitleSchema,
        description: optionalNullableDescriptionSchema,
    })
    .strict();

export const patientFileParamsSchema = z.object({
    id: z.uuid('ID de paciente inválido.'),
    fileId: z.uuid('ID de arquivo inválido.'),
});

export const patientFilesListQuerySchema = z.object({
    search: z
        .preprocess(
            emptyStringToNull,
            z.union([
                z.string().trim().max(120, 'A busca deve ter no máximo 120 caracteres.'),
                z.null(),
            ]).optional(),
        )
        .transform((value) => value ?? undefined),
    kind: z.preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
        z.enum(PATIENT_FILE_KINDS, { error: 'Tipo de arquivo inválido.' }).optional(),
    ),
    page: z.coerce.number().int().min(1, 'A página deve ser maior ou igual a 1.').default(1),
    limit: z.coerce
        .number()
        .int()
        .min(1, 'O limite deve ser no mínimo 1.')
        .max(100, 'O limite deve ser no máximo 100.')
        .default(20),
});

export type CreatePatientFileDTO = z.infer<typeof createPatientFileSchema>;
export type PatientFileParams = z.infer<typeof patientFileParamsSchema>;
export type PatientFilesListQuery = z.infer<typeof patientFilesListQuerySchema>;
