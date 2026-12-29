import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { z } from 'zod';
import { richTextDocumentSchema } from './patient-budgets.schemas';

const templateNameSchema = z
    .string({ error: 'Informe o nome do modelo de contrato.' })
    .trim()
    .min(2, 'O nome do modelo deve ter pelo menos 2 caracteres.')
    .max(120, 'O nome do modelo deve ter no máximo 120 caracteres.');

const templateTitleSchema = z
    .string({ error: 'Informe o título do contrato.' })
    .trim()
    .min(2, 'O título deve ter pelo menos 2 caracteres.')
    .max(200, 'O título deve ter no máximo 200 caracteres.');

export const budgetContractTemplatesListQuerySchema = createPaginationSchema(20, 100, 500).extend({
    search: z
        .string()
        .trim()
        .max(120, 'O termo de busca deve ter no máximo 120 caracteres.')
        .transform((val) => (val === '' ? undefined : val))
        .optional(),
});

export const createBudgetContractTemplateSchema = z
    .object({
        name: templateNameSchema,
        title: templateTitleSchema,
        content: richTextDocumentSchema,
        allowPatientSignature: z.boolean().optional().default(false),
        allowProfessionalSignature: z.boolean().optional().default(false),
        isDefault: z.boolean().optional().default(false),
    })
    .strict();

export const updateBudgetContractTemplateSchema = z
    .object({
        name: templateNameSchema.optional(),
        title: templateTitleSchema.optional(),
        content: richTextDocumentSchema.optional(),
        allowPatientSignature: z.boolean().optional(),
        allowProfessionalSignature: z.boolean().optional(),
        isDefault: z.boolean().optional(),
        expectedUpdatedAt: z.iso
            .datetime({ offset: true, message: 'expectedUpdatedAt deve ser uma data ISO 8601 válida.' })
            .optional(),
    })
    .strict()
    .refine(
        (data) =>
            data.name !== undefined ||
            data.title !== undefined ||
            data.content !== undefined ||
            data.allowPatientSignature !== undefined ||
            data.allowProfessionalSignature !== undefined ||
            data.isDefault !== undefined,
        { message: 'Informe ao menos um campo para atualização.' },
    );

export type BudgetContractTemplatesListQuery = z.infer<typeof budgetContractTemplatesListQuerySchema>;
export type CreateBudgetContractTemplateDTO = z.infer<typeof createBudgetContractTemplateSchema>;
export type UpdateBudgetContractTemplateDTO = z.infer<typeof updateBudgetContractTemplateSchema>;
