import { z } from 'zod';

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
