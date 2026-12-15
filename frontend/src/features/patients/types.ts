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
    fullName: string;
    socialName: string | null;
    /** Na listagem, o backend retorna o CPF parcialmente mascarado (ex.: ***.982.247-**) por minimização LGPD */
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

    createdById: string | null;
    updatedById: string | null;
}

export interface PaginatedPatientsResponse {
    patients: ApiPatientListItem[];
    meta: PaginationMeta;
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
