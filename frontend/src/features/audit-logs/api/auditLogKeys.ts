import type { AuditLogsFilterParams } from '../types';

export const auditLogKeys = {
    all: ['audit-logs'] as const,
    lists: () => [...auditLogKeys.all, 'list'] as const,
    list: (params: AuditLogsFilterParams) => [...auditLogKeys.lists(), params] as const,
};
