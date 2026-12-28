import type { BudgetRichTextDocumentJson, BudgetRichTextNodeJson } from '@/database/schema';
import { parseIsoCalendarDate } from '../registration/patients.schemas';
import z from 'zod';

const emptyToNull = (val: unknown): unknown => (typeof val === 'string' && val.trim() === '' ? null : val);

const optionalNullableTrimmed = (maxLength: number, message: string) =>
    z.preprocess(emptyToNull, z.union([z.string().trim().max(maxLength, message), z.null()]).optional()).transform((value) => value ?? null);

const isoCalendarDateField = (label: string) =>
    z
        .string({ error: `${label} é obrigatório.` })
        .trim()
        .refine((value) => parseIsoCalendarDate(value) !== null, `${label} deve estar no formato válido AAAA-MM-DD.`);

const optionalNullableIsoDateField = (label: string) =>
    z.preprocess(
        emptyToNull,
        z
            .union([z.string().trim().refine((value) => parseIsoCalendarDate(value) !== null, `${label} deve estar no formato válido AAAA-MM-DD.`), z.null()])
            .optional(),
    ).transform((value) => value ?? null);

const currencyCentsField = z.number().int('O valor deve ser informado em centavos inteiros.').min(0, 'O valor não pode ser negativo.').max(100_000_000, 'O valor informado é muito alto.');

const expectedUpdatedAtSchema = z.iso.datetime({ offset: true, message: 'expectedUpdatedAt deve ser uma data ISO 8601 válida.' }).optional();

export const dentalRegionSchema = z.object({
    kind: z.enum(['tooth', 'region'], { error: 'Tipo de região odontológica inválido.' }),
    code: z.string().trim().min(1, 'Informe o código da região.').max(20, 'Código de região inválido.'),
    priceCents: currencyCentsField.nullable().optional(),
});

export const budgetItemInputSchema = z
    .object({
        serviceId: z.string().uuid('Serviço clínico inválido.'),
        professionalId: z.string().uuid('Profissional realizante inválido.'),
        singleValueForRegions: z.boolean().optional().default(true),
        totalPriceCents: currencyCentsField.nullable().optional(),
        regions: z.array(dentalRegionSchema).max(120, 'Selecione no máximo 120 dentes/regiões por serviço.').optional().default([]),
    })
    .strict()
    .superRefine((item, ctx) => {
        const seen = new Set<string>();
        item.regions.forEach((region, index) => {
            const key = `${region.kind}:${region.code}`;
            if (seen.has(key)) {
                ctx.addIssue({ code: 'custom', path: ['regions', index, 'code'], message: 'Esta região foi selecionada mais de uma vez no mesmo serviço.' });
            }
            seen.add(key);
            if (region.kind === 'tooth' && !/^\d{2}$/.test(region.code)) {
                ctx.addIssue({ code: 'custom', path: ['regions', index, 'code'], message: 'Código de dente deve seguir o padrão FDI com 2 dígitos.' });
            }
        });
    });

const budgetBaseObjectSchema = z.object({
    description: z
        .string({ error: 'A descrição do orçamento é obrigatória.' })
        .trim()
        .min(2, 'A descrição deve ter pelo menos 2 caracteres.')
        .max(200, 'A descrição deve ter no máximo 200 caracteres.'),
    issueDate: isoCalendarDateField('A data do orçamento'),
    dueDate: optionalNullableIsoDateField('O vencimento'),
    notes: optionalNullableTrimmed(1000, 'As observações devem ter no máximo 1000 caracteres.'),
    responsibleProfessionalId: z.string().uuid('Selecione o profissional responsável pelo orçamento.'),
    discountCents: currencyCentsField.optional().default(0),
    items: z.array(budgetItemInputSchema).min(1, 'Adicione pelo menos um serviço ao orçamento.').max(100, 'Um orçamento pode conter no máximo 100 serviços.'),
});

function refineBudgetDatesAndItems<T extends z.infer<typeof budgetBaseObjectSchema>>(data: T, ctx: z.RefinementCtx): void {
    if (data.dueDate && data.dueDate < data.issueDate) {
        ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'O vencimento deve ser igual ou posterior à data do orçamento.' });
    }
    data.items.forEach((item, index) => {
        const hasRegions = item.regions.length > 0;
        if (!hasRegions && item.totalPriceCents === null) {
            ctx.addIssue({ code: 'custom', path: ['items', index, 'totalPriceCents'], message: 'Informe o valor do serviço.' });
        }
        if (item.singleValueForRegions === false) {
            const missingPriceIndex = item.regions.findIndex((region) => region.priceCents === null || region.priceCents === undefined);
            if (hasRegions && missingPriceIndex >= 0) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['items', index, 'regions', missingPriceIndex, 'priceCents'],
                    message: 'Informe o valor de cada região quando o valor único estiver desativado.',
                });
            }
        }
    });
}

export const createPatientBudgetSchema = budgetBaseObjectSchema.superRefine(refineBudgetDatesAndItems);

export const updatePatientBudgetSchema = budgetBaseObjectSchema
    .extend({
        expectedUpdatedAt: expectedUpdatedAtSchema,
    })
    .superRefine(refineBudgetDatesAndItems);

