import { AppError } from '@/common/exceptions/AppError';
import type { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type {
    BudgetDentalFollowupItemInput,
    CreateDentalFollowupsFromBudgetInput,
    IBudgetDentalFollowupGateway,
} from '@/modules/patients/budgets/patient-budgets.dental-followup-gateway';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import type { IDentalFollowupsRepository } from './repositories/dental-followups.repository';

export class DentalFollowupBudgetGateway implements IBudgetDentalFollowupGateway {
    private readonly auditLogger: IAuditLogger;

    constructor(
        private readonly followupsRepository: Pick<IDentalFollowupsRepository, 'findExistingBudgetItemIds' | 'findDentalServiceById' | 'create' | 'createHistory'>,
        private readonly usersRepository: Pick<IUsersRepository, 'findById'>,
        auditLogger: IAuditLogger = noopAuditLogger,
    ) {
        this.auditLogger = auditLogger;
    }

    private async resolveActorName(actorId: string): Promise<string> {
        const user = await this.usersRepository.findById(actorId);
        if (!user) return 'Usuário';
        return `${user.firstName} ${user.lastName}`.trim() || user.email;
    }

    private async validateItem(item: BudgetDentalFollowupItemInput, tx: TransactionClient): Promise<{ serviceName: string; professionalName: string }> {
        const service = await this.followupsRepository.findDentalServiceById(item.serviceId, tx);
        if (!service) {
            throw new AppError(`O serviço "${item.serviceName}" não está ativo como serviço odontológico.`, 400, 'DENTAL_FOLLOWUP_SERVICE_NOT_FOUND');
        }
        const professional = await this.usersRepository.findById(item.professionalId);
        if (!professional || !professional.isActive) {
            throw new AppError(`O profissional "${item.professionalName}" não está ativo para o FollowUp Odontológico.`, 400, 'DENTAL_FOLLOWUP_PROFESSIONAL_NOT_FOUND');
        }
        const professionalName = `${professional.firstName} ${professional.lastName}`.trim() || item.professionalName;
        return { serviceName: service.name, professionalName };
    }

    async createFromBudget(
        tx: TransactionClient,
        input: CreateDentalFollowupsFromBudgetInput,
    ): Promise<{ createdCount: number; existingCount: number }> {
        const existingIds = await this.followupsRepository.findExistingBudgetItemIds(
            input.items.map((item) => item.budgetItemId),
            tx,
        );
        const actorName = await this.resolveActorName(input.actorId);
        let createdCount = 0;
        let existingCount = 0;

        for (const item of input.items) {
            if (existingIds.has(item.budgetItemId)) {
                existingCount += 1;
                continue;
            }
            const validated = await this.validateItem(item, tx);
            const description = `Orçamento #${input.budgetNumber} — ${input.budgetDescription}`.trim().slice(0, 5000);
            const created = await this.followupsRepository.create(
                {
                    patientId: input.patientId,
                    patientName: input.patientName,
                    professionalId: item.professionalId,
                    professionalName: validated.professionalName,
                    serviceId: item.serviceId,
                    serviceName: validated.serviceName,
                    description,
                    createdById: input.actorId,
                    toothCodes: item.toothCodes,
                    regions: item.regions,
                    budgetId: input.budgetId,
                    budgetItemId: item.budgetItemId,
                    financialOrderId: input.financialOrderId,
                },
                tx,
            );
            await this.followupsRepository.createHistory(
                {
                    followupId: created.id,
                    actorId: input.actorId,
                    actorName,
                    action: 'created',
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId: input.actorId,
                    action: AUDIT_ACTIONS.DENTAL_FOLLOWUP_CREATED,
                    entityType: 'dental_followup',
                    entityId: created.id,
                    subjectId: input.patientId,
                    metadata: {
                        stage: created.stage,
                        serviceName: validated.serviceName,
                        source: 'patient_budget',
                        budgetId: input.budgetId,
                        budgetNumber: input.budgetNumber,
                    },
                },
                tx,
            );
            createdCount += 1;
        }

        return { createdCount, existingCount };
    }
}
