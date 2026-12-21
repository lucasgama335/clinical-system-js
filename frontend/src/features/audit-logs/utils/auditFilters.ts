import { toLocalDayBoundaryIso } from '@/shared/utils/date';
import { isValidUuid, UUID_REGEX } from '@/shared/validations/primitives';
import type { AuditLogsFilterParams, AuditLogStatus } from '../types';

export interface AuditLogsFilterState {
    action: string;
    entityType: string;
    status: '' | AuditLogStatus;
    startDate: string;
    endDate: string;
    actorId: string;
    subjectId: string;
    entityId: string;
}

export const INITIAL_AUDIT_FILTERS: AuditLogsFilterState = {
    action: '',
    entityType: '',
    status: '',
    startDate: '',
    endDate: '',
    actorId: '',
    subjectId: '',
    entityId: '',
};

export { isValidUuid };

export function isInvalidUuidInput(value: string): boolean {
    const trimmed = value.trim();
    return trimmed.length > 0 && !UUID_REGEX.test(trimmed);
}

export function hasInvalidDateRange(startDate: string, endDate: string): boolean {
    return Boolean(startDate && endDate && startDate > endDate);
}

function getValidUuidOrUndefined(value: string): string | undefined {
    const trimmed = value.trim();
    return trimmed && UUID_REGEX.test(trimmed) ? trimmed : undefined;
}

export function countActiveTechnicalFilters(filters: AuditLogsFilterState): number {
    return [
        getValidUuidOrUndefined(filters.actorId),
        getValidUuidOrUndefined(filters.subjectId),
        getValidUuidOrUndefined(filters.entityId),
    ].filter(Boolean).length;
}

export function countActiveAdvancedFilters(filters: AuditLogsFilterState): number {
    const dateRangeInvalid = hasInvalidDateRange(filters.startDate, filters.endDate);

    return [
        !dateRangeInvalid ? filters.startDate : '',
        !dateRangeInvalid ? filters.endDate : '',
        getValidUuidOrUndefined(filters.actorId),
        getValidUuidOrUndefined(filters.subjectId),
        getValidUuidOrUndefined(filters.entityId),
    ].filter(Boolean).length;
}

export function hasActiveAuditFilters(
    filters: AuditLogsFilterState,
    debouncedAction: string,
): boolean {
    return Boolean(
        debouncedAction ||
        filters.entityType ||
        filters.status ||
        filters.startDate ||
        filters.endDate ||
        filters.actorId.trim() ||
        filters.subjectId.trim() ||
        filters.entityId.trim(),
    );
}

export function buildAuditLogsQueryParams(
    filters: AuditLogsFilterState,
    debouncedAction: string,
    limit: number,
): AuditLogsFilterParams {
    const dateRangeInvalid = hasInvalidDateRange(filters.startDate, filters.endDate);

    return {
        limit,
        action: debouncedAction || undefined,
        entityType: filters.entityType || undefined,
        status: filters.status || undefined,
        actorId: getValidUuidOrUndefined(filters.actorId),
        subjectId: getValidUuidOrUndefined(filters.subjectId),
        entityId: getValidUuidOrUndefined(filters.entityId),
        startDate: dateRangeInvalid ? undefined : toLocalDayBoundaryIso(filters.startDate, 'start'),
        endDate: dateRangeInvalid ? undefined : toLocalDayBoundaryIso(filters.endDate, 'end'),
    };
}
