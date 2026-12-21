export type ConsentType = 'terms_of_service' | 'privacy_policy' | 'marketing' | 'data_processing';

export interface ConsentPolicyDefinition {
    type: ConsentType;
    version: string;
    required: boolean;
    title: string;
    summary: string;
    content: string;
    effectiveAt: string;
}

export interface ApiUserConsent {
    id: string;
    userId: string;
    type: ConsentType;
    version: string;
    ipAddress: string;
    userAgent: string | null;
    acceptedAt: string;
    revokedAt: string | null;
}

export interface UserConsentsOverview {
    active: ApiUserConsent[];
    history: ApiUserConsent[];
    policies: ConsentPolicyDefinition[];
    pendingRequired: ConsentPolicyDefinition[];
    isCompliant: boolean;
}

export interface RegisterConsentPayload {
    type: ConsentType;
    version: string;
}

export interface RegisterConsentsBatchPayload {
    consents: RegisterConsentPayload[];
}
