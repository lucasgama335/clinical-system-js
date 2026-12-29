import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IExpenseCategoriesRepository } from './expense-categories.repository';
import type { CategoryOptionsFilters, CreateExpenseCategoryInput, ExpenseCategory, UpdateExpenseCategoryInput } from './expenses.types';

export class ExpenseCategoriesService {
    constructor(
        private readonly categoriesRepository: IExpenseCategoriesRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(page: number, limit: number, filters?: { search?: string; isActive?: boolean }) {
        const { categories, total } = await this.categoriesRepository.findMany(page, limit, filters);
        return {
            categories,
            meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
        };
    }

    async show(id: string): Promise<ExpenseCategory> {
        const category = await this.categoriesRepository.findById(id);
        if (!category) {
            throw new AppError('Categoria de despesa não encontrada em nossa base de dados.', 404);
        }
        return category;
    }

    async options(filters?: CategoryOptionsFilters): Promise<ExpenseCategory[]> {
        return this.categoriesRepository.listOptions(filters);
    }

    async create(data: CreateExpenseCategoryInput, actorId: string): Promise<ExpenseCategory> {
        assertActorId(actorId);
        const name = data.name.trim();
        if (name.length < 2) {
            throw new AppError('O nome da categoria deve ter no mínimo 2 caracteres.', 400);
        }

        const duplicate = await this.categoriesRepository.findByName(name);
        if (duplicate) {
            throw new AppError('Já existe uma categoria de despesa com este nome.', 409);
        }

        return this.categoriesRepository.transaction(async (tx) => {
            const created = await this.categoriesRepository.create(
                {
                    name,
                    description: data.description?.trim() || null,
                    isActive: data.isActive ?? true,
                    createdById: actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.EXPENSE_CATEGORY_CREATED,
                    entityType: 'expense_category',
                    entityId: created.id,
                    metadata: { name: created.name, isActive: created.isActive },
                },
                tx,
            );

            return created;
        });
    }

    async update(id: string, data: UpdateExpenseCategoryInput, actorId: string): Promise<ExpenseCategory> {
        assertActorId(actorId);

        const existing = await this.categoriesRepository.findById(id);
        if (!existing) {
            throw new AppError('Categoria de despesa não encontrada em nossa base de dados.', 404);
        }

        const nextName = data.name !== undefined ? data.name.trim() : existing.name;
        if (nextName.length < 2) {
            throw new AppError('O nome da categoria deve ter no mínimo 2 caracteres.', 400);
        }

        if (data.name !== undefined && nextName.toLowerCase() !== existing.name.toLowerCase()) {
            const duplicate = await this.categoriesRepository.findByName(nextName, id);
            if (duplicate) {
                throw new AppError('Já existe uma categoria de despesa com este nome.', 409);
            }
        }

        const payload: UpdateExpenseCategoryInput = {
            ...(data.name !== undefined ? { name: nextName } : {}),
            ...(data.description !== undefined ? { description: data.description?.trim() || null } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        };

        const changedFields = Object.keys(payload);
        if (changedFields.length === 0) {
            return existing;
        }

        return this.categoriesRepository.transaction(async (tx) => {
            const updated = await this.categoriesRepository.update(id, { ...payload, updatedById: actorId }, tx);
            if (!updated) {
                throw new AppError('Categoria de despesa não encontrada em nossa base de dados.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.EXPENSE_CATEGORY_UPDATED,
                    entityType: 'expense_category',
                    entityId: id,
                    metadata: { changedFields },
                },
                tx,
            );

            return updated;
        });
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);

        const existing = await this.categoriesRepository.findById(id);
        if (!existing) {
            throw new AppError('Categoria de despesa não encontrada em nossa base de dados.', 404);
        }

        if (await this.categoriesRepository.isReferenced(id)) {
            throw new AppError('Esta categoria está vinculada a despesas ou despesas recorrentes. Inative-a em vez de excluí-la.', 409);
        }

        await this.categoriesRepository.transaction(async (tx) => {
            await this.categoriesRepository.delete(id, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.EXPENSE_CATEGORY_DELETED,
                    entityType: 'expense_category',
                    entityId: id,
                    metadata: { name: existing.name },
                },
                tx,
            );
        });
    }
}
