import { AppError } from '@/common/exceptions/AppError';
import { getRequestContext } from '@/common/http/request-context';
import { logger } from '@/common/utils/logger';
import { sanitizeBody } from '@/common/utils/sanitize-body';
import { TransactionClient } from '@/database';
import * as Sentry from '@sentry/node';
import { AuditLogRow, IAuditLogsRepository } from './repositories/audit-logs.repository';
import { AuditLogsCursor, AuditLogsFilters, CreateAuditLogInput, CursorPaginatedAuditLogsResponse, RecordAuditLogInput } from './types/audit-logs.types';
import { decodeAuditLogsCursor, encodeAuditLogsCursor } from './utils/audit-logs-cursor';

export interface IAuditLogger {
    record(input: RecordAuditLogInput, tx?: TransactionClient): Promise<void>;
    recordBestEffort(input: RecordAuditLogInput): Promise<void>;
}

export const noopAuditLogger: IAuditLogger = {
    async record(): Promise<void> {
        // No-op padrão para testes unitários isolados que não verificam auditoria
    },
    async recordBestEffort(): Promise<void> {
        // No-op padrão para testes unitários isolados que não verificam auditoria
    },
};

function sanitizeMetadata(metadata?: Record<string, unknown>): Record<string, unknown> | null {
    if (!metadata || Object.keys(metadata).length === 0) {
        return null;
    }

    return sanitizeBody(metadata) as Record<string, unknown>;
}

export class AuditLogsService implements IAuditLogger {
    constructor(private readonly auditLogsRepository: IAuditLogsRepository) {}

    private buildEntry(input: RecordAuditLogInput): CreateAuditLogInput {
        const ctx = getRequestContext();

        return {
            actorId: input.actorId !== undefined ? input.actorId : (ctx?.actorId ?? null),
            action: input.action,
            status: input.status ?? 'success',
            entityType: input.entityType,
            entityId: input.entityId ?? null,
            subjectId: input.subjectId ?? null,
            metadata: sanitizeMetadata(input.metadata),
            ipAddress: ctx?.ipAddress ?? null,
            userAgent: ctx?.userAgent ?? null,
            requestId: ctx?.requestId ?? null,
        };
    }

    async record(input: RecordAuditLogInput, tx?: TransactionClient): Promise<void> {
        const entry = this.buildEntry(input);
        await this.auditLogsRepository.create(entry, tx);
    }

    async recordBestEffort(input: RecordAuditLogInput): Promise<void> {
        try {
            const entry = this.buildEntry(input);
            await this.auditLogsRepository.create(entry);
        } catch (error) {
            logger.error({ err: error, action: input.action, entityType: input.entityType }, '[AuditLogs] Falha ao gravar registro de auditoria');
            Sentry.captureException(error, {
                tags: { component: 'audit-logs', action: input.action },
            });
        }
    }

    async list(limit: number, filters?: AuditLogsFilters, cursor?: string): Promise<CursorPaginatedAuditLogsResponse> {
        let decodedCursor: AuditLogsCursor | undefined;
        if (cursor !== undefined) {
            const parsed = decodeAuditLogsCursor(cursor);
            if (!parsed) {
                throw new AppError('Cursor de paginação inválido.', 400);
            }
            decodedCursor = parsed;
        }

        const { logs, hasMore } = await this.auditLogsRepository.findMany(limit, filters, decodedCursor);
        const lastLog = logs.at(-1) as AuditLogRow | undefined;
        const nextCursor =
            hasMore && lastLog
                ? encodeAuditLogsCursor({
                      createdAt: lastLog.createdAt,
                      createdAtRaw: lastLog.createdAtRaw ?? lastLog.createdAt.toISOString(),
                      id: lastLog.id,
                  })
                : null;

        return {
            logs,
            meta: {
                limit,
                hasMore,
                nextCursor,
            },
        };
    }
}
