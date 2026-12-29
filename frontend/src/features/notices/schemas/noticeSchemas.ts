import { z } from 'zod';

export const noticeFormSchema = z
    .object({
        title: z
            .string()
            .trim()
            .min(2, 'O título do aviso deve ter no mínimo 2 caracteres.')
            .max(150, 'O título do aviso deve ter no máximo 150 caracteres.'),
        message: z
            .string()
            .trim()
            .min(1, 'A mensagem do aviso é obrigatória.')
            .max(5000, 'A mensagem do aviso deve ter no máximo 5000 caracteres.'),
        audienceType: z.enum(['all', 'departments', 'users']),
        departmentIds: z.array(z.string()),
        userIds: z.array(z.string()),
        isBlocking: z.boolean(),
        isActive: z.boolean(),
        expiresAt: z.string(),
    })
    .superRefine((data, ctx) => {
        if (data.audienceType === 'departments' && data.departmentIds.length === 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['departmentIds'],
                message: 'Selecione ao menos um departamento.',
            });
        }

        if (data.audienceType === 'users' && data.userIds.length === 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['userIds'],
                message: 'Selecione ao menos um usuário.',
            });
        }

        if (data.expiresAt) {
            const parsed = new Date(data.expiresAt);
            if (Number.isNaN(parsed.getTime())) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['expiresAt'],
                    message: 'Informe uma data e hora de expiração válidas.',
                });
            } else if (parsed.getTime() <= Date.now()) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['expiresAt'],
                    message: 'A data de expiração deve ser futura.',
                });
            }
        }
    });

export type NoticeFormValues = z.infer<typeof noticeFormSchema>;
