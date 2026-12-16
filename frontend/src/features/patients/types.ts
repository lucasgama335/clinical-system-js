import type { CursorPaginationMeta, PaginationMeta } from '@/shared/types/pagination';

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

export type PatientTimelineCategory =
    'registration' | 'appointment' | 'clinical' | 'document' | 'financial';
export type PatientTimelineVisibility = 'administrative' | 'clinical';

export interface ApiPatientTimelineActor {
    id: string | null;
    name: string;
}

export interface ApiPatientTimelineEvent {
    id: string;
    patientId: string;
    category: PatientTimelineCategory;
    visibility: PatientTimelineVisibility;
    action: string;
    title: string;
    summary: string | null;
    entityType: string;
    entityId: string | null;
    metadata: Record<string, unknown> | null;
    occurredAt: string;
    createdAt: string;
    actor: ApiPatientTimelineActor | null;
}

export interface PatientTimelineFilterParams {
    limit?: number;
    category?: PatientTimelineCategory;
    startDate?: string;
    endDate?: string;
}

export interface CursorPaginatedPatientTimelineResponse {
    events: ApiPatientTimelineEvent[];
    meta: CursorPaginationMeta & {
        canViewClinical: boolean;
    };
}

export type ApiPatientBloodType =
    'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown';
export type ApiPatientSmokingStatus = 'never' | 'former' | 'current' | 'not_informed';
export type ApiPatientAlcoholUse = 'none' | 'occasional' | 'regular' | 'heavy' | 'not_informed';
export type ApiPatientPhysicalActivity =
    'sedentary' | 'light' | 'moderate' | 'active' | 'not_informed';
export type ClinicalAllergyCategory =
    'medication' | 'food' | 'environmental' | 'latex' | 'contrast' | 'other';
export type ClinicalAllergySeverity = 'mild' | 'moderate' | 'severe';
export type ClinicalConditionStatus = 'active' | 'controlled' | 'remission';

export interface ApiClinicalAllergyItem {
    substance: string;
    category: ClinicalAllergyCategory;
    reaction: string | null;
    severity: ClinicalAllergySeverity;
}

export interface ApiClinicalConditionItem {
    name: string;
    diagnosedYear: number | null;
    status: ClinicalConditionStatus;
    notes: string | null;
}

export interface ApiClinicalMedicationItem {
    name: string;
    dosage: string | null;
    frequency: string | null;
    notes: string | null;
}

export interface ApiClinicalSurgeryItem {
    procedure: string;
    year: number | null;
    notes: string | null;
}

export interface ApiPatientClinicalProfile {
    id: string | null;
    patientId: string;
    exists: boolean;
    bloodType: ApiPatientBloodType | null;
    hasKnownAllergies: boolean | null;
    allergies: ApiClinicalAllergyItem[];
    clinicalAlerts: string | null;
    chronicConditions: ApiClinicalConditionItem[];
    continuousMedications: ApiClinicalMedicationItem[];
    pastSurgeries: ApiClinicalSurgeryItem[];
    familyHistory: string | null;
    smokingStatus: ApiPatientSmokingStatus | null;
    alcoholUse: ApiPatientAlcoholUse | null;
    physicalActivity: ApiPatientPhysicalActivity | null;
    generalClinicalNotes: string | null;
    updatedById: string | null;
    updatedByName: string | null;
    createdAt: string | null;
    updatedAt: string | null;
}

export interface UpsertPatientClinicalProfilePayload {
    expectedUpdatedAt: string | null;
    bloodType: ApiPatientBloodType | null;
    hasKnownAllergies: boolean | null;
    allergies: ApiClinicalAllergyItem[];
    clinicalAlerts: string | null;
    chronicConditions: ApiClinicalConditionItem[];
    continuousMedications: ApiClinicalMedicationItem[];
    pastSurgeries: ApiClinicalSurgeryItem[];
    familyHistory: string | null;
    smokingStatus: ApiPatientSmokingStatus | null;
    alcoholUse: ApiPatientAlcoholUse | null;
    physicalActivity: ApiPatientPhysicalActivity | null;
    generalClinicalNotes: string | null;
}

