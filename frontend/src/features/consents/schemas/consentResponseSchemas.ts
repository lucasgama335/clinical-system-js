import { z } from 'zod';

export const consentTypeSchema = z.enum([
    'terms_of_service',
    'privacy_policy',
    'marketing',
    'data_processing',
]);

export const consentPolicyDefinitionSchema = z.object({
    type: consentTypeSchema,
    version: z.string(),
    required: z.boolean(),
    title: z.string(),
    summary: z.string(),
    content: z.string(),
    effectiveAt: z.string(),
});

export const apiUserConsentSchema = z.object({
    id: z.string(),
    userId: z.string(),
    type: consentTypeSchema,
    version: z.string(),
    ipAddress: z.string(),
    userAgent: z.string().nullable(),
    acceptedAt: z.string(),
    revokedAt: z.string().nullable(),
});

export const userConsentsOverviewSchema = z.object({
    active: z.array(apiUserConsentSchema),
    history: z.array(apiUserConsentSchema),
    policies: z.array(consentPolicyDefinitionSchema),
    pendingRequired: z.array(consentPolicyDefinitionSchema),
    isCompliant: z.boolean(),
});
