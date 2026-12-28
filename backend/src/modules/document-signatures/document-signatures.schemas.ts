import z from 'zod';

export const documentSignatureDocumentParamsSchema = z.object({
    id: z.string().uuid('ID de paciente inválido.'),
    documentId: z.string().uuid('ID de documento inválido.'),
});

export const documentSignatureEvolutionParamsSchema = z.object({
    id: z.string().uuid('ID de paciente inválido.'),
    evolutionId: z.string().uuid('ID de evolução clínica inválido.'),
});

export const createDocumentSignatureSchema = z
    .object({
        includeProfessionalSignature: z.boolean().optional().default(false),
    })
    .strict();

export const uploadDocumentSignatureSchema = z
    .object({
        uploadId: z.string().uuid('ID de upload inválido.'),
    })
    .strict();

export type CreateDocumentSignatureDTO = z.infer<typeof createDocumentSignatureSchema>;
export type UploadDocumentSignatureDTO = z.infer<typeof uploadDocumentSignatureSchema>;

export const documentSignatureBudgetContractParamsSchema = z.object({
    id: z.string().uuid('ID de paciente inválido.'),
    budgetId: z.string().uuid('ID de orçamento inválido.'),
});
