import { patientClinicalEvolutions, patientConsultationType, PatientEvolutionDiagnosisJson, PatientVitalSignsJson } from '@/database/schema';
import type { DocumentSignatureSummaryDTO } from '@/modules/document-signatures/document-signatures.types';
export type PatientConsultationType = (typeof patientConsultationType.enumValues)[number];
export type PatientEvolutionDiagnosis = PatientEvolutionDiagnosisJson;
export type PatientVitalSigns = PatientVitalSignsJson;
export type PatientClinicalEvolutionRecord = typeof patientClinicalEvolutions.$inferSelect;
export type ClinicalEvolutionVisibilityScope = 'none' | 'own' | 'department' | 'all';
export interface ClinicalEvolutionActorSummary {
    id: string | null;
    name: string;
}
export interface ClinicalEvolutionDepartmentSummary {
    id: string | null;
    name: string;
}
export interface PatientClinicalEvolutionAuthorSummary {
    id: string;
    name: string;
    evolutionsCount: number;
}
export interface PatientClinicalEvolutionView {
    id: string;
    patientId: string;
    consultationType: PatientConsultationType;
    occurredAt: Date;
    chiefComplaint: string | null;
    subjective: string;
    objective: string | null;
    assessment: string;
    plan: string;
    diagnoses: PatientEvolutionDiagnosis[];
    vitalSigns: PatientVitalSigns | null;
    author: ClinicalEvolutionActorSummary | null;
    department: ClinicalEvolutionDepartmentSummary | null;
    updatedBy: ClinicalEvolutionActorSummary | null;
    createdAt: Date;
    updatedAt: Date;
    signature?: DocumentSignatureSummaryDTO | null;
}
export interface PatientClinicalEvolutionRow extends PatientClinicalEvolutionView {
    occurredAtRaw?: string;
}
export interface PatientClinicalEvolutionCursor {
    occurredAt: Date;
    occurredAtRaw: string;
    id: string;
}
export interface PatientClinicalEvolutionAccessPolicy {
    actorId: string;
    scope: ClinicalEvolutionVisibilityScope;
    departmentIds: readonly string[];
    grantedAuthorIds?: readonly string[];
    grantedDepartmentIds?: readonly string[];
}
export interface PatientClinicalEvolutionsFilters {
    consultationType?: PatientConsultationType;
    departmentId?: string;
    authorId?: string;
    onlyMine?: boolean;
    search?: string;
    startDate?: Date;
    endDate?: Date;
}
export interface PatientClinicalEvolutionsFindManyResponse {
    evolutions: PatientClinicalEvolutionRow[];
    hasMore: boolean;
}
export interface CursorPaginatedPatientClinicalEvolutionsResponse {
    evolutions: PatientClinicalEvolutionView[];
    meta: {
        limit: number;
        hasMore: boolean;
        nextCursor: string | null;
        visibilityScope: ClinicalEvolutionVisibilityScope;
        hasActiveGrants?: boolean;
    };
}
export interface PatientClinicalEvolutionsPrintResponse {
    evolutions: PatientClinicalEvolutionView[];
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
export type CreatePatientClinicalEvolutionPersistenceInput = Omit<PatientClinicalEvolutionRecord, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdatePatientClinicalEvolutionPersistenceInput = Partial<
    Omit<PatientClinicalEvolutionRecord, 'id' | 'patientId' | 'authorId' | 'authorName' | 'createdAt' | 'updatedAt'>
>;
