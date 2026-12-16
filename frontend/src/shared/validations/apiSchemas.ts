import { z } from 'zod';

export const paginationMetaSchema = z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
});

export const cursorPaginationMetaSchema = z.object({
    limit: z.number(),
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
});

export const messageResponseSchema = z.object({
    message: z.string(),
});