export type PatientConsultationType =
    'consultation' | 'follow_up' | 'urgent' | 'procedure' | 'telemedicine';
export type ClinicalEvolutionVisibilityScope = 'none' | 'own' | 'department' | 'all';

export interface ApiEvolutionDiagnosis {
    code: string;
    description: string;
    isPrimary: boolean;
}

export interface ApiPatientVitalSigns {
    systolicBp: number | null;
    diastolicBp: number | null;
    heartRate: number | null;
    respiratoryRate: number | null;
    temperatureCelsius: number | null;
    oxygenSaturation: number | null;
    weightKg: number | null;
    heightCm: number | null;
    capillaryGlucoseMgDl: number | null;
}

export interface ApiClinicalEvolutionActor {
    id: string | null;
    name: string;
}

export interface ApiClinicalEvolutionDepartment {
    id: string | null;
    name: string;
}

export interface ApiClinicalEvolutionDepartmentOption {
    id: string;
    name: string;
}

export interface ApiPatientClinicalEvolution {
    id: string;
    patientId: string;
    consultationType: PatientConsultationType;
    occurredAt: string;
    chiefComplaint: string | null;
    subjective: string;
    objective: string | null;
    assessment: string;
    plan: string;
    diagnoses: ApiEvolutionDiagnosis[];
    vitalSigns: ApiPatientVitalSigns | null;
    author: ApiClinicalEvolutionActor | null;
    department: ApiClinicalEvolutionDepartment | null;
    updatedBy: ApiClinicalEvolutionActor | null;
    createdAt: string;
    updatedAt: string;
}

export interface PatientClinicalEvolutionsFilterParams {
    limit?: number;
    consultationType?: PatientConsultationType;
    departmentId?: string;
    onlyMine?: boolean;
    search?: string;
    startDate?: string;
    endDate?: string;
}

export interface CursorPaginatedPatientClinicalEvolutionsResponse {
    evolutions: ApiPatientClinicalEvolution[];
    meta: CursorPaginationMeta & {
        visibilityScope: ClinicalEvolutionVisibilityScope;
        hasActiveGrants?: boolean;
    };
}

export interface CreatePatientClinicalEvolutionPayload {
    consultationType: PatientConsultationType;
    departmentId: string | null;
    occurredAt?: string;
    chiefComplaint: string | null;
    subjective: string;
    objective: string | null;
    assessment: string;
    plan: string;
    diagnoses: ApiEvolutionDiagnosis[];
    vitalSigns: ApiPatientVitalSigns | null;
}

export type UpdatePatientClinicalEvolutionPayload =
    Partial<CreatePatientClinicalEvolutionPayload> & {
        expectedUpdatedAt: string;
    };

export type ClinicalEvolutionGrantTargetType = 'author' | 'department';
export type ClinicalEvolutionGrantScopeType = 'global' | 'patient';

export interface ApiClinicalEvolutionGrant {
    id: string;
    scopeType: ClinicalEvolutionGrantScopeType;
    targetType: ClinicalEvolutionGrantTargetType;
    grantee: { id: string; name: string };
    patient: { id: string; displayName: string } | null;
    targetAuthor: { id: string; name: string } | null;
    targetDepartment: { id: string; name: string } | null;
    expiresAt: string | null;
    reason: string | null;
    grantedBy: { id: string; name: string } | null;
    createdAt: string;
}

export interface CreateClinicalEvolutionGrantPayload {
    granteeUserId: string;
    patientId: string | null;
    targetType: ClinicalEvolutionGrantTargetType;
    targetAuthorId: string | null;
    targetDepartmentId: string | null;
    expiresAt: string | null;
    reason: string | null;
}

export interface ListClinicalEvolutionGrantsParams {
    granteeUserId?: string;
    patientId?: string;
    includeExpired?: boolean;
}
