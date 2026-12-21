import { AppError } from '@/common/exceptions/AppError';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IWhatsappOutboxRepository, WhatsappMessageListItem, WhatsappMetricsSummary } from '../repositories/whatsapp-outbox.repository';
import type { WhatsappMessagesListQuery, WhatsappMetricsSummaryQuery } from '../whatsapp.schemas';

const DEFAULT_METRICS_WINDOW_DAYS = 30;

export interface WhatsappMessagesListResult {
    messages: WhatsappMessageListItem[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export class WhatsappMessagesService {
    private readonly auditLogger: IAuditLogger;
    private readonly now: () => Date;

    constructor(
        private readonly outboxRepository: IWhatsappOutboxRepository,
        auditLogger: IAuditLogger = noopAuditLogger,
        now: () => Date = () => new Date(),
    ) {
        this.auditLogger = auditLogger;
        this.now = now;
    }

    async list(query: WhatsappMessagesListQuery): Promise<WhatsappMessagesListResult> {
        const { messages, total } = await this.outboxRepository.listMessages({
            page: query.page,
            limit: query.limit,
            status: query.status,
            category: query.category,
            patientId: query.patientId,
            campaignId: query.campaignId,
            from: query.from,
            to: query.to,
        });
        return {
            messages,
            meta: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages: Math.ceil(total / query.limit) || 1,
            },
        };
    }

    async cancel(id: string, actorId: string): Promise<{ message: { id: string; status: 'cancelled' } }> {
        const job = await this.outboxRepository.findById(id);
        if (!job) {
            throw new AppError('Mensagem não encontrada.', 404);
        }
        if (job.status !== 'pending') {
            throw new AppError('Somente mensagens pendentes na fila podem ser canceladas.', 400);
        }
        const cancelled = await this.outboxRepository.cancelPending(id);
        if (!cancelled) {
            throw new AppError('A mensagem não está mais pendente (pode ter sido processada agora). Atualize a lista.', 409);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_MESSAGE_CANCELLED,
            entityType: 'whatsapp_message',
            entityId: id,
            subjectId: job.patientId,
            metadata: { category: job.category, recipientType: job.recipientType },
        });
        return { message: { id, status: 'cancelled' } };
    }

    async metricsSummary(query: WhatsappMetricsSummaryQuery): Promise<WhatsappMetricsSummary> {
        const now = this.now();
        const to = query.to ?? now;
        const from = query.from ?? new Date(to.getTime() - DEFAULT_METRICS_WINDOW_DAYS * 86_400_000);
        return this.outboxRepository.getMetricsSummary(from, to);
    }
}
