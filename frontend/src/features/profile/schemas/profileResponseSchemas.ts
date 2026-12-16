import { authenticatedUserSchema } from '@/features/auth/schemas/authResponseSchemas';
import { z } from 'zod';

export const apiSessionSchema = z.object({
    id: z.string(),
    userId: z.string(),
    expiresAt: z.string(),
    isPersistent: z.boolean(),
    revokedAt: z.string().nullable(),
    ipAddress: z.string(),
    city: z.string().nullable(),
    region: z.string().nullable(),
    country: z.string().nullable(),
    browser: z.string().nullable(),
    os: z.string().nullable(),
    deviceType: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    isCurrent: z.boolean(),
});

export const activeSessionsResponseSchema = z.object({
    sessions: z.array(apiSessionSchema),
});

export const changePasswordResponseSchema = z.object({
    user: authenticatedUserSchema,
    accessToken: z.string().nullable(),
});

export const logoutOtherDevicesResponseSchema = z.object({
    message: z.string(),
    accessToken: z.string().optional(),
});

export const twoFactorStatusResponseSchema = z.object({
    isTwoFactorEnabled: z.boolean(),
    remainingBackupCodes: z.number(),
    trustedDevicesCount: z.number(),
});

export const twoFactorSetupResponseSchema = z.object({
    otpauthUrl: z.string(),
    manualEntryKey: z.string(),
    expiresInSeconds: z.number(),
});

export const backupCodesResponseSchema = z.object({
    backupCodes: z.array(z.string()),
});

export const apiTrustedDeviceSchema = z.object({
    id: z.string(),
    userId: z.string(),
    expiresAt: z.string(),
    revokedAt: z.string().nullable(),
    lastUsedAt: z.string().nullable(),
    ipAddress: z.string(),
    browser: z.string().nullable(),
    os: z.string().nullable(),
    deviceType: z.string().nullable(),
    createdAt: z.string(),
    isCurrent: z.boolean(),
});

export const trustedDevicesResponseSchema = z.object({
    devices: z.array(apiTrustedDeviceSchema),
});
