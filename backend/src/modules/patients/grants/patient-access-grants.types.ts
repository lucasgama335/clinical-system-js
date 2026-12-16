import { patientAccessGrants } from '@/database/schema';

export type PatientAccessGrantRecord = typeof patientAccessGrants.$inferSelect;
export type CreatePatientAccessGrantPersistenceInput = Omit<PatientAccessGrantRecord, 'id' | 'createdAt'>;

export interface PatientAccessGrantUserSummary {
    id: string;
    name: string;
}

export interface PatientAccessGrantPatientSummary {
    id: string;
    name: string;
}

export interface PatientAccessGrantView {
    id: string;
    grantee: PatientAccessGrantUserSummary;
    patient: PatientAccessGrantPatientSummary;
    expiresAt: Date | null;
    reason: string | null;
    grantedBy: PatientAccessGrantUserSummary | null;
    createdAt: Date;
}

export interface ListPatientAccessGrantsFilter {
    granteeUserId?: string;
    patientId?: string;
    includeExpired: boolean;
    asOf?: Date;
    limit?: number;
}
