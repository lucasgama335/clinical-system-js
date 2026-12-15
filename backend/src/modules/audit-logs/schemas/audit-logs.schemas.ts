import z from 'zod';
import { decodeAuditLogsCursor } from '../utils/audit-logs-cursor';

export const auditLogsListQuerySchema = z.object({
    limit: z.coerce
        .number()
        .int('O limite por página deve ser um número inteiro')
        .min(1, 'O limite mínimo por página é 1')
        .max(100, 'O limite máximo por página é 100')
        .default(20),
    cursor: z
        .string()
        .trim()
        .min(1, 'Cursor de paginação inválido.')
        .max(512, 'Cursor de paginação inválido.')
        .refine((value) => decodeAuditLogsCursor(value) !== null, {
            message: 'Cursor de paginação inválido.',
        })
        .optional(),
    actorId: z.uuid('O actorId informado não é um UUID válido.').optional(),
    subjectId: z.uuid('O subjectId informado não é um UUID válido.').optional(),
    entityType: z.string().trim().min(1).max(60).optional(),
    entityId: z.uuid('O entityId informado não é um UUID válido.').optional(),
    action: z.string().trim().toLowerCase().min(1).max(100).optional(),
    status: z.enum(['success', 'failure']).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
});

export type AuditLogsListQuery = z.infer<typeof auditLogsListQuerySchema>;
