import { capitalizeWords } from '@/shared/utils/capitalizeWords';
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
    hideInExternalMessages: z.boolean(),
});

export type DepartmentFormValues = z.infer<typeof departmentSchema>;
