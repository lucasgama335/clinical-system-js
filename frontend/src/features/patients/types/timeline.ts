import type { CursorPaginationMeta } from '@/shared/types/pagination';

export type PatientTimelineCategory =
    | 'registration'
    | 'appointment'
    | 'clinical'
    | 'document'
    | 'financial';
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
