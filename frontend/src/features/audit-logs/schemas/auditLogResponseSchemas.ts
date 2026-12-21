import { cursorPaginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';

export const apiAuditLogSchema = z.object({
    id: z.string(),
    actorId: z.string().nullable(),
    actorName: z
        .string()
        .nullable()
        .optional()
        .transform((value) => value ?? null),
    actorEmail: z
        .string()
        .nullable()
        .optional()
        .transform((value) => value ?? null),
    action: z.string(),
    status: z.enum(['success', 'failure']),
    entityType: z.string(),
    entityId: z.string().nullable(),
    subjectId: z.string().nullable(),
    metadata: z.record(z.string(), z.unknown()).nullable(),
    ipAddress: z.string().nullable(),
    userAgent: z.string().nullable(),
    requestId: z.string().nullable(),
    createdAt: z.string(),
});

export const cursorPaginatedAuditLogsResponseSchema = z.object({
    logs: z.array(apiAuditLogSchema),
    meta: cursorPaginationMetaSchema,
});
