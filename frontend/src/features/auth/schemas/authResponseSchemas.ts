import { apiDepartmentSchema } from '@/features/departments/schemas/departmentResponseSchemas';
import { z } from 'zod';

export const authenticatedUserSchema = z.object({
    id: z.string(),
    avatarUploadId: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    avatarUrl: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    professionalCouncilDocumentUploadId: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    professionalCouncilDocumentUrl: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    firstName: z.string(),
    lastName: z.string(),
    phone: z.string().nullable(),
    birthDate: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    professionalCouncilType: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    professionalCouncilState: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    professionalCouncilNumber: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    professionalRqe: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    email: z.string(),
    isEmailConfirmed: z.boolean(),
    isSuperUser: z.boolean(),
    isActive: z.boolean(),
    defaultDashboard: z.enum(['professional', 'administrative']).default('professional'),
    isTwoFactorEnabled: z.boolean(),
    tokensRevokedAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    lastLoginAt: z.string().nullable(),
});

export const loginResponseSchema = z.union([
    z.object({
        requiresTwoFactor: z.literal(true),
        challengeToken: z.string(),
    }),
    z.object({
        requiresTwoFactor: z.literal(false).optional(),
        user: authenticatedUserSchema,
        accessToken: z.string(),
    }),
]);

export const verifyTwoFactorResponseSchema = z.object({
    user: authenticatedUserSchema,
    accessToken: z.string(),
});

export const userPermissionsResponseSchema = z.object({
    isSuperUser: z.boolean(),
    permissions: z.array(z.string()),
});

export const myDepartmentsResponseSchema = z.object({
    departments: z.array(apiDepartmentSchema),
});
