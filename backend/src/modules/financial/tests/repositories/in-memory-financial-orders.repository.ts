import { AppError } from '@/common/exceptions/AppError';
import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import type { IFinancialOrdersRepository, PersistFinancialOrderPayload } from '../../repositories/financial-orders.repository';
import type { FinancialOrderView, FinancialOrdersKpiSummary, FinancialOrdersListFilters } from '../../types/financial-orders.types';

export class InMemoryFinancialOrdersRepository implements IFinancialOrdersRepository {
    public orders = new Map<string, FinancialOrderView>();
    public userDepartments = new Map<string, string[]>();

    async findByIdForUpdate(id: string): Promise<FinancialOrderView | null> {
        return this.orders.get(id) ?? null;
    }

    async findById(id: string): Promise<FinancialOrderView | null> {
        return this.orders.get(id) ?? null;
    }

    async findActiveByAppointmentId(appointmentId: string): Promise<FinancialOrderView | null> {
        for (const order of this.orders.values()) {
            if (order.appointmentId === appointmentId && order.status !== 'cancelled') {
                return order;
            }
        }
        return null;
    }

    async findByBudgetId(budgetId: string): Promise<FinancialOrderView | null> {
        for (const order of this.orders.values()) {
            if (order.budgetId === budgetId) {
                return order;
            }
        }
        return null;
    }

    async findByBudgetIdForUpdate(budgetId: string): Promise<FinancialOrderView | null> {
        return this.findByBudgetId(budgetId);
    }

    async findManyAndSummarize(
        filters: FinancialOrdersListFilters,
        scope: 'all' | 'own',
    ): Promise<{ orders: FinancialOrderView[]; total: number; summary: FinancialOrdersKpiSummary }> {
        let rows = Array.from(this.orders.values());

        if (filters.search) {
            const needle = filters.search.toLowerCase();
            rows = rows.filter((o) => o.patientName.toLowerCase().includes(needle));
        }
        if (filters.status) {
            rows = rows.filter((o) => o.status === filters.status);
        }
        if (filters.billingType) {
            rows = rows.filter((o) => o.billingType === filters.billingType);
        }
        if (filters.startDate) {
            const startMs = filters.startDate.getTime();
            rows = rows.filter((o) => o.occurredAt.getTime() >= startMs);
        }
        if (filters.endDate) {
            const endMs = filters.endDate.getTime();
            rows = rows.filter((o) => o.occurredAt.getTime() <= endMs);
        }
        const selectedDepartmentIds = filters.departmentIds ?? [];
        const matchesItemFilters = (item: FinancialOrderView['items'][number]): boolean => {
            if (filters.professionalId && item.professionalId !== filters.professionalId) {
                return false;
            }
            if (selectedDepartmentIds.length > 0) {
                const departments = item.professionalId ? (this.userDepartments.get(item.professionalId) ?? []) : [];
                if (!departments.some((departmentId) => selectedDepartmentIds.includes(departmentId))) {
                    return false;
                }
            }
            return true;
        };
        const requiresItemFilter = Boolean(filters.professionalId) || selectedDepartmentIds.length > 0;
        if (requiresItemFilter) {
            rows = rows.filter((o) => o.items.some(matchesItemFilters));
        }
        if (filters.paymentMethodId) {
            rows = rows.filter((o) => o.payments.some((p) => p.paymentMethodId === filters.paymentMethodId));
        }

        rows.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
        const total = rows.length;
        const offset = (filters.page - 1) * filters.limit;

        const nonCancelled = rows.filter((o) => o.status !== 'cancelled');
        let grossBilledCents = 0;
        let totalFeeCents = 0;
        let totalMaterialCostCents = 0;
        let professionalCommissionCents = 0;
        let clinicNetCents = 0;
        let ownPaidItemsGross = 0;
        let ownPendingItemsGross = 0;

        for (const order of nonCancelled) {
            const matchingItems = requiresItemFilter ? order.items.filter(matchesItemFilters) : order.items;
            for (const item of matchingItems) {
                grossBilledCents += item.grossAmountCents;
                totalFeeCents += item.allocatedFeeCents;
                totalMaterialCostCents += item.materialCostCents;
                professionalCommissionCents += item.professionalAmountCents;
                clinicNetCents += item.clinicAmountCents;
                if (order.status === 'paid') {
                    ownPaidItemsGross += item.grossAmountCents;
                } else {
                    ownPendingItemsGross += item.grossAmountCents;
                }
            }
        }

        const receivedPaidCents = scope === 'own' ? ownPaidItemsGross : nonCancelled.reduce((acc, o) => acc + o.totalPaidCents, 0);
        const pendingBalanceCents = scope === 'own' ? ownPendingItemsGross : nonCancelled.reduce((acc, o) => acc + (o.grossTotalCents - o.totalPaidCents), 0);

        return {
            orders: rows.slice(offset, offset + filters.limit),
            total,
            summary: {
                scope,
                ordersCount: nonCancelled.length,
                paidOrdersCount: nonCancelled.filter((o) => o.status === 'paid').length,
                grossBilledCents,
                receivedPaidCents,
                pendingBalanceCents,
                totalFeeCents,
                totalMaterialCostCents,
                professionalCommissionCents,
                clinicNetCents,
            },
        };
    }

