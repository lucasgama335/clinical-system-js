import { patientTimelineCategory, patientTimelineEvents, patientTimelineVisibility } from '@/database/schema';
import type { ClinicalEvolutionVisibilityScope } from '../clinical-evolutions/patient-clinical-evolutions.types';

export type PatientTimelineCategory = (typeof patientTimelineCategory.enumValues)[number];
export type PatientTimelineVisibility = (typeof patientTimelineVisibility.enumValues)[number];
export type PatientTimelineEvent = typeof patientTimelineEvents.$inferSelect;

export const PATIENT_TIMELINE_ACTIONS = {
    PATIENT_CREATED: 'patient.created',
    PATIENT_UPDATED: 'patient.updated',
    PATIENT_AVATAR_UPDATED: 'patient.avatar_updated',
    PATIENT_AVATAR_REMOVED: 'patient.avatar_removed',
    APPOINTMENT_CREATED: 'appointment.created',
    APPOINTMENT_UPDATED: 'appointment.updated',
    APPOINTMENT_STATUS_CHANGED: 'appointment.status_changed',
    APPOINTMENT_DELETED: 'appointment.deleted',
    CLINICAL_PROFILE_UPDATED: 'clinical_profile.updated',
    CLINICAL_EVOLUTION_CREATED: 'clinical_evolution.created',
    CLINICAL_EVOLUTION_UPDATED: 'clinical_evolution.updated',
    CLINICAL_EVOLUTION_DELETED: 'clinical_evolution.deleted',
    PATIENT_DOCUMENT_CREATED: 'patient_document.created',
    PATIENT_DOCUMENT_UPDATED: 'patient_document.updated',
    PATIENT_DOCUMENT_DELETED: 'patient_document.deleted',
    DOCUMENT_SIGNATURE_REQUESTED: 'document_signature.requested',
    DOCUMENT_SIGNATURE_SIGNED: 'document_signature.signed',
    DOCUMENT_SIGNATURE_UPLOADED: 'document_signature.uploaded',
    DOCUMENT_SIGNATURE_CANCELLED: 'document_signature.cancelled',
    PATIENT_ODONTOGRAM_CREATED: 'patient_odontogram.created',
    PATIENT_ODONTOGRAM_UPDATED: 'patient_odontogram.updated',
    PATIENT_ODONTOGRAM_DELETED: 'patient_odontogram.deleted',
    PATIENT_ANTHROPOMETRY_CREATED: 'patient_anthropometry.created',
    PATIENT_ANTHROPOMETRY_UPDATED: 'patient_anthropometry.updated',
    PATIENT_ANTHROPOMETRY_DELETED: 'patient_anthropometry.deleted',
    PATIENT_TOMOGRAPHY_IMPORTED: 'patient_tomography.imported',
    PATIENT_TOMOGRAPHY_UPDATED: 'patient_tomography.updated',
    PATIENT_TOMOGRAPHY_DELETED: 'patient_tomography.deleted',
    PATIENT_FILE_UPLOADED: 'patient_file.uploaded',
    PATIENT_FILE_DELETED: 'patient_file.deleted',
    PATIENT_BUDGET_CREATED: 'patient_budget.created',
    PATIENT_BUDGET_UPDATED: 'patient_budget.updated',
    PATIENT_BUDGET_DELETED: 'patient_budget.deleted',
    PATIENT_BUDGET_APPROVED: 'patient_budget.approved',
    PATIENT_BUDGET_REJECTED: 'patient_budget.rejected',
    PATIENT_BUDGET_RESTORED: 'patient_budget.restored',
    PATIENT_BUDGET_DUPLICATED: 'patient_budget.duplicated',
    PATIENT_BUDGET_CONTRACT_SAVED: 'patient_budget.contract_saved',
    FINANCIAL_ORDER_CREATED: 'financial_order.created',
    FINANCIAL_ORDER_PAID: 'financial_order.paid',
    FINANCIAL_ORDER_UPDATED: 'financial_order.updated',
    FINANCIAL_ORDER_DELETED: 'financial_order.deleted',
    WHATSAPP_OPT_IN: 'whatsapp.opt_in',
    WHATSAPP_OPT_OUT: 'whatsapp.opt_out',
    WHATSAPP_MESSAGE_SENT: 'whatsapp.message_sent',
} as const;

export type PatientTimelineAction = (typeof PATIENT_TIMELINE_ACTIONS)[keyof typeof PATIENT_TIMELINE_ACTIONS] | (string & {});

export interface PatientTimelineActor {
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

export interface PatientTimelineClinicalAccessPolicy {
    canViewGeneralClinical: boolean;
    evolutionScope: ClinicalEvolutionVisibilityScope | 'none';
    actorId: string;
    departmentIds: readonly string[];
    grantedAuthorIds?: readonly string[];
    grantedDepartmentIds?: readonly string[];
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
