import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IBudgetContractTemplatesRepository } from './budget-contract-templates.repository';
import type {
    BudgetContractTemplatesListQuery,
    CreateBudgetContractTemplateDTO,
    UpdateBudgetContractTemplateDTO,
} from './budget-contract-templates.schemas';
import type {
    BudgetContractTemplatesListResult,
    BudgetContractTemplateView,
    UpsertBudgetContractTemplateInput,
} from './budget-contract-templates.types';

function isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
}

export class BudgetContractTemplatesService {
    constructor(
        private readonly repository: IBudgetContractTemplatesRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(query: BudgetContractTemplatesListQuery, actorId: string): Promise<BudgetContractTemplatesListResult> {
        assertActorId(actorId);
        const { templates, total } = await this.repository.findPaginated({
            page: query.page,
            limit: query.limit,
            search: query.search,
        });
        const totalPages = Math.ceil(total / query.limit) || 1;
        return {
            templates,
            meta: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages,
            },
        };
    }

    async show(id: string, actorId: string): Promise<BudgetContractTemplateView> {
        assertActorId(actorId);
        const template = await this.repository.findById(id);
        if (!template) {
            throw new AppError('Modelo de contrato não encontrado.', 404);
        }
        return template;
    }

    async create(dto: CreateBudgetContractTemplateDTO, actorId: string): Promise<BudgetContractTemplateView> {
        assertActorId(actorId);
        const duplicate = await this.repository.findByNameInsensitive(dto.name);
        if (duplicate) {
            throw new AppError('Já existe um modelo de contrato com esse nome.', 409);
        }
        const data: UpsertBudgetContractTemplateInput = {
            name: dto.name,
            title: dto.title,
            content: dto.content,
            allowPatientSignature: dto.allowPatientSignature,
            allowProfessionalSignature: dto.allowProfessionalSignature,
            isDefault: dto.isDefault,
        };
        try {
            return await this.repository.transaction(async (tx) => {
                if (data.isDefault) {
                    await this.repository.clearDefault(tx);
                }
                const created = await this.repository.create({ ...data, createdById: actorId }, tx);
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.BUDGET_CONTRACT_TEMPLATE_CREATED,
                        entityType: 'budget_contract_template',
                        entityId: created.id,
                        metadata: {
                            name: created.name,
                            title: created.title,
                            isDefault: created.isDefault,
                            allowPatientSignature: created.allowPatientSignature,
                            allowProfessionalSignature: created.allowProfessionalSignature,
                        },
                    },
                    tx,
                );
                return created;
            });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new AppError('Já existe um modelo de contrato com esse nome.', 409);
            }
            throw error;
        }
    }

    async update(id: string, dto: UpdateBudgetContractTemplateDTO, actorId: string): Promise<BudgetContractTemplateView> {
        assertActorId(actorId);
        const existing = await this.repository.findById(id);
        if (!existing) {
            throw new AppError('Modelo de contrato não encontrado.', 404);
        }
        if (dto.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(dto.expectedUpdatedAt).getTime()) {
            throw new AppError('Este modelo de contrato foi alterado por outro usuário. Recarregue antes de salvar.', 409);
        }
        if (dto.name !== undefined) {
            const duplicate = await this.repository.findByNameInsensitive(dto.name, id);
            if (duplicate) {
                throw new AppError('Já existe um modelo de contrato com esse nome.', 409);
            }
        }
        const { expectedUpdatedAt: _expectedUpdatedAt, ...updateData } = dto;
        const changedFields = Object.keys(updateData).filter((key) => updateData[key as keyof typeof updateData] !== undefined);
        try {
            return await this.repository.transaction(async (tx) => {
                if (updateData.isDefault === true) {
                    await this.repository.clearDefault(tx, id);
                }
                const updated = await this.repository.update(id, { ...updateData, updatedById: actorId }, tx);
                if (!updated) {
                    throw new AppError('Modelo de contrato não encontrado.', 404);
                }
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.BUDGET_CONTRACT_TEMPLATE_UPDATED,
                        entityType: 'budget_contract_template',
                        entityId: updated.id,
                        metadata: {
                            changedFields,
                            isDefault: updated.isDefault,
                        },
                    },
                    tx,
                );
                return updated;
            });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new AppError('Já existe um modelo de contrato com esse nome.', 409);
            }
            throw error;
        }
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        const existing = await this.repository.findById(id);
        if (!existing) {
            throw new AppError('Modelo de contrato não encontrado.', 404);
        }
        await this.repository.transaction(async (tx) => {
            await this.repository.delete(id, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.BUDGET_CONTRACT_TEMPLATE_DELETED,
                    entityType: 'budget_contract_template',
                    entityId: existing.id,
                    metadata: {
                        name: existing.name,
                        title: existing.title,
                        isDefault: existing.isDefault,
                    },
                },
                tx,
            );
        });
    }
}
