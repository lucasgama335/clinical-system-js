import type { CursorPaginationMeta } from '@/shared/types/pagination';

export type AuditLogStatus = 'success' | 'failure';

export interface ApiAuditLog {
    id: string;
    actorId: string | null;
    actorName: string | null;
    actorEmail: string | null;
    action: string;
    status: AuditLogStatus;
    entityType: string;
    entityId: string | null;
    subjectId: string | null;
    metadata: Record<string, unknown> | null;
    ipAddress: string | null;
    userAgent: string | null;
    requestId: string | null;
    createdAt: string;
}

export interface CursorPaginatedAuditLogsResponse {
    logs: ApiAuditLog[];
    meta: CursorPaginationMeta;
}

export interface AuditLogsFilterParams {
    limit?: number;
    actorId?: string;
    subjectId?: string;
    entityType?: string;
    entityId?: string;
    action?: string;
    status?: AuditLogStatus;
    startDate?: string;
    endDate?: string;
}
