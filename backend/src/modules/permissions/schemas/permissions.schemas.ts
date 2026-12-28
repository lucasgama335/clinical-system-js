import { createPaginationSchema } from '@/common/schemas/common.schemas';
import z from 'zod';

const permissionCodeField = z
    .string({ message: 'O código é obrigatório' })
    .trim()
    .toLowerCase()
    .max(150, 'O código deve ter no máximo 150 caracteres')
    .pipe(z.string().regex(/^[a-z0-9-]+:[a-z0-9-]+$/, 'Formato inválido. O código deve seguir o padrão recurso:ação (ex: users:create)'));

const permissionDescriptionField = z
    .string({ error: 'O campo description é obrigatório.' })
    .min(5, 'O campo description deve ao menos ter 5 caracteres')
    .max(500, 'O campo description deve ter no máximo 500 caracteres');

export const permissionsCreateSchema = z.object({
    code: permissionCodeField.nonoptional(),
    description: permissionDescriptionField.nonoptional(),
});

export const permissionsUpdateSchema = z.object({
    code: permissionCodeField.optional(),
    description: permissionDescriptionField.optional(),
});

export const permissionsListQuerySchema = createPaginationSchema().extend({
    code: z.string().trim().max(150, 'O filtro de código deve ter no máximo 150 caracteres').optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
});
export type PermissionsListQuery = z.infer<typeof permissionsListQuerySchema>;

export const permissionsCatalogQuerySchema = createPaginationSchema(25, 100).extend({
    search: z.string().trim().max(150, 'A busca deve ter no máximo 150 caracteres').optional(),
    resource: z
        .string()
        .trim()
        .toLowerCase()
        .max(150, 'O filtro de recurso deve ter no máximo 150 caracteres')
        .regex(/^[a-z0-9-]+$/, 'Recurso inválido. Use apenas letras minúsculas, números e hífen.')
        .optional(),
});
export type PermissionsCatalogQuery = z.infer<typeof permissionsCatalogQuerySchema>;
