import { clinicalEvolutionAccessGrants, clinicalEvolutionGrantTargetType } from '@/database/schema';

export type ClinicalEvolutionGrantTargetType = (typeof clinicalEvolutionGrantTargetType.enumValues)[number];
export type ClinicalEvolutionGrantScopeType = 'global' | 'patient';
export type ClinicalEvolutionGrantRecord = typeof clinicalEvolutionAccessGrants.$inferSelect;

export interface GrantUserSummary {
    id: string;
    name: string;
}

export interface GrantDepartmentSummary {
    id: string;
    name: string;
}

export interface GrantPatientSummary {
    id: string;
    displayName: string;
}

export interface ClinicalEvolutionGrantView {
    id: string;
    scopeType: ClinicalEvolutionGrantScopeType;
    targetType: ClinicalEvolutionGrantTargetType;
    grantee: GrantUserSummary;
    patient: GrantPatientSummary | null;
    targetAuthor: GrantUserSummary | null;
    targetDepartment: GrantDepartmentSummary | null;
    expiresAt: Date | null;
    reason: string | null;
    grantedBy: GrantUserSummary | null;
    createdAt: Date;
}

export interface ActiveClinicalEvolutionGrantsFilter {
    granteeUserId: string;
    patientId?: string | null;
    asOf?: Date;
}

export interface ActiveClinicalEvolutionGrantMatchCriteria {
    granteeUserId: string;
    patientId: string;
    authorId: string | null;
    departmentId: string | null;
    asOf?: Date;
}

export interface ActiveClinicalEvolutionGrantTargetFilter {
    granteeUserId: string;
    patientId: string;
    asOf?: Date;
}

export interface ListClinicalEvolutionGrantsFilter {
    granteeUserId?: string;
    patientId?: string;
    includeExpired: boolean;
    asOf?: Date;
    limit?: number;
}

export type CreateClinicalEvolutionGrantPersistenceInput = Omit<ClinicalEvolutionGrantRecord, 'id' | 'createdAt'>;
