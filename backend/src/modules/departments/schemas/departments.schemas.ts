import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { capitalizeWords } from '@/common/utils/capitalize-words';
import z from 'zod';

const departmentPermissionsArraySchema = z.array(z.uuid('Cada ID de permissão deve ser um UUID válido.')).max(100, 'Máximo de 100 permissões permitidas.').optional();

const departmentNameSchema = z
    .string({ message: 'O nome do departamento é obrigatório.' })
    .transform((val) => capitalizeWords(val))
    .pipe(
        z
            .string({ message: 'O nome do departamento é obrigatório.' })
            .min(2, 'O nome do departamento deve ter no mínimo 2 caracteres.')
            .max(100, 'O nome do departamento deve ter no máximo 100 caracteres.'),
    );

const departmentDescriptionSchema = z
    .string()
    .transform((val) => {
        const formatted = capitalizeWords(val);
        return formatted.length === 0 ? '' : formatted;
    })
    .pipe(z.string().max(500, 'A descrição deve ter no máximo 500 caracteres.'))
    .optional()
    .nullable();

const hideInExternalMessagesSchema = z.boolean().optional();

export const departmentsCreateSchema = z.object({
    name: departmentNameSchema,
    description: departmentDescriptionSchema,
    permissions: departmentPermissionsArraySchema,
    hideInExternalMessages: hideInExternalMessagesSchema,
});

export const departmentsUpdateSchema = z
    .object({
        name: departmentNameSchema.optional(),
        description: departmentDescriptionSchema,
        permissions: departmentPermissionsArraySchema,
        hideInExternalMessages: hideInExternalMessagesSchema,
    })
    .refine((data) => data.name !== undefined || data.description !== undefined || data.permissions !== undefined || data.hideInExternalMessages !== undefined, {
        message: 'Nenhum campo foi enviado para atualização.',
    });

export const departmentsListQuerySchema = createPaginationSchema().extend({
    name: z.string().trim().max(100).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
});
export type DepartmentsListQuery = z.infer<typeof departmentsListQuerySchema>;
