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

const permissionTemplateNameField = z
    .string({ error: 'O nome do modelo é obrigatório.' })
    .trim()
    .min(2, 'O nome do modelo deve ter no mínimo 2 caracteres.')
    .max(100, 'O nome do modelo deve ter no máximo 100 caracteres.');

const permissionTemplateDescriptionField = z
    .preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
        z
            .union([
                z
                    .string()
                    .trim()
                    .max(500, 'A descrição do modelo deve ter no máximo 500 caracteres.'),
                z.null(),
            ])
            .optional(),
    );

const permissionTemplateIdsField = z
    .array(z.uuid('Cada ID de permissão deve ser um UUID válido.'))
    .min(1, 'Selecione ao menos uma permissão para o modelo.')
    .max(100, 'Máximo de 100 permissões por modelo.');

export const permissionTemplatesListQuerySchema = createPaginationSchema(20, 100).extend({
    search: z.string().trim().max(100, 'A busca deve ter no máximo 100 caracteres').optional(),
});
export type PermissionTemplatesListQuery = z.infer<typeof permissionTemplatesListQuerySchema>;

export const permissionTemplateCreateSchema = z.object({
    name: permissionTemplateNameField.nonoptional(),
    description: permissionTemplateDescriptionField,
    permissionIds: permissionTemplateIdsField.nonoptional(),
});
export type CreatePermissionTemplateDTO = z.infer<typeof permissionTemplateCreateSchema>;

export const permissionTemplateUpdateSchema = z
    .object({
        name: permissionTemplateNameField.optional(),
        description: permissionTemplateDescriptionField,
        permissionIds: permissionTemplateIdsField.optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });
export type UpdatePermissionTemplateDTO = z.infer<typeof permissionTemplateUpdateSchema>;
