import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { z } from 'zod';

const optionalTrimmedQuery = (max: number, label: string) =>
    z
        .string()
        .trim()
        .max(max, `${label} deve ter no máximo ${max} caracteres.`)
        .optional()
        .transform((value) => (value === '' ? undefined : value));

const optionalTrimmedText = (max: number, label: string) =>
    z.preprocess(
        (value) => {
            if (typeof value === 'string') {
                const trimmed = value.trim();
                return trimmed === '' ? null : trimmed;
            }
            return value;
        },
        z.union([z.string().max(max, `${label} deve ter no máximo ${max} caracteres.`), z.null()]).optional(),
    );

const hexColorSchema = z
    .string({ message: 'Informe uma cor hexadecimal.' })
    .trim()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Informe uma cor hexadecimal válida (ex.: #F59E0B).');

const dentalFollowupStageSchema = z.enum(['pre_lab', 'sent', 'lab', 'scheduled', 'done'], {
    message: 'Etapa inválida.',
});

const optionalExpectedUpdatedAtSchema = z.iso.datetime({ message: 'expectedUpdatedAt deve ser uma data ISO válida.' }).optional();

const labelNameSchema = z
    .string({ message: 'O nome do rótulo é obrigatório.' })
    .trim()
    .min(2, 'O nome do rótulo deve ter no mínimo 2 caracteres.')
    .max(60, 'O nome do rótulo deve ter no máximo 60 caracteres.');

const laboratoryNameSchema = z
    .string({ message: 'O nome do laboratório é obrigatório.' })
    .trim()
    .min(2, 'O nome do laboratório deve ter no mínimo 2 caracteres.')
    .max(120, 'O nome do laboratório deve ter no máximo 120 caracteres.');

const optionalBooleanQuery = z.preprocess(
    (value) => {
        if (value === undefined || value === '') return undefined;
        if (value === true || value === 'true') return true;
        if (value === false || value === 'false') return false;
        return value;
    },
    z.boolean({ message: 'Valor booleano inválido.' }).optional(),
);

const optionalDateOnlySchema = z.iso.date({ message: 'Informe uma data válida (AAAA-MM-DD).' }).nullable().optional();

export const dentalFollowupsListQuerySchema = z.object({
    patient: optionalTrimmedQuery(120, 'O filtro de paciente'),
    treatment: optionalTrimmedQuery(120, 'O filtro de tratamento'),
    laboratory: optionalTrimmedQuery(120, 'O filtro de laboratório'),
    overdue: optionalBooleanQuery,
});

export const dentalFollowupUnapprovedBudgetsQuerySchema = createPaginationSchema(10, 100, 500).extend({
    patient: optionalTrimmedQuery(120, 'O filtro de paciente'),
    treatment: optionalTrimmedQuery(120, 'O filtro de tratamento'),
});

export const createDentalFollowupSchema = z.object({
    patientId: z.uuid('Selecione um paciente válido.'),
    professionalId: z.uuid('Selecione um profissional válido.'),
    serviceId: z.uuid('Selecione um serviço odontológico válido.'),
    description: z
        .string({ message: 'A descrição do serviço é obrigatória.' })
        .trim()
        .min(2, 'A descrição do serviço deve ter no mínimo 2 caracteres.')
        .max(5000, 'A descrição do serviço deve ter no máximo 5000 caracteres.'),
});

export const updateDentalFollowupSchema = z
    .object({
        patientId: z.uuid('Selecione um paciente válido.').optional(),
        professionalId: z.uuid('Selecione um profissional válido.').optional(),
        serviceId: z.uuid('Selecione um serviço odontológico válido.').optional(),
        description: z
            .string({ message: 'A descrição do serviço é obrigatória.' })
            .trim()
            .min(2, 'A descrição do serviço deve ter no mínimo 2 caracteres.')
            .max(5000, 'A descrição do serviço deve ter no máximo 5000 caracteres.')
            .optional(),
        labelId: z.uuid('Selecione um rótulo válido.').nullable().optional(),
        toothCodes: z.array(z.string().trim().min(1).max(2)).max(52, 'Máximo de 52 dentes por serviço.').optional(),
        regions: z
            .array(z.string().trim().min(1, 'A região não pode estar vazia.').max(120, 'A região deve ter no máximo 120 caracteres.'))
            .max(20, 'Máximo de 20 regiões por serviço.')
            .optional(),
        color: z
            .union([hexColorSchema, z.null(), z.literal('')])
            .optional()
            .transform((value) => (value === '' ? null : value)),
        laboratoryId: z.uuid('Selecione um laboratório válido.').nullable().optional(),
        labInstructions: optionalTrimmedText(5000, 'As instruções para o laboratório'),
        sentDate: optionalDateOnlySchema,
        deliveryDueDate: optionalDateOnlySchema,
        expectedUpdatedAt: optionalExpectedUpdatedAtSchema,
    })
    .refine(
        (data) =>
            data.patientId !== undefined ||
            data.professionalId !== undefined ||
            data.serviceId !== undefined ||
            data.description !== undefined ||
            data.labelId !== undefined ||
            data.toothCodes !== undefined ||
            data.regions !== undefined ||
            data.color !== undefined ||
            data.laboratoryId !== undefined ||
            data.labInstructions !== undefined ||
            data.sentDate !== undefined ||
            data.deliveryDueDate !== undefined,
        { message: 'Informe ao menos um campo para atualização.' },
    );

export const updateDentalFollowupStageSchema = z.object({
    stage: dentalFollowupStageSchema,
    sentDate: optionalDateOnlySchema,
    deliveryDueDate: optionalDateOnlySchema,
    expectedUpdatedAt: optionalExpectedUpdatedAtSchema,
});

export const updateDentalFollowupLinksSchema = z
    .object({
        appointmentId: z.uuid('Selecione uma consulta válida.').nullable().optional(),
        financialOrderId: z.uuid('Selecione um registro financeiro válido.').nullable().optional(),
    })
    .refine((data) => data.appointmentId !== undefined || data.financialOrderId !== undefined, {
        message: 'Informe ao menos um vínculo para atualização.',
    });

export const createDentalFollowupNoteSchema = z.object({
    content: z.string({ message: 'A anotação é obrigatória.' }).trim().min(1, 'A anotação não pode estar vazia.').max(5000, 'A anotação deve ter no máximo 5000 caracteres.'),
});

export const createDentalLabelSchema = z.object({
    name: labelNameSchema,
    color: hexColorSchema,
});

export const updateDentalLabelSchema = z
    .object({
        name: labelNameSchema.optional(),
        color: hexColorSchema.optional(),
    })
    .refine((data) => data.name !== undefined || data.color !== undefined, {
        message: 'Informe ao menos um campo para atualização.',
    });

export const createDentalLaboratorySchema = z.object({
    name: laboratoryNameSchema,
    whatsappPhone: z
        .string({ message: 'O WhatsApp do laboratório é obrigatório.' })
        .trim()
        .min(8, 'Informe um WhatsApp com DDD.')
        .max(30, 'O WhatsApp do laboratório deve ter no máximo 30 caracteres.'),
});

export const updateDentalLaboratorySchema = z
    .object({
        name: laboratoryNameSchema.optional(),
        whatsappPhone: z
            .string({ message: 'O WhatsApp do laboratório é obrigatório.' })
            .trim()
            .min(8, 'Informe um WhatsApp com DDD.')
            .max(30, 'O WhatsApp do laboratório deve ter no máximo 30 caracteres.')
            .optional(),
    })
    .refine((data) => data.name !== undefined || data.whatsappPhone !== undefined, {
        message: 'Informe ao menos um campo para atualização.',
    });

export type DentalFollowupsListQueryDTO = z.infer<typeof dentalFollowupsListQuerySchema>;
export type DentalFollowupUnapprovedBudgetsListQuery = z.infer<typeof dentalFollowupUnapprovedBudgetsQuerySchema>;
export type CreateDentalFollowupDTO = z.infer<typeof createDentalFollowupSchema>;
export type UpdateDentalFollowupDTO = z.infer<typeof updateDentalFollowupSchema>;
export type UpdateDentalFollowupStageDTO = z.infer<typeof updateDentalFollowupStageSchema>;
export type UpdateDentalFollowupLinksDTO = z.infer<typeof updateDentalFollowupLinksSchema>;
export type CreateDentalFollowupNoteDTO = z.infer<typeof createDentalFollowupNoteSchema>;
export type CreateDentalLabelDTO = z.infer<typeof createDentalLabelSchema>;
export type UpdateDentalLabelDTO = z.infer<typeof updateDentalLabelSchema>;
export type CreateDentalLaboratoryDTO = z.infer<typeof createDentalLaboratorySchema>;
export type UpdateDentalLaboratoryDTO = z.infer<typeof updateDentalLaboratorySchema>;
