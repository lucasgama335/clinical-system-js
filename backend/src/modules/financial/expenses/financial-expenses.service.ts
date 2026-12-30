import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { getTodayClinicIsoDate } from '@/modules/patients/registration/patients.schemas';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IExpenseCategoriesRepository } from './expense-categories.repository';
import type { IExpenseReferencesRepository } from './expense-references.repository';
import type { IFinancialPartnersRepository } from './financial-partners.repository';
import type { IFinancialExpensesRepository } from './financial-expenses.repository';
import type {
    AddExpensePaymentInput,
    CashFlowPeriod,
    CashFlowSummary,
    CreateExpenseInput,
    ExpenseOptions,
    FinancialExpenseView,
    FinancialExpensesListFilters,
    FinancialExpenseStatus,
    UpdateExpenseInput,
} from './expenses.types';

function isValidCalendarDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function formatClinicIsoDate(date: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date);
}

export class FinancialExpensesService {
    constructor(
        private readonly expensesRepository: IFinancialExpensesRepository,
        private readonly partnersRepository: Pick<IFinancialPartnersRepository, 'findById'>,
        private readonly categoriesRepository: Pick<IExpenseCategoriesRepository, 'findById'>,
        private readonly referencesRepository: Pick<IExpenseReferencesRepository, 'findDepartmentById' | 'findProfessionalById' | 'findPaymentMethodById' | 'listOptions'>,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly now: () => Date = () => new Date(),
    ) {}

    private getTodayIso(): string {
        return getTodayClinicIsoDate(this.now());
    }

    private async resolveSupplier(supplierId: string | null | undefined): Promise<string | null> {
        if (!supplierId) return null;
        const partner = await this.partnersRepository.findById(supplierId);
        if (!partner) {
            throw new AppError('Fornecedor informado não foi encontrado.', 400);
        }
        if (partner.kind === 'client') {
            throw new AppError('O parceiro informado é apenas cliente e não pode ser vinculado como fornecedor.', 400);
        }
        return partner.id;
    }

    private async resolveCategory(categoryId: string): Promise<string> {
        const category = await this.categoriesRepository.findById(categoryId);
        if (!category) {
            throw new AppError('Categoria de despesa informada não foi encontrada.', 400);
        }
        return category.id;
    }

    private async resolveProfessional(professionalId: string | null | undefined): Promise<{ id: string | null; name: string | null }> {
        if (!professionalId) return { id: null, name: null };
        const professional = await this.referencesRepository.findProfessionalById(professionalId);
        if (!professional) {
            throw new AppError('Profissional informado não foi encontrado.', 400);
        }
        if (!professional.isActive) {
            throw new AppError('Profissional informado está inativo.', 400);
        }
        return { id: professional.id, name: professional.name };
    }

    private async resolveDepartment(departmentId: string | null | undefined): Promise<{ id: string | null; name: string | null }> {
        if (!departmentId) return { id: null, name: null };
        const department = await this.referencesRepository.findDepartmentById(departmentId);
        if (!department) {
            throw new AppError('Departamento informado não foi encontrado.', 400);
        }
        return { id: department.id, name: department.name };
    }

    private async resolvePaymentMethod(paymentMethodId: string | null | undefined): Promise<{ id: string | null; name: string | null }> {
        if (!paymentMethodId) return { id: null, name: null };
        const method = await this.referencesRepository.findPaymentMethodById(paymentMethodId);
        if (!method || !method.isActive) {
            throw new AppError('Meio de pagamento informado não foi encontrado ou está inativo.', 400);
        }
        return { id: method.id, name: method.name };
    }

    private validateAmount(amountCents: number): void {
        if (!Number.isInteger(amountCents) || amountCents <= 0) {
            throw new AppError('O valor da despesa deve ser maior que zero.', 400);
        }
    }

    async options(): Promise<ExpenseOptions> {
        return this.referencesRepository.listOptions();
    }

    async list(filters: FinancialExpensesListFilters) {
        const result = await this.expensesRepository.findMany(filters, this.getTodayIso());
        return {
            expenses: result.expenses,
            summary: result.summary,
            meta: {
                page: filters.page,
                limit: filters.limit,
                total: result.total,
                totalPages: Math.ceil(result.total / filters.limit) || 1,
            },
        };
    }

    async show(id: string): Promise<FinancialExpenseView> {
        const expense = await this.expensesRepository.findById(id);
        if (!expense) {
            throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
        }
        return expense;
    }

