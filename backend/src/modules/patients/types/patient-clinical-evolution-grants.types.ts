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
    actorId: string;
    patientId: string;
    authorIds: readonly string[];
    departmentIds: readonly string[];
}

export type CreateClinicalEvolutionGrantPersistenceInput = Omit<ClinicalEvolutionGrantRecord, 'id' | 'createdAt'>;
