import { consentType, userConsents } from '@/database/schema';
import type { ConsentPolicyDefinition } from '../policies/consent-policies.catalog';

export type ConsentType = (typeof consentType.enumValues)[number];
export type UserConsent = typeof userConsents.$inferSelect;
export type { ConsentPolicyDefinition };

export interface GrantConsentInput {
    userId: string;
    type: ConsentType;
    version: string;
    ipAddress: string;
    userAgent: string | null;
}

export interface GrantConsentResult {
    consent: UserConsent;
    created: boolean;
}

export interface UserConsentsOverview {
    active: UserConsent[];
    history: UserConsent[];
    policies: ConsentPolicyDefinition[];
    pendingRequired: ConsentPolicyDefinition[];
    isCompliant: boolean;
}