    async create(data: CreateExpenseInput, actorId: string): Promise<FinancialExpenseView> {
        assertActorId(actorId);
        this.validateAmount(data.amountCents);

        if (data.description.trim().length < 2) {
            throw new AppError('A descrição da despesa deve ter no mínimo 2 caracteres.', 400);
        }
        if (!isValidCalendarDate(data.dueDate)) {
            throw new AppError('O vencimento deve estar no formato válido AAAA-MM-DD.', 400);
        }

        const supplierId = await this.resolveSupplier(data.supplierId);
        const categoryId = await this.resolveCategory(data.categoryId);
        const professional = await this.resolveProfessional(data.professionalId);
        const department = await this.resolveDepartment(data.departmentId);

        if (data.initialPayment) {
            if (!Number.isInteger(data.initialPayment.amountCents) || data.initialPayment.amountCents <= 0) {
                throw new AppError('O valor do pagamento deve ser maior que zero.', 400);
            }
            if (data.initialPayment.amountCents > data.amountCents) {
                throw new AppError('O valor do pagamento não pode ser maior que o valor da despesa.', 400);
            }
        }
        const initialPaymentMethod = data.initialPayment ? await this.resolvePaymentMethod(data.initialPayment.paymentMethodId) : null;

        const createdId = await this.expensesRepository.transaction(async (tx) => {
            const created = await this.expensesRepository.create(
                {
                    description: data.description.trim(),
                    supplierId,
                    categoryId,
                    professionalId: professional.id,
                    professionalName: professional.name,
                    departmentId: department.id,
                    departmentName: department.name,
                    amountCents: data.amountCents,
                    dueDate: data.dueDate,
                    notes: data.notes?.trim() || null,
                    createdById: actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_EXPENSE_CREATED,
                    entityType: 'financial_expense',
                    entityId: created.id,
                    metadata: {
                        amountCents: created.amountCents,
                        dueDate: created.dueDate,
                        supplierId: created.supplierId,
                        categoryId: created.categoryId,
                        professionalId: created.professionalId,
                        departmentId: created.departmentId,
                        hasInitialPayment: Boolean(data.initialPayment),
                    },
                },
                tx,
            );

            if (data.initialPayment) {
                await this.expensesRepository.addPayment(
                    {
                        expenseId: created.id,
                        amountCents: data.initialPayment.amountCents,
                        paidAt: data.initialPayment.paidAt,
                        paymentMethodId: initialPaymentMethod?.id ?? null,
                        paymentMethodName: initialPaymentMethod?.name ?? null,
                        notes: data.initialPayment.notes?.trim() || null,
                        createdById: actorId,
                    },
                    tx,
                );
                await this.expensesRepository.syncPaymentSummary(created.id, actorId, tx);
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.FINANCIAL_EXPENSE_PAYMENT_RECORDED,
                        entityType: 'financial_expense',
                        entityId: created.id,
                        metadata: {
                            amountCents: data.initialPayment.amountCents,
                            paidAt: data.initialPayment.paidAt.toISOString(),
                            paymentMethodId: initialPaymentMethod?.id ?? null,
                        },
                    },
                    tx,
                );
            }

            return created.id;
        });

        return this.show(createdId);
    }

    async update(id: string, data: UpdateExpenseInput, actorId: string): Promise<FinancialExpenseView> {
        assertActorId(actorId);

        if (data.description !== undefined && data.description.trim().length < 2) {
            throw new AppError('A descrição da despesa deve ter no mínimo 2 caracteres.', 400);
        }
        if (data.amountCents !== undefined) {
            this.validateAmount(data.amountCents);
        }
        if (data.dueDate !== undefined && !isValidCalendarDate(data.dueDate)) {
            throw new AppError('O vencimento deve estar no formato válido AAAA-MM-DD.', 400);
        }

        const resolvedSupplierId = data.supplierId !== undefined ? await this.resolveSupplier(data.supplierId) : undefined;
        const resolvedCategoryId = data.categoryId !== undefined ? await this.resolveCategory(data.categoryId) : undefined;
        const resolvedProfessional = data.professionalId !== undefined ? await this.resolveProfessional(data.professionalId) : undefined;
        const resolvedDepartment = data.departmentId !== undefined ? await this.resolveDepartment(data.departmentId) : undefined;

        return this.expensesRepository.transaction(async (tx) => {
            const existing = await this.expensesRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }
            if (existing.status === 'cancelled') {
                throw new AppError('Uma despesa cancelada não pode ser editada.', 409);
            }
            if (existing.status === 'paid') {
                throw new AppError('Uma despesa já paga não pode ser editada. Desfaça o pagamento para alterá-la.', 409);
            }

            const nextDescription = data.description !== undefined ? data.description.trim() : existing.description;
            if (nextDescription.length < 2) {
                throw new AppError('A descrição da despesa deve ter no mínimo 2 caracteres.', 400);
            }
            const nextAmountCents = data.amountCents ?? existing.amountCents;
            this.validateAmount(nextAmountCents);
            if (nextAmountCents < existing.paidTotalCents) {
                throw new AppError('O valor da despesa não pode ser menor que o total já pago.', 400);
            }
            const nextDueDate = data.dueDate ?? existing.dueDate;
            if (!isValidCalendarDate(nextDueDate)) {
                throw new AppError('O vencimento deve estar no formato válido AAAA-MM-DD.', 400);
            }

            const payload: {
                description?: string;
                supplierId?: string | null;
                categoryId?: string;
                professionalId?: string | null;
                professionalName?: string | null;
                departmentId?: string | null;
                departmentName?: string | null;
                amountCents?: number;
                dueDate?: string;
                notes?: string | null;
            } = {};
            const changedFields: string[] = [];

            if (nextDescription !== existing.description) {
                payload.description = nextDescription;
                changedFields.push('description');
            }
            if (resolvedSupplierId !== undefined && resolvedSupplierId !== existing.supplierId) {
                payload.supplierId = resolvedSupplierId;
                changedFields.push('supplierId');
            }
            if (resolvedCategoryId !== undefined && resolvedCategoryId !== existing.categoryId) {
                payload.categoryId = resolvedCategoryId;
                changedFields.push('categoryId');
            }
            if (
                resolvedProfessional !== undefined &&
                (resolvedProfessional.id !== existing.professionalId || resolvedProfessional.name !== existing.professionalName)
            ) {
                payload.professionalId = resolvedProfessional.id;
                payload.professionalName = resolvedProfessional.name;
                changedFields.push('professionalId');
            }
            if (
                resolvedDepartment !== undefined &&
                (resolvedDepartment.id !== existing.departmentId || resolvedDepartment.name !== existing.departmentName)
            ) {
                payload.departmentId = resolvedDepartment.id;
                payload.departmentName = resolvedDepartment.name;
                changedFields.push('departmentId');
            }
            if (nextAmountCents !== existing.amountCents) {
                payload.amountCents = nextAmountCents;
                changedFields.push('amountCents');
            }
            if (nextDueDate !== existing.dueDate) {
                payload.dueDate = nextDueDate;
                changedFields.push('dueDate');
            }
            if (data.notes !== undefined) {
                const nextNotes = data.notes?.trim() || null;
                if (nextNotes !== existing.notes) {
                    payload.notes = nextNotes;
                    changedFields.push('notes');
                }
            }

            if (changedFields.length === 0) {
                return existing;
            }

            let nextStatus: FinancialExpenseStatus = 'pending';
            if (existing.paidTotalCents >= nextAmountCents) nextStatus = 'paid';
            else if (existing.paidTotalCents > 0) nextStatus = 'partial';

            const updated = await this.expensesRepository.update(
                id,
                {
                    ...payload,
                    ...(nextStatus !== existing.status ? { status: nextStatus } : {}),
                    updatedById: actorId,
                },
                tx,
            );
            if (!updated) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_EXPENSE_UPDATED,
                    entityType: 'financial_expense',
                    entityId: id,
                    metadata: { changedFields },
                },
                tx,
            );

            return updated;
        });
    }

    async addPayment(expenseId: string, data: AddExpensePaymentInput, actorId: string): Promise<FinancialExpenseView> {
        assertActorId(actorId);

        if (!Number.isInteger(data.amountCents) || data.amountCents <= 0) {
            throw new AppError('O valor do pagamento deve ser maior que zero.', 400);
        }

        const paymentMethod = await this.resolvePaymentMethod(data.paymentMethodId);
        const paidAt = data.paidAt instanceof Date && !Number.isNaN(data.paidAt.getTime()) ? data.paidAt : this.now();

        return this.expensesRepository.transaction(async (tx) => {
            const existing = await this.expensesRepository.findByIdForUpdate(expenseId, tx);
            if (!existing) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }
            if (existing.status === 'cancelled') {
                throw new AppError('Não é possível registrar pagamento em uma despesa cancelada.', 409);
            }
            if (existing.status === 'paid') {
                throw new AppError('Esta despesa já está totalmente paga.', 409);
            }
            const remainingCents = existing.amountCents - existing.paidTotalCents;
            if (data.amountCents > remainingCents) {
                throw new AppError('O valor do pagamento não pode ser maior que o saldo restante da despesa.', 400);
            }

            await this.expensesRepository.addPayment(
                {
                    expenseId,
                    amountCents: data.amountCents,
                    paidAt,
                    paymentMethodId: paymentMethod.id,
                    paymentMethodName: paymentMethod.name,
                    notes: data.notes?.trim() || null,
                    createdById: actorId,
                },
                tx,
            );

            const updated = await this.expensesRepository.syncPaymentSummary(expenseId, actorId, tx);
            if (!updated) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_EXPENSE_PAYMENT_RECORDED,
                    entityType: 'financial_expense',
                    entityId: expenseId,
                    metadata: {
                        amountCents: data.amountCents,
                        paidAt: paidAt.toISOString(),
                        paymentMethodId: paymentMethod.id,
                    },
                },
                tx,
            );

            return updated;
        });
    }

    async removePayment(expenseId: string, paymentId: string, actorId: string): Promise<FinancialExpenseView> {
        assertActorId(actorId);

        return this.expensesRepository.transaction(async (tx) => {
            const existing = await this.expensesRepository.findByIdForUpdate(expenseId, tx);
            if (!existing) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }
            const payment = await this.expensesRepository.findPaymentById(expenseId, paymentId, tx);
            if (!payment) {
                throw new AppError('Pagamento não encontrado para esta despesa.', 404);
            }
            const removed = await this.expensesRepository.removePayment(expenseId, paymentId, tx);
            if (!removed) {
                throw new AppError('Pagamento não encontrado para esta despesa.', 404);
            }
            const updated = await this.expensesRepository.syncPaymentSummary(expenseId, actorId, tx);
            if (!updated) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_EXPENSE_PAYMENT_REMOVED,
                    entityType: 'financial_expense',
                    entityId: expenseId,
                    metadata: {
                        paymentId,
                        amountCents: payment.amountCents,
                        paidAt: payment.paidAt.toISOString(),
                    },
                },
                tx,
            );
            return updated;
        });
    }

    async cancel(expenseId: string, cancellationReason: string | null | undefined, actorId: string): Promise<FinancialExpenseView> {
        assertActorId(actorId);

        return this.expensesRepository.transaction(async (tx) => {
            const existing = await this.expensesRepository.findByIdForUpdate(expenseId, tx);
            if (!existing) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }
            if (existing.status === 'cancelled') {
                throw new AppError('Esta despesa já está cancelada.', 409);
            }
            if (existing.paidTotalCents > 0 || (existing.payments?.length ?? 0) > 0) {
                throw new AppError('Remova os pagamentos registrados antes de cancelar a despesa.', 409);
            }

            const cancelled = await this.expensesRepository.cancel(
                expenseId,
                {
                    cancelledById: actorId,
                    cancellationReason: cancellationReason?.trim() || null,
                    cancelledAt: this.now(),
                },
                tx,
            );
            if (!cancelled) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_EXPENSE_CANCELLED,
                    entityType: 'financial_expense',
                    entityId: expenseId,
                    metadata: { cancellationReason: cancellationReason?.trim() || null },
                },
                tx,
            );
            return cancelled;
        });
    }

    async delete(expenseId: string, actorId: string): Promise<void> {
        assertActorId(actorId);

        await this.expensesRepository.transaction(async (tx) => {
            const existing = await this.expensesRepository.findByIdForUpdate(expenseId, tx);
            if (!existing) {
                throw new AppError('Despesa não encontrada em nossa base de dados.', 404);
            }
            if (existing.origin === 'recurring') {
                throw new AppError('Despesas geradas por recorrência não podem ser excluídas. Cancele a ocorrência.', 409);
            }
            if (existing.paidTotalCents > 0 || (existing.payments?.length ?? 0) > 0) {
                throw new AppError('Despesas com pagamentos registrados não podem ser excluídas. Remova os pagamentos antes.', 409);
            }

            await this.expensesRepository.delete(expenseId, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_EXPENSE_DELETED,
                    entityType: 'financial_expense',
                    entityId: expenseId,
                    metadata: { amountCents: existing.amountCents, dueDate: existing.dueDate },
                },
                tx,
            );
        });
    }

    async cashFlowSummary(period: CashFlowPeriod): Promise<CashFlowSummary> {
        const aggregate = await this.expensesRepository.getCashFlowAggregate(period, this.getTodayIso());
        return {
            periodStart: period.startDate ? formatClinicIsoDate(period.startDate) : null,
            periodEnd: period.endDate ? formatClinicIsoDate(period.endDate) : null,
            incomeReceivedCents: aggregate.incomeReceivedCents,
            expensesPaidCents: aggregate.expensesPaidCents,
            netResultCents: aggregate.incomeReceivedCents - aggregate.expensesPaidCents,
            openPayablesCents: aggregate.openPayablesCents,
            overduePayablesCents: aggregate.overduePayablesCents,
            activeRecurringMonthlyCents: aggregate.activeRecurringMonthlyCents,
        };
    }
}
