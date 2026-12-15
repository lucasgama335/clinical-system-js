import { capitalizeWords } from '@/utils/capitalizeWords';
import { z } from 'zod';

export const departmentSchema = z.object({
    name: z
        .string()
        .transform((val) => capitalizeWords(val))
        .pipe(
            z
                .string()
                .min(2, 'O nome do departamento deve ter no mínimo 2 caracteres.')
                .max(100, 'O nome do departamento deve ter no máximo 100 caracteres.'),
        ),
    description: z
        .string()
        .transform((val) => capitalizeWords(val))
        .pipe(z.string().max(500, 'A descrição deve ter no máximo 500 caracteres.')),
    permissions: z.array(z.uuid('Cada ID de permissão deve ser um UUID válido.')),
});

export type DepartmentFormValues = z.infer<typeof departmentSchema>;

export const permissionSchema = z.object({
    code: z
        .string()
        .trim()
        .toLowerCase()
        .regex(
            /^[a-z0-9-]+:[a-z0-9-]+$/,
            'Use o padrão recurso:ação em minúsculas (ex.: users:create).',
        ),
    description: z
        .string()
        .trim()
        .min(5, 'A descrição deve ter pelo menos 5 caracteres.')
        .max(255, 'Use no máximo 255 caracteres.'),
});

export type PermissionFormValues = z.infer<typeof permissionSchema>;

export const roleSchema = z.object({
    name: z
        .string()
        .trim()
        .min(3, 'O nome do perfil deve ter ao menos 3 caracteres.')
        .max(48, 'Use no máximo 48 caracteres.'),
    code: z
        .string()
        .trim()
        .toLowerCase()
        .regex(
            /^[a-z][a-z0-9_-]{2,24}$/,
            'Use letras minúsculas, números ou hífen (ex.: gestor-ti).',
        ),
    description: z
        .string()
        .trim()
        .min(8, 'Descreva brevemente o escopo deste perfil.')
        .max(180, 'Use no máximo 180 caracteres.'),
});

export type RoleFormValues = z.infer<typeof roleSchema>;