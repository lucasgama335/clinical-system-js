import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { auditLogs, users } from '@/database/schema';
import { deleteInBatches } from '@/database/utils/delete-in-batches';
import { and, desc, eq, gte, like, lt, lte, sql } from 'drizzle-orm';
import { AuditLog, AuditLogsCursor, AuditLogsFilters, AuditLogsFindManyResponse, CreateAuditLogInput } from '../types/audit-logs.types';

export interface AuditLogRow extends AuditLog {
    createdAtRaw?: string;
}

export interface IAuditLogsRepository {
    create(data: CreateAuditLogInput, db?: TransactionClient): Promise<AuditLog>;
    findMany(limit: number, filters?: AuditLogsFilters, cursor?: AuditLogsCursor): Promise<AuditLogsFindManyResponse>;
    deleteOlderThan(beforeDate: Date): Promise<number>;
}

export class DrizzleAuditLogsRepository implements IAuditLogsRepository {
    constructor(private readonly db: DatabaseType) {}

    async create(data: CreateAuditLogInput, db?: TransactionClient): Promise<AuditLog> {
        const executor = db || this.db;
        const [created] = await executor
            .insert(auditLogs)
            .values({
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
            })
            .returning();

        return created;
    }

    async findMany(limit: number, filters?: AuditLogsFilters, cursor?: AuditLogsCursor): Promise<AuditLogsFindManyResponse> {
        const conditions = [];

        if (filters?.actorId) {
            conditions.push(eq(auditLogs.actorId, filters.actorId));
        }
        if (filters?.subjectId) {
            conditions.push(eq(auditLogs.subjectId, filters.subjectId));
        }
        if (filters?.entityType) {
            conditions.push(eq(auditLogs.entityType, filters.entityType));
        }
        if (filters?.entityId) {
            conditions.push(eq(auditLogs.entityId, filters.entityId));
        }
        if (filters?.action) {
            conditions.push(like(auditLogs.action, `${escapeLikePattern(filters.action.toLowerCase())}%`));
        }
        if (filters?.status) {
            conditions.push(eq(auditLogs.status, filters.status));
        }
        if (filters?.startDate) {
            conditions.push(gte(auditLogs.createdAt, filters.startDate));
        }
        if (filters?.endDate) {
            conditions.push(lte(auditLogs.createdAt, filters.endDate));
        }
        if (cursor) {
            // Preserva a precisão de microssegundos do PostgreSQL via `created_at::text` no cursor
            // e mantém o uso do índice B-tree composto `(created_at, id)`
            conditions.push(sql`(${auditLogs.createdAt}, ${auditLogs.id}) < (${cursor.createdAtRaw}::timestamptz, ${cursor.id}::uuid)`);
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const rows = await this.db
            .select({
                id: auditLogs.id,
                actorId: auditLogs.actorId,
                action: auditLogs.action,
                status: auditLogs.status,
                entityType: auditLogs.entityType,
                entityId: auditLogs.entityId,
                subjectId: auditLogs.subjectId,
                metadata: auditLogs.metadata,
                ipAddress: auditLogs.ipAddress,
                userAgent: auditLogs.userAgent,
                requestId: auditLogs.requestId,
                createdAt: auditLogs.createdAt,
                createdAtRaw: sql<string>`${auditLogs.createdAt}::text`,
                actorFirstName: users.firstName,
                actorLastName: users.lastName,
                actorEmail: users.email,
            })
            .from(auditLogs)
            .leftJoin(users, eq(auditLogs.actorId, users.id))
            .where(whereClause)
            .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
            .limit(limit + 1);

        const hasMore = rows.length > limit;
        const sliced = hasMore ? rows.slice(0, limit) : rows;
        const logs: AuditLogRow[] = sliced.map(
            ({ createdAtRaw, actorFirstName, actorLastName, actorEmail, ...log }) => ({
                ...log,
                actorName:
                    [actorFirstName, actorLastName].filter(Boolean).join(' ').trim() || null,
                actorEmail: actorEmail ?? null,
                ...(createdAtRaw ? { createdAtRaw } : {}),
            }),
        );

        return { logs, hasMore };
    }

    async deleteOlderThan(beforeDate: Date): Promise<number> {
        return deleteInBatches(this.db, auditLogs, auditLogs.id, lt(auditLogs.createdAt, beforeDate));
    }
}
