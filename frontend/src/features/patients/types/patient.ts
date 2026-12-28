import type { PaginationMeta } from '@/shared/types/pagination';

export type BiologicalSex = 'male' | 'female' | 'intersex';
export type ApiGenderIdentity =
    | 'cisgender_man'
    | 'cisgender_woman'
    | 'transgender_man'
    | 'transgender_woman'
    | 'non_binary'
    | 'other'
    | 'not_disclosed';
export type GenderIdentity = '' | ApiGenderIdentity;
export type ApiMaritalStatus =
    | 'single'
    | 'married'
    | 'common_law_marriage'
    | 'divorced'
    | 'widowed'
    | 'separated'
    | 'not_informed';
export type MaritalStatus = '' | ApiMaritalStatus;
export type CoverageType = 'particular' | 'convenio';

export interface ApiPatientListItem {
    id: string;
    avatarUploadId: string | null;
    avatarUrl: string | null;
    fullName: string;
    socialName: string | null;
    cpf: string;
    birthDate: string;
    biologicalSex: BiologicalSex;
    isIncapable: boolean;
    phone: string;
    email: string | null;
    coverageType: CoverageType;
    insuranceName: string | null;
    insuranceCardNumber: string | null;
    insurancePlan: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ApiPatient extends ApiPatientListItem {
    rg?: string | null;
    genderIdentity: ApiGenderIdentity | null;
    genderIdentityOther: string | null;
    maritalStatus: ApiMaritalStatus | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    zipCode: string | null;
    street: string | null;
    streetNumber: string | null;
    neighborhood: string | null;
    city: string | null;
    state: string | null;
    occupation: string | null;
    workplace: string | null;
    administrativeNotes: string | null;
    spouseName: string | null;
    spouseCpf: string | null;
    spouseBirthDate: string | null;
    spousePhone: string | null;
    legalGuardianName: string | null;
    legalGuardianRelationship: string | null;
    legalGuardianCpf: string | null;
    legalGuardianBirthDate: string | null;
    legalGuardianPhone: string | null;
    whatsappOptIn?: boolean;
    whatsappOptInAt?: string | null;
    whatsappOptInSource?: string | null;
    whatsappConsentVersion?: string | null;
    whatsappOptOutAt?: string | null;
    createdById: string | null;
    updatedById: string | null;
}

export interface PaginatedPatientsResponse {
    patients: ApiPatientListItem[];
    meta: PaginationMeta & {
        visibilityScope?: 'all' | 'scoped';
    };
}

export interface PatientAccessSummary {
    canAccess: boolean;
    visibilityScope: 'all' | 'scoped' | 'none';
    hasActiveGrants: boolean;
    hasLinkedPatients: boolean;
}

export interface ApiPatientAccessGrant {
    id: string;
    grantee: { id: string; name: string };
    patient: { id: string; name: string };
    expiresAt: string | null;
    reason: string | null;
    grantedBy: { id: string; name: string } | null;
    createdAt: string;
}

export interface CreatePatientAccessGrantPayload {
    granteeUserId: string;
    patientId: string;
    expiresAt: string | null;
    reason: string | null;
}

export interface ListPatientAccessGrantsParams {
    granteeUserId?: string;
    patientId?: string;
    includeExpired?: boolean;
}

export interface PatientsListParams {
    page?: number;
    limit?: number;
    search?: string;
    coverageType?: CoverageType;
}

export interface CreatePatientPayload {
    fullName: string;
    socialName: string | null;
    cpf: string;
    rg?: string | null;
    birthDate: string;
    biologicalSex: BiologicalSex;
    genderIdentity: ApiGenderIdentity | null;
    genderIdentityOther: string | null;
    maritalStatus: ApiMaritalStatus | null;
    isIncapable: boolean;
    phone: string;
    email: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    zipCode: string | null;
    street: string | null;
    streetNumber: string | null;
    neighborhood: string | null;
    city: string | null;
    state: string | null;
    coverageType: CoverageType;
    insuranceName: string | null;
    insuranceCardNumber: string | null;
    insurancePlan: string | null;
    occupation: string | null;
    workplace: string | null;
    administrativeNotes: string | null;
    spouseName: string | null;
    spouseCpf: string | null;
    spouseBirthDate: string | null;
    spousePhone: string | null;
    legalGuardianName: string | null;
    legalGuardianRelationship: string | null;
    legalGuardianCpf: string | null;
    legalGuardianBirthDate: string | null;
    legalGuardianPhone: string | null;
}

export type UpdatePatientPayload = Partial<CreatePatientPayload> & {
    expectedUpdatedAt?: string;
};