export const rejectPatientBudgetSchema = z
    .object({
        reason: optionalNullableTrimmed(500, 'O motivo da reprovação deve ter no máximo 500 caracteres.'),
    })
    .strict();

export const patientBudgetParamsSchema = z.object({
    id: z.string().uuid('ID de paciente inválido.'),
    budgetId: z.string().uuid('ID de orçamento inválido.'),
});

const richTextMarkSchema = z
    .object({
        type: z.enum(['bold', 'italic', 'underline']),
    })
    .strict();

const richTextNodeSchema: z.ZodType<BudgetRichTextNodeJson> = z.lazy(() =>
    z
        .object({
            type: z.enum(['doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'hardBreak', 'text']),
            attrs: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
            content: z.array(richTextNodeSchema).optional(),
            text: z.string().max(50_000, 'O texto do contrato é muito longo.').optional(),
            marks: z.array(richTextMarkSchema).max(3).optional(),
        })
        .strict(),
);

function isRichTextDocument(value: unknown): value is BudgetRichTextDocumentJson {
    if (!value || typeof value !== 'object') return false;
    const doc = value as { type?: unknown; content?: unknown };
    return doc.type === 'doc' && Array.isArray(doc.content);
}

function countRichTextNodesAndChars(node: BudgetRichTextNodeJson, accumulator: { nodes: number; chars: number }): void {
    accumulator.nodes += 1;
    if (typeof node.text === 'string') accumulator.chars += node.text.length;
    if (Array.isArray(node.content)) {
        for (const child of node.content) {
            countRichTextNodesAndChars(child, accumulator);
        }
    }
}

export const richTextDocumentSchema = z
    .custom<BudgetRichTextDocumentJson>(isRichTextDocument, 'Conteúdo do contrato inválido.')
    .superRefine((value, ctx) => {
        const parsed = z.object({ type: z.literal('doc'), content: z.array(richTextNodeSchema).min(1, 'Informe o conteúdo do contrato.') }).safeParse(value);
        if (!parsed.success) {
            for (const issue of parsed.error.issues) {
                ctx.addIssue({ code: 'custom', message: issue.message });
            }
            return;
        }
        const accumulator = { nodes: 0, chars: 0 };
        countRichTextNodesAndChars(value, accumulator);
        if (accumulator.nodes > 4000) {
            ctx.addIssue({ code: 'custom', message: 'O contrato possui estrutura grande demais.' });
        }
        if (accumulator.chars > 80_000) {
            ctx.addIssue({ code: 'custom', message: 'O texto do contrato é muito longo.' });
        }
    });

const contractText = (maxLength: number, message: string) => z.string().trim().max(maxLength, message).default('');

const contractSnapshotSchema = z
    .object({
        patient: z
            .object({
                name: contractText(180, 'Nome do paciente muito longo.'),
                cpf: contractText(20, 'CPF do paciente muito longo.'),
                rg: contractText(30, 'RG do paciente muito longo.'),
                birthDate: contractText(10, 'Data de nascimento inválida.'),
                email: contractText(254, 'E-mail do paciente muito longo.'),
                phone: contractText(30, 'Telefone do paciente muito longo.'),
                address: contractText(400, 'Endereço do paciente muito longo.'),
            })
            .strict(),
        guardian: z
            .object({
                name: contractText(180, 'Nome do responsável muito longo.'),
                cpf: contractText(20, 'CPF do responsável muito longo.'),
                phone: contractText(30, 'Telefone do responsável muito longo.'),
            })
            .strict(),
        professional: z
            .object({
                name: contractText(180, 'Nome do profissional muito longo.'),
                cpf: contractText(20, 'CPF do profissional muito longo.'),
                councilRegistration: contractText(80, 'Registro profissional muito longo.'),
            })
            .strict(),
        clinic: z
            .object({
                name: contractText(180, 'Nome da clínica muito longo.'),
                cnpj: contractText(30, 'CNPJ da clínica muito longo.'),
                phone: contractText(30, 'Telefone da clínica muito longo.'),
                address: contractText(400, 'Endereço da clínica muito longo.'),
            })
            .strict(),
    })
    .strict();

export const savePatientBudgetContractSchema = z
    .object({
        title: z
            .string({ error: 'Informe o título do contrato.' })
            .trim()
            .min(2, 'O título deve ter pelo menos 2 caracteres.')
            .max(200, 'O título deve ter no máximo 200 caracteres.'),
        content: richTextDocumentSchema,
        allowPatientSignature: z.boolean().optional().default(false),
        allowProfessionalSignature: z.boolean().optional().default(false),
        snapshot: contractSnapshotSchema,
        expectedUpdatedAt: expectedUpdatedAtSchema,
    })
    .strict();

export type CreatePatientBudgetDTO = z.infer<typeof createPatientBudgetSchema>;
export type UpdatePatientBudgetDTO = z.infer<typeof updatePatientBudgetSchema>;
export type RejectPatientBudgetDTO = z.infer<typeof rejectPatientBudgetSchema>;
export type SavePatientBudgetContractDTO = z.infer<typeof savePatientBudgetContractSchema>;
