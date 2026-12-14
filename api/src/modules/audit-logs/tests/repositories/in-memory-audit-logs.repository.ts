import { TransactionClient } from '@/database';
import { randomUUID } from 'node:crypto';
import { IAuditLogsRepository } from '../../repositories/audit-logs.repository';
import { AuditLog, AuditLogsCursor, AuditLogsFilters, AuditLogsFindManyResponse, CreateAuditLogInput } from '../../types/audit-logs.types';

export class InMemoryAuditLogsRepository implements IAuditLogsRepository {
    public items: AuditLog[] = [];

    async create(data: CreateAuditLogInput, _db?: TransactionClient): Promise<AuditLog> {
        const record: AuditLog = {
            id: randomUUID(),
            actorId: data.actorId,
            action: data.action,
            status: data.status,
            entityType: data.entityType,
            entityId: data.entityId,
            subjectId: data.subjectId,
            metadata: data.metadata,
            ipAddress: data.ipAddress,
            userAgent: data.userAgent,
            requestId: data.requestId,
            createdAt: new Date(),
        };

        this.items.push(record);
        return record;
    }

    async findMany(limit: number, filters?: AuditLogsFilters, cursor?: AuditLogsCursor): Promise<AuditLogsFindManyResponse> {
        let filtered = [...this.items];

        if (filters?.actorId) {
            filtered = filtered.filter((item) => item.actorId === filters.actorId);
        }
        if (filters?.subjectId) {
            filtered = filtered.filter((item) => item.subjectId === filters.subjectId);
        }
        if (filters?.entityType) {
            filtered = filtered.filter((item) => item.entityType === filters.entityType);
        }
        if (filters?.entityId) {
            filtered = filtered.filter((item) => item.entityId === filters.entityId);
        }
        if (filters?.action) {
            const term = filters.action.toLowerCase();
            filtered = filtered.filter((item) => item.action.toLowerCase().startsWith(term));
        }
        if (filters?.status) {
            filtered = filtered.filter((item) => item.status === filters.status);
        }
        if (filters?.startDate) {
            filtered = filtered.filter((item) => item.createdAt >= filters.startDate!);
        }
        if (filters?.endDate) {
            filtered = filtered.filter((item) => item.createdAt <= filters.endDate!);
        }
        if (cursor) {
            const cursorMs = cursor.createdAt.getTime();
            filtered = filtered.filter((item) => {
                const itemMs = item.createdAt.getTime();
                if (itemMs < cursorMs) return true;
                if (itemMs > cursorMs) return false;
                return item.id.localeCompare(cursor.id) < 0;
            });
        }

        filtered.sort((a, b) => {
            const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
            return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
        });

        const hasMore = filtered.length > limit;
        const logs = hasMore ? filtered.slice(0, limit) : filtered;

        return { logs, hasMore };
    }

    async deleteOlderThan(beforeDate: Date): Promise<number> {
        const before = this.items.length;
        this.items = this.items.filter((item) => item.createdAt >= beforeDate);
        return before - this.items.length;
    }
}
