import type { CursorPaginationMeta } from '@/shared/types/pagination';
import type { ApiDocumentSignature } from './documents';
export type PatientConsultationType =
    | 'consultation'
    | 'follow_up'
    | 'evaluation'
    | 'procedure'
    | 'exam'
    | 'overbooking'
    | 'authorized_follow_up';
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
export interface ApiPatientClinicalEvolutionAuthor {
    id: string;
    name: string;
    evolutionsCount: number;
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
    signature?: ApiDocumentSignature | null;
}
export interface PatientClinicalEvolutionsFilterParams {
    limit?: number;
    consultationType?: PatientConsultationType;
    departmentId?: string;
    authorId?: string;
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
export interface PatientClinicalEvolutionsPrintResponse {
    evolutions: ApiPatientClinicalEvolution[];
    author: {
        id: string;
        name: string;
    };
    meta: {
        total: number;
        truncated: boolean;
        visibilityScope: ClinicalEvolutionVisibilityScope;
        hasActiveGrants: boolean;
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
export interface PatientEvolutionAttendanceStatus {
    isInProgress: boolean;
    canCreateOutsideAttendance: boolean;
    canCreateNow: boolean;
}
export type ClinicalEvolutionImprovementField =
    | 'chiefComplaint'
    | 'subjective'
    | 'objective'
    | 'assessment'
    | 'plan';
export interface ImproveClinicalEvolutionTextPayload {
    field: ClinicalEvolutionImprovementField;
    text: string;
}
export interface ImproveClinicalEvolutionTextResult {
    improvedText: string;
}
export interface ApiClinicalEvolutionAiLimit {
    limit: number;
    windowSeconds: number;
    used: number;
    remaining: number;
    resetAt: string | null;
}
