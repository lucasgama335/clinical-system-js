import { paginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';

export const noticeAudienceDepartmentSchema = z.object({
    id: z.string(),
    name: z.string(),
});

export const noticeAudienceUserSchema = z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
});

export const apiNoticeSchema = z.object({
    id: z.string(),
    title: z.string(),
    message: z.string(),
    audienceType: z.enum(['all', 'departments', 'users']),
    isBlocking: z.boolean(),
    isActive: z.boolean(),
    expiresAt: z.string().nullable(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    audience: z.object({
        departments: z.array(noticeAudienceDepartmentSchema),
        users: z.array(noticeAudienceUserSchema),
    }),
    viewsCount: z.number().int().nonnegative(),
});

export const paginatedNoticesResponseSchema = z.object({
    notices: z.array(apiNoticeSchema),
    meta: paginationMetaSchema,
});

export const noticeDetailResponseSchema = z.object({
    notice: apiNoticeSchema,
});

export const apiUserNoticeSchema = z.object({
    id: z.string(),
    title: z.string(),
    message: z.string(),
    isBlocking: z.boolean(),
    expiresAt: z.string().nullable(),
    createdAt: z.string(),
    viewedAt: z.string().nullable(),
});

export const myNoticesResponseSchema = z.object({
    notices: z.array(apiUserNoticeSchema),
});

export const userNoticeDetailResponseSchema = z.object({
    notice: apiUserNoticeSchema,
});

export const noticeAudienceOptionsSchema = z.object({
    departments: z.array(noticeAudienceDepartmentSchema),
    users: z.array(noticeAudienceUserSchema),
});