    async create(data: PersistFinancialOrderPayload): Promise<FinancialOrderView> {
        const id = crypto.randomUUID();
        const now = new Date();
        const { calculated } = data;
        const order: FinancialOrderView = {
            id,
            patientId: data.patientId,
            patientName: data.patientName,
            appointmentId: data.appointmentId,
            budgetId: data.budgetId ?? null,
            billingType: data.billingType,
            pricingMode: data.pricingMode,
            status: calculated.status,
            subtotalCents: calculated.subtotalCents,
            discountCents: calculated.discountCents,
            grossTotalCents: calculated.grossTotalCents,
            totalPaidCents: calculated.totalPaidCents,
            totalFeeCents: calculated.totalFeeCents,
            totalMaterialCostCents: calculated.totalMaterialCostCents,
            netTotalCents: calculated.netTotalCents,
            notes: data.notes,
            occurredAt: data.occurredAt,
            createdById: data.actorId,
            updatedById: data.actorId,
            createdAt: now,
            updatedAt: now,
            items: calculated.items.map((item) => ({
                id: crypto.randomUUID(),
                orderId: id,
                ...item,
            })),
            payments: calculated.payments.map((payment) => ({
                id: crypto.randomUUID(),
                orderId: id,
                ...payment,
                createdById: data.actorId,
                createdAt: now,
            })),
        };
        this.orders.set(id, order);
        return order;
    }

    async replaceOrderGraph(id: string, data: Omit<PersistFinancialOrderPayload, 'patientId' | 'patientName' | 'appointmentId'>): Promise<FinancialOrderView | null> {
        const existing = this.orders.get(id);
        if (!existing) return null;

        const now = new Date(existing.updatedAt.getTime() + 1000);
        const { calculated } = data;
        const updated: FinancialOrderView = {
            ...existing,
            billingType: data.billingType,
            pricingMode: data.pricingMode,
            status: calculated.status,
            subtotalCents: calculated.subtotalCents,
            discountCents: calculated.discountCents,
            grossTotalCents: calculated.grossTotalCents,
            totalPaidCents: calculated.totalPaidCents,
            totalFeeCents: calculated.totalFeeCents,
            totalMaterialCostCents: calculated.totalMaterialCostCents,
            netTotalCents: calculated.netTotalCents,
            notes: data.notes,
            occurredAt: data.occurredAt,
            updatedById: data.actorId,
            updatedAt: now,
            items: calculated.items.map((item) => ({
                id: crypto.randomUUID(),
                orderId: id,
                ...item,
            })),
            payments: calculated.payments.map((payment) => ({
                id: crypto.randomUUID(),
                orderId: id,
                ...payment,
                createdById: data.actorId,
                createdAt: now,
            })),
        };
        this.orders.set(id, updated);
        return updated;
    }

    async delete(id: string, _db?: TransactionClient, options?: { force?: boolean; requireUnpaid?: boolean }): Promise<void> {
        if (options?.requireUnpaid) {
            const existing = this.orders.get(id);
            if (!existing || existing.totalPaidCents > 0 || existing.status === 'paid') {
                throw new AppError(
                    'Este orçamento possui lançamento financeiro com pagamentos registrados e não pode ser excluído. Cancele ou ajuste o lançamento no Financeiro primeiro.',
                    409,
                    'BUDGET_FINANCIAL_ORDER_IN_USE',
                );
            }
        }
        this.orders.delete(id);
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
