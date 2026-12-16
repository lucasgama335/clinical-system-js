import { patientTimelineCategory, patientTimelineEvents, patientTimelineVisibility } from '@/database/schema';

export type PatientTimelineCategory = (typeof patientTimelineCategory.enumValues)[number];
export type PatientTimelineVisibility = (typeof patientTimelineVisibility.enumValues)[number];
export type PatientTimelineEvent = typeof patientTimelineEvents.$inferSelect;

export const PATIENT_TIMELINE_ACTIONS = {
    PATIENT_CREATED: 'patient.created',
    PATIENT_UPDATED: 'patient.updated',
    CLINICAL_PROFILE_UPDATED: 'clinical_profile.updated',
} as const;

export type PatientTimelineAction = (typeof PATIENT_TIMELINE_ACTIONS)[keyof typeof PATIENT_TIMELINE_ACTIONS] | (string & {});

export interface PatientTimelineActor {
    /** Pode ser null caso a conta do operador tenha sido excluída, preservando o nome histórico */
    id: string | null;
    name: string;
}

export interface PatientTimelineEventItem {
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
    occurredAt: Date;
    createdAt: Date;
    actor: PatientTimelineActor | null;
}

export interface PatientTimelineEventRow extends PatientTimelineEventItem {
    occurredAtRaw?: string;
}

export interface PatientTimelineCursor {
    occurredAt: Date;
    occurredAtRaw: string;
    id: string;
}

export interface CreatePatientTimelineEventInput {
    patientId: string;
    actorId: string | null;
    actorName: string | null;
    category: PatientTimelineCategory;
    visibility: PatientTimelineVisibility;
    action: string;
    title: string;
    summary: string | null;
    entityType: string;
    entityId: string | null;
    metadata: Record<string, unknown> | null;
    occurredAt: Date;
}

export interface RecordPatientTimelineEventInput {
    patientId: string;
    actorId?: string | null;
    actorName?: string | null;
    category: PatientTimelineCategory;
    /** Obrigatório para evitar classificação permissiva acidental; category === 'clinical' sempre força 'clinical' */
    visibility: PatientTimelineVisibility;
    action: PatientTimelineAction;
    title: string;
    summary?: string | null;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
    occurredAt?: Date;
}

export interface PatientTimelineFilters {
    category?: PatientTimelineCategory;
    startDate?: Date;
    endDate?: Date;
}

export interface PatientTimelineFindManyResponse {
    events: PatientTimelineEventRow[];
    hasMore: boolean;
}

export interface CursorPaginatedPatientTimelineResponse {
    events: PatientTimelineEventItem[];
    meta: {
        limit: number;
        hasMore: boolean;
        nextCursor: string | null;
        canViewClinical: boolean;
    };
}
