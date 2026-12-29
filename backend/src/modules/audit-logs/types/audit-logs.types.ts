import { auditLogs, auditLogStatus } from '@/database/schema';
import type { AuditLogsCursor } from '../utils/audit-logs-cursor';

type AuditLogRowBase = typeof auditLogs.$inferSelect;
export type AuditLog = AuditLogRowBase & {
    actorName?: string | null;
    actorEmail?: string | null;
};
export type AuditLogStatus = (typeof auditLogStatus.enumValues)[number];
export type { AuditLogsCursor };

export const AUDIT_ACTIONS = {
    USER_CREATED: 'user.created',
    USER_PROFILE_UPDATED: 'user.profile_updated',
    USER_UPDATED: 'user.updated',
    USER_AVATAR_UPDATED: 'user.avatar_updated',
    USER_AVATAR_REMOVED: 'user.avatar_removed',
    USER_PROFESSIONAL_COUNCIL_DOCUMENT_UPDATED: 'user.professional_council_document_updated',
    USER_PROFESSIONAL_COUNCIL_DOCUMENT_REMOVED: 'user.professional_council_document_removed',
    USER_EMAIL_CHANGED: 'user.email_changed',
    USER_DELETED: 'user.deleted',
    USER_EMAIL_CONFIRMED: 'user.email_confirmed',
    USER_SUSPENDED: 'user.suspended',
    USER_REACTIVATED: 'user.reactivated',
    USER_SESSIONS_REVOKED_BY_ADMIN: 'user.sessions_revoked_by_admin',
    AUTH_PASSWORD_RESET: 'auth.password_reset',
    AUTH_PASSWORD_CHANGED: 'auth.password_changed',
    AUTH_SESSIONS_REVOKED_ALL: 'auth.sessions_revoked_all',
    AUTH_SESSION_REVOKED: 'auth.session_revoked',
    AUTH_TOKEN_REUSE_DETECTED: 'auth.token_reuse_detected',
    AUTH_2FA_ENABLED: 'auth.2fa_enabled',
    AUTH_2FA_DISABLED: 'auth.2fa_disabled',
    AUTH_2FA_BACKUP_CODES_REGENERATED: 'auth.2fa_backup_codes_regenerated',
    AUTH_TRUSTED_DEVICE_REVOKED: 'auth.trusted_device_revoked',
    AUTH_TRUSTED_DEVICES_REVOKED_ALL: 'auth.trusted_devices_revoked_all',
    AUTH_2FA_LOCKED: 'auth.2fa_locked',
    DEPARTMENT_CREATED: 'department.created',
    DEPARTMENT_UPDATED: 'department.updated',
    DEPARTMENT_DELETED: 'department.deleted',
    NOTICE_CREATED: 'notice.created',
    NOTICE_UPDATED: 'notice.updated',
    NOTICE_DELETED: 'notice.deleted',
    PERMISSION_CREATED: 'permission.created',
    PERMISSION_UPDATED: 'permission.updated',
    PERMISSION_DELETED: 'permission.deleted',
    PERMISSION_TEMPLATE_CREATED: 'permission_template.created',
    PERMISSION_TEMPLATE_UPDATED: 'permission_template.updated',
    PERMISSION_TEMPLATE_DELETED: 'permission_template.deleted',
    USER_ACCESS_PERMISSIONS_SET: 'user_access.permissions_set',
    USER_ACCESS_PERMISSION_ADDED: 'user_access.permission_added',
    USER_ACCESS_PERMISSION_REMOVED: 'user_access.permission_removed',
    USER_ACCESS_DENIED_PERMISSIONS_SET: 'user_access.denied_permissions_set',
    USER_ACCESS_DENIED_PERMISSION_ADDED: 'user_access.denied_permission_added',
    USER_ACCESS_DENIED_PERMISSION_REMOVED: 'user_access.denied_permission_removed',
    USER_ACCESS_DEPARTMENTS_SET: 'user_access.departments_set',
    USER_ACCESS_DEPARTMENT_ADDED: 'user_access.department_added',
    USER_ACCESS_DEPARTMENT_REMOVED: 'user_access.department_removed',
    CONSENT_GRANTED: 'consent.granted',
    CONSENT_REVOKED: 'consent.revoked',
    CONSENT_VIEWED_BY_ADMIN: 'consent.viewed_by_admin',
    PATIENT_CREATED: 'patient.created',
    PATIENT_VIEWED: 'patient.viewed',
    PATIENT_ACCESS_GRANT_CREATED: 'patient_access_grant.created',
    PATIENT_ACCESS_GRANT_REVOKED: 'patient_access_grant.revoked',
    PATIENT_CLINICAL_TIMELINE_VIEWED: 'patient.clinical_timeline_viewed',
    PATIENT_CLINICAL_PROFILE_VIEWED: 'patient.clinical_profile_viewed',
    PATIENT_CLINICAL_PROFILE_UPDATED: 'patient.clinical_profile_updated',
    PATIENT_CLINICAL_EVOLUTIONS_LISTED: 'patient.clinical_evolutions_listed',
    PATIENT_CLINICAL_EVOLUTION_VIEWED: 'patient.clinical_evolution_viewed',
    PATIENT_CLINICAL_EVOLUTION_PRINTED: 'patient.clinical_evolution_printed',
    PATIENT_CLINICAL_EVOLUTIONS_PRINTED: 'patient.clinical_evolutions_printed',
    PATIENT_CLINICAL_EVOLUTION_CREATED: 'patient.clinical_evolution_created',
    PATIENT_CLINICAL_EVOLUTION_UPDATED: 'patient.clinical_evolution_updated',
    PATIENT_CLINICAL_EVOLUTION_DELETED: 'patient.clinical_evolution_deleted',
    PATIENT_DOCUMENTS_LISTED: 'patient.documents_listed',
    PATIENT_DOCUMENT_VIEWED: 'patient.document_viewed',
    PATIENT_DOCUMENT_PRINTED: 'patient.document_printed',
    PATIENT_DOCUMENT_CREATED: 'patient.document_created',
    PATIENT_DOCUMENT_UPDATED: 'patient.document_updated',
    PATIENT_DOCUMENT_DELETED: 'patient.document_deleted',
    DOCUMENT_SIGNATURE_REQUESTED: 'document_signature.requested',
    DOCUMENT_SIGNATURE_SENT: 'document_signature.sent',
    DOCUMENT_SIGNATURE_SIGNED: 'document_signature.signed',
    DOCUMENT_SIGNATURE_REJECTED: 'document_signature.rejected',
    DOCUMENT_SIGNATURE_UPLOADED: 'document_signature.uploaded',
    DOCUMENT_SIGNATURE_CANCELLED: 'document_signature.cancelled',
    DOCUMENT_SIGNATURE_FAILED: 'document_signature.failed',
    PATIENT_ODONTOGRAM_VIEWED: 'patient.odontogram_viewed',
    PATIENT_ODONTOGRAM_CREATED: 'patient.odontogram_created',
    PATIENT_ODONTOGRAM_UPDATED: 'patient.odontogram_updated',
    PATIENT_ODONTOGRAM_DELETED: 'patient.odontogram_deleted',
    PATIENT_ANTHROPOMETRY_VIEWED: 'patient.anthropometry_viewed',
    PATIENT_ANTHROPOMETRY_CREATED: 'patient.anthropometry_created',
    PATIENT_ANTHROPOMETRY_UPDATED: 'patient.anthropometry_updated',
    PATIENT_ANTHROPOMETRY_DELETED: 'patient.anthropometry_deleted',
    PATIENT_TOMOGRAPHIES_LISTED: 'patient.tomographies_listed',
    PATIENT_TOMOGRAPHY_VIEWED: 'patient.tomography_viewed',
    PATIENT_TOMOGRAPHY_IMPORT_REQUESTED: 'patient.tomography_import_requested',
    PATIENT_TOMOGRAPHY_IMPORTED: 'patient.tomography_imported',
    PATIENT_TOMOGRAPHY_IMPORT_FAILED: 'patient.tomography_import_failed',
    PATIENT_TOMOGRAPHY_UPDATED: 'patient.tomography_updated',
    PATIENT_TOMOGRAPHY_DELETED: 'patient.tomography_deleted',
    PATIENT_FILE_UPLOADED: 'patient.file_uploaded',
    PATIENT_FILE_DELETED: 'patient.file_deleted',
    PATIENT_BUDGET_LISTED: 'patient.budgets_listed',
    PATIENT_BUDGET_VIEWED: 'patient.budget_viewed',
    PATIENT_BUDGET_CREATED: 'patient.budget_created',
    PATIENT_BUDGET_UPDATED: 'patient.budget_updated',
    PATIENT_BUDGET_DELETED: 'patient.budget_deleted',
    PATIENT_BUDGET_APPROVED: 'patient.budget_approved',
    PATIENT_BUDGET_REJECTED: 'patient.budget_rejected',
    PATIENT_BUDGET_RESTORED: 'patient.budget_restored',
    PATIENT_BUDGET_DUPLICATED: 'patient.budget_duplicated',
    PATIENT_BUDGET_CONTRACT_SAVED: 'patient.budget_contract_saved',
    BUDGET_CONTRACT_TEMPLATE_CREATED: 'budget_contract_template.created',
    BUDGET_CONTRACT_TEMPLATE_UPDATED: 'budget_contract_template.updated',
    BUDGET_CONTRACT_TEMPLATE_DELETED: 'budget_contract_template.deleted',
    CLINICAL_EVOLUTION_GRANT_CREATED: 'clinical_evolution_grant.created',
    CLINICAL_EVOLUTION_GRANT_REVOKED: 'clinical_evolution_grant.revoked',
    PATIENT_UPDATED: 'patient.updated',
    PATIENT_AVATAR_UPDATED: 'patient.avatar_updated',
    PATIENT_AVATAR_REMOVED: 'patient.avatar_removed',
    PATIENT_DELETED: 'patient.deleted',
    APPOINTMENT_CREATED: 'appointment.created',
    APPOINTMENT_VIEWED: 'appointment.viewed',
    APPOINTMENT_UPDATED: 'appointment.updated',
    APPOINTMENT_STATUS_CHANGED: 'appointment.status_changed',
    APPOINTMENT_DELETED: 'appointment.deleted',
    APPOINTMENT_GRANT_CREATED: 'appointment_grant.created',
    APPOINTMENT_GRANT_REVOKED: 'appointment_grant.revoked',
    SERVICE_CREATED: 'service.created',
    SERVICE_UPDATED: 'service.updated',
    SERVICE_DELETED: 'service.deleted',
    PAYMENT_METHOD_CREATED: 'payment_method.created',
    PAYMENT_METHOD_UPDATED: 'payment_method.updated',
    PAYMENT_METHOD_DELETED: 'payment_method.deleted',
    PROFESSIONAL_COMMISSION_UPDATED: 'professional_commission.updated',
    FINANCIAL_ORDER_CREATED: 'financial_order.created',
    FINANCIAL_ORDER_UPDATED: 'financial_order.updated',
    FINANCIAL_ORDER_DELETED: 'financial_order.deleted',
    FINANCIAL_PAYMENT_RECORDED: 'financial_payment.recorded',
    FINANCIAL_PAYMENT_REMOVED: 'financial_payment.removed',
    FINANCIAL_PARTNER_CREATED: 'financial_partner.created',
    FINANCIAL_PARTNER_UPDATED: 'financial_partner.updated',
    FINANCIAL_PARTNER_DELETED: 'financial_partner.deleted',
    EXPENSE_CATEGORY_CREATED: 'expense_category.created',
    EXPENSE_CATEGORY_UPDATED: 'expense_category.updated',
    EXPENSE_CATEGORY_DELETED: 'expense_category.deleted',
    FINANCIAL_EXPENSE_CREATED: 'financial_expense.created',
    FINANCIAL_EXPENSE_UPDATED: 'financial_expense.updated',
    FINANCIAL_EXPENSE_CANCELLED: 'financial_expense.cancelled',
    FINANCIAL_EXPENSE_DELETED: 'financial_expense.deleted',
    FINANCIAL_EXPENSE_PAYMENT_RECORDED: 'financial_expense.payment_recorded',
    FINANCIAL_EXPENSE_PAYMENT_REMOVED: 'financial_expense.payment_removed',
    RECURRING_EXPENSE_CREATED: 'recurring_expense.created',
    RECURRING_EXPENSE_UPDATED: 'recurring_expense.updated',
    RECURRING_EXPENSE_DELETED: 'recurring_expense.deleted',
    RECURRING_EXPENSE_GENERATED: 'recurring_expense.generated',
    PROFESSIONAL_PAYOUT_CREATED: 'professional_payout.created',
    PROFESSIONAL_PAYOUT_REOPENED: 'professional_payout.reopened',
    SERVICE_LOCATION_CREATED: 'service_location.created',
    SERVICE_LOCATION_UPDATED: 'service_location.updated',
    SERVICE_LOCATION_DELETED: 'service_location.deleted',
    SERVICE_LOCATION_USER_LINKED: 'service_location.user_linked',
    SERVICE_LOCATION_USER_UNLINKED: 'service_location.user_unlinked',
    TV_DISPLAY_CREATED: 'tv_display.created',
    TV_DISPLAY_UPDATED: 'tv_display.updated',
    TV_DISPLAY_DELETED: 'tv_display.deleted',
    TV_DISPLAY_DEVICE_PAIRED: 'tv_display.device_paired',
    TV_DISPLAY_DEVICE_REVOKED: 'tv_display.device_revoked',
    QUEUE_TICKET_CREATED: 'queue_ticket.created',
    QUEUE_TICKET_CALLED: 'queue_ticket.called',
    QUEUE_TICKET_RECALLED: 'queue_ticket.recalled',
    QUEUE_TICKET_STATUS_CHANGED: 'queue_ticket.status_changed',
    UPLOAD_COMPLETED: 'upload.completed',
    UPLOAD_DISCARDED: 'upload.discarded',
    METRICS_VIEWED: 'metrics.viewed',
    METRICS_INACTIVE_PATIENTS_VIEWED: 'metrics.inactive_patients_viewed',
    METRICS_EXPORTED: 'metrics.exported',
    WHATSAPP_SESSION_CONNECT_REQUESTED: 'whatsapp.session_connect_requested',
    WHATSAPP_SESSION_PAUSED: 'whatsapp.session_paused',
    WHATSAPP_SESSION_RESUMED: 'whatsapp.session_resumed',
    WHATSAPP_SESSION_LOGOUT_REQUESTED: 'whatsapp.session_logout_requested',
    WHATSAPP_SESSION_SETTINGS_UPDATED: 'whatsapp.session_settings_updated',
    WHATSAPP_TEMPLATE_CREATED: 'whatsapp.template_created',
    WHATSAPP_TEMPLATE_UPDATED: 'whatsapp.template_updated',
    WHATSAPP_TEMPLATE_DELETED: 'whatsapp.template_deleted',
    WHATSAPP_RULE_CREATED: 'whatsapp.rule_created',
    WHATSAPP_RULE_UPDATED: 'whatsapp.rule_updated',
    WHATSAPP_RULE_DELETED: 'whatsapp.rule_deleted',
    WHATSAPP_CAMPAIGN_CREATED: 'whatsapp.campaign_created',
    WHATSAPP_CAMPAIGN_UPDATED: 'whatsapp.campaign_updated',
    WHATSAPP_CAMPAIGN_STARTED: 'whatsapp.campaign_started',
    WHATSAPP_CAMPAIGN_PAUSED: 'whatsapp.campaign_paused',
    WHATSAPP_CAMPAIGN_CANCELLED: 'whatsapp.campaign_cancelled',
    WHATSAPP_MESSAGE_SENT: 'whatsapp.message_sent',
    WHATSAPP_MESSAGE_FAILED: 'whatsapp.message_failed',
    WHATSAPP_MESSAGE_CANCELLED: 'whatsapp.message_cancelled',
    WHATSAPP_FALLBACK_EMAIL_ENQUEUED: 'whatsapp.fallback_email_enqueued',
    APPOINTMENT_WHATSAPP_CONFIRMATION_SENT: 'appointment.whatsapp_confirmation_sent',
    PATIENT_WHATSAPP_OPT_IN: 'patient.whatsapp_opt_in',
    PATIENT_WHATSAPP_OPT_OUT: 'patient.whatsapp_opt_out',
    ACCESS_DENIED: 'access.denied',
    DENTAL_FOLLOWUP_CREATED: 'dental_followup.created',
    DENTAL_FOLLOWUP_UPDATED: 'dental_followup.updated',
    DENTAL_FOLLOWUP_STAGE_CHANGED: 'dental_followup.stage_changed',
    DENTAL_FOLLOWUP_NOTE_ADDED: 'dental_followup.note_added',
    DENTAL_FOLLOWUP_LINKS_UPDATED: 'dental_followup.links_updated',
    DENTAL_LABEL_CREATED: 'dental_label.created',
    DENTAL_LABEL_UPDATED: 'dental_label.updated',
    DENTAL_LABEL_DELETED: 'dental_label.deleted',
    DENTAL_LABORATORY_CREATED: 'dental_laboratory.created',
    DENTAL_LABORATORY_UPDATED: 'dental_laboratory.updated',
    DENTAL_LABORATORY_DELETED: 'dental_laboratory.deleted',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS] | (string & {});

export interface CreateAuditLogInput {
    actorId: string | null;
    action: string;
    status: AuditLogStatus;
    entityType: string;
    entityId: string | null;
    subjectId: string | null;
    metadata: Record<string, unknown> | null;
    ipAddress: string | null;
    userAgent: string | null;
    requestId: string | null;
}

export interface RecordAuditLogInput {
    action: AuditAction;
    entityType: string;
    entityId?: string | null;
    subjectId?: string | null;
    actorId?: string | null;
    status?: AuditLogStatus;
    metadata?: Record<string, unknown>;
}

export interface AuditLogsFilters {
    actorId?: string;
    subjectId?: string;
    entityType?: string;
    entityId?: string;
    action?: string;
    status?: AuditLogStatus;
    startDate?: Date;
    endDate?: Date;
}

export interface AuditLogsFindManyResponse {
    logs: AuditLog[];
    hasMore: boolean;
}

export interface CursorPaginatedAuditLogsResponse {
    logs: AuditLog[];
    meta: {
        limit: number;
        hasMore: boolean;
        nextCursor: string | null;
    };
}
