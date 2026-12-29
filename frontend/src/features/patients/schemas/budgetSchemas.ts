import { z } from 'zod';
import { apiDocumentSignatureSchema } from './documentSignatureSchemas';
import type {
    BudgetContractEditableSnapshot,
    BudgetDentalRegion,
    BudgetRichTextDocument,
    BudgetRichTextMark,
    BudgetRichTextNode,
} from '../types/budgets';

const categorySchema = z.enum(['consultation', 'exam', 'procedure', 'session']);
const serviceTypeSchema = z.enum([
    'medicina',
    'enfermagem',
    'psicologia',
    'nutricao',
    'fisioterapia',
    'farmacia',
    'fonoaudiologia',
    'biomedicina',
    'educacao_fisica',
    'servico_social',
    'biologia',
    'medicina_veterinaria',
    'radiologia',
    'quimica',
    'odontologia',
    'outro',
]);

const richTextMarkSchema: z.ZodType<BudgetRichTextMark> = z.object({
    type: z.enum(['bold', 'italic', 'underline']),
});

const richTextNodeSchema: z.ZodType<BudgetRichTextNode> = z.lazy(() =>
    z.object({
        type: z.string(),
        attrs: z.record(z.string(), z.unknown()).optional(),
        content: z.array(richTextNodeSchema).optional(),
        text: z.string().optional(),
        marks: z.array(richTextMarkSchema).optional(),
    }),
);

const richTextDocumentSchema: z.ZodType<BudgetRichTextDocument> = z.object({
    type: z.literal('doc'),
    content: z.array(richTextNodeSchema),
});

const dentalRegionSchema: z.ZodType<BudgetDentalRegion> = z.object({
    kind: z.enum(['tooth', 'region']),
    code: z.string(),
    priceCents: z.number().nullable(),
});

const budgetFinancialOrderSchema = z.object({
    id: z.string(),
    status: z.enum(['pending', 'partial', 'paid', 'cancelled']),
    grossTotalCents: z.number(),
    totalPaidCents: z.number(),
});

const budgetCapabilitiesSchema = z.object({
    canView: z.boolean(),
    canManage: z.boolean(),
});

const contractSnapshotSchema = z.object({
    patient: z.object({
        name: z.string(),
        cpf: z.string(),
        rg: z.string(),
        birthDate: z.string(),
        age: z.number().nullable(),
        email: z.string(),
        phone: z.string(),
        address: z.string(),
    }),
    guardian: z.object({
        name: z.string(),
        cpf: z.string(),
        phone: z.string(),
    }),
    professional: z.object({
        name: z.string(),
        cpf: z.string(),
        councilRegistration: z.string(),
    }),
    clinic: z.object({
        name: z.string(),
        cnpj: z.string(),
        phone: z.string(),
        address: z.string(),
    }),
    budget: z.object({
        number: z.number(),
        description: z.string(),
        issueDate: z.string(),
        dueDate: z.string().nullable(),
        subtotalCents: z.number(),
        discountCents: z.number(),
        totalCents: z.number(),
        treatments: z.array(
            z.object({
                serviceName: z.string(),
                professionalName: z.string(),
                regionsLabel: z.string(),
                totalPriceCents: z.number(),
            }),
        ),
        generatedAt: z.string(),
    }),
});

export const apiBudgetContractSchema = z.object({
    id: z.string(),
    budgetId: z.string(),
    patientId: z.string(),
    title: z.string(),
    content: richTextDocumentSchema,
    snapshot: contractSnapshotSchema,
    allowPatientSignature: z.boolean(),
    allowProfessionalSignature: z.boolean(),
    pdfUploadId: z.string().nullable(),
    pdfUrl: z.string().nullable(),
    generatedAt: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    signature: apiDocumentSignatureSchema
        .nullable()
        .optional()
        .transform((value) => value ?? null),
});

const budgetBaseSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    number: z.number(),
    description: z.string(),
    issueDate: z.string(),
    dueDate: z.string().nullable(),
    notes: z.string().nullable(),
    status: z.enum(['pending', 'approved', 'rejected']),
    responsibleProfessional: z.object({
        id: z.string().nullable(),
        name: z.string(),
        councilRegistration: z
            .string()
            .nullable()
            .optional()
            .transform((value) => value ?? null),
    }),
    subtotalCents: z.number(),
    discountCents: z.number(),
    totalCents: z.number(),
    itemsCount: z.number(),
    rejectionReason: z.string().nullable(),
    rejectedAt: z.string().nullable(),
    rejectedBy: z
        .object({ id: z.string().nullable(), name: z.string().nullable() })
        .nullable(),
    approvedAt: z.string().nullable(),
    approvedBy: z
        .object({ id: z.string().nullable(), name: z.string().nullable() })
        .nullable(),
    sourceBudgetId: z.string().nullable(),
    createdById: z.string().nullable(),
    createdByName: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    financialOrder: budgetFinancialOrderSchema.nullable(),
    capabilities: budgetCapabilitiesSchema,
    odontogramId: z.string().nullable(),
    hasDentalItems: z.boolean(),
    dentalFollowupCount: z.number(),
});

export const apiPatientBudgetSummarySchema = budgetBaseSchema.extend({
    contract: z
        .object({
            id: z.string(),
            generatedAt: z.string(),
            signature: apiDocumentSignatureSchema
                .nullable()
                .optional()
                .transform((value) => value ?? null),
        })
        .nullable(),
});

export const apiPatientBudgetItemSchema = z.object({
    id: z.string(),
    sortOrder: z.number(),
    serviceId: z.string().nullable(),
    serviceName: z.string(),
    category: categorySchema,
    serviceType: serviceTypeSchema.nullable(),
    professionalId: z.string().nullable(),
    professionalName: z.string(),
    singleValueForRegions: z.boolean(),
    totalPriceCents: z.number(),
    regions: z.array(dentalRegionSchema),
});

export const apiPatientBudgetDetailSchema = budgetBaseSchema.extend({
    items: z.array(apiPatientBudgetItemSchema),
    contract: apiBudgetContractSchema.nullable(),
});

export const patientBudgetsListResponseSchema = z.object({
    budgets: z.array(apiPatientBudgetSummarySchema),
});

export const patientBudgetResponseSchema = z.object({
    budget: apiPatientBudgetDetailSchema,
});

export const patientBudgetContractResponseSchema = z.object({
    contract: apiBudgetContractSchema.nullable(),
});

export const sendBudgetToDentalFollowupResponseSchema = z.object({
    budget: apiPatientBudgetDetailSchema,
    createdCount: z.number(),
    existingCount: z.number(),
    approvedNow: z.boolean(),
});

export const budgetContractTemplateSummarySchema = z.object({
    id: z.string(),
    name: z.string(),
    title: z.string(),
    allowPatientSignature: z.boolean(),
    allowProfessionalSignature: z.boolean(),
    isDefault: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const budgetContractTemplateSchema = budgetContractTemplateSummarySchema.extend({
    content: richTextDocumentSchema,
});

export const budgetContractTemplatesListResponseSchema = z.object({
    templates: z.array(budgetContractTemplateSummarySchema),
    meta: z.object({
        page: z.number(),
        limit: z.number(),
        total: z.number(),
        totalPages: z.number(),
    }),
});

export const budgetContractTemplateResponseSchema = z.object({
    template: budgetContractTemplateSchema,
});

export type EditableContractSnapshot = BudgetContractEditableSnapshot;
