import { createPaginationSchema } from '@/common/schemas/common.schemas';
import z from 'zod';

const departmentPermissionsArraySchema = z.array(z.uuid('Cada ID de permissão deve ser um UUID válido.')).max(100, 'Máximo de 100 permissões permitidas.').optional();

export const departmentsCreateSchema = z.object({
    name: z
        .string({ message: 'O nome do departamento é obrigatório.' })
        .trim()
        .min(2, 'O nome do departamento deve ter no mínimo 2 caracteres.')
        .max(100, 'O nome do departamento deve ter no máximo 100 caracteres.')
        .nonoptional(),

    description: z.string().trim().max(500, 'A descrição deve ter no máximo 500 caracteres.').optional().nullable(),

    permissions: departmentPermissionsArraySchema,
});

export const departmentsUpdateSchema = z
    .object({
        name: z
            .string({ message: 'O nome do departamento é obrigatório.' })
            .trim()
            .min(2, 'O nome do departamento deve ter no mínimo 2 caracteres.')
            .max(100, 'O nome do departamento deve ter no máximo 100 caracteres.')
            .optional(),

        description: z.string().trim().max(500, 'A descrição deve ter no máximo 500 caracteres.').optional().nullable(),

        permissions: departmentPermissionsArraySchema,
    })
    .refine((data) => data.name !== undefined || data.description !== undefined || data.permissions !== undefined, {
        message: 'Nenhum campo foi enviado para atualização.',
    });

export const departmentsListQuerySchema = createPaginationSchema().extend({
    name: z.string().trim().max(100).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
});
export type DepartmentsListQuery = z.infer<typeof departmentsListQuerySchema>;
