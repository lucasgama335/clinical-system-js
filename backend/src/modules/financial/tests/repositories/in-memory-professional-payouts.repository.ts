import { AppError } from '@/common/exceptions/AppError';
import { TransactionClient } from '@/database';
import type { ProfessionalPayoutItemSnapshotJson } from '@/database/schemas/financial.schema';
import crypto from 'node:crypto';
import type { IProfessionalPayoutsRepository, StatementJoinedRow } from '../../repositories/professional-payouts.repository';
import type { FinancialOrderItemView } from '../../types/financial-orders.types';
import type { PayoutStatementFilters, ProfessionalPayoutDetailView, ProfessionalPayoutView, ProfessionalPayoutsListFilters } from '../../types/professional-payouts.types';
import type { InMemoryFinancialOrdersRepository } from './in-memory-financial-orders.repository';

export class InMemoryProfessionalPayoutsRepository implements IProfessionalPayoutsRepository {
    public payouts = new Map<string, ProfessionalPayoutDetailView>();
    public userDepartments = new Map<string, string[]>();
    public professionals = new Map<
        string,
        {
            id: string;
            name: string;
            email: string;
            professionalCouncilType: string | null;
            professionalCouncilState: string | null;
            professionalCouncilNumber: string | null;
        }
    >();

    constructor(private readonly ordersRepo: InMemoryFinancialOrdersRepository) {}

    async findStatementRows(filters: PayoutStatementFilters): Promise<StatementJoinedRow[]> {
        const rows: StatementJoinedRow[] = [];

        const selectedDepartmentIds = filters.departmentIds ?? [];
        for (const order of this.ordersRepo.orders.values()) {
            if (order.status === 'cancelled') continue;
            if (filters.startDate && order.occurredAt.getTime() < filters.startDate.getTime()) continue;
            if (filters.endDate && order.occurredAt.getTime() > filters.endDate.getTime()) continue;

            for (const item of order.items) {
                if (!item.professionalId) continue;
                if (filters.professionalId && item.professionalId !== filters.professionalId) continue;
                if (selectedDepartmentIds.length > 0) {
                    const departments = this.userDepartments.get(item.professionalId) ?? [];
                    if (!departments.some((departmentId) => selectedDepartmentIds.includes(departmentId))) continue;
                }

                const prof = this.professionals.get(item.professionalId);
                const [firstName = item.professionalName, ...rest] = (prof?.name ?? item.professionalName).split(' ');

                rows.push({
                    itemId: item.id,
                    orderId: order.id,
                    occurredAt: order.occurredAt,
                    patientName: order.patientName,
                    billingType: order.billingType,
                    orderStatus: order.status,
                    serviceName: item.serviceName,
                    category: item.category,
                    quantity: item.quantity,
                    grossAmountCents: item.grossAmountCents,
                    allocatedFeeCents: item.allocatedFeeCents,
                    netAmountCents: item.netAmountCents,
                    materialCostCents: item.materialCostCents,
                    materialCostNotes: item.materialCostNotes,
                    commissionBase: item.commissionBase,
                    commissionBaseAmountCents: item.commissionBaseAmountCents,
                    professionalPercentageBps: item.professionalPercentageBps,
                    professionalAmountCents: item.professionalAmountCents,
                    clinicAmountCents: item.clinicAmountCents,
                    payoutId: item.payoutId,
                    professionalId: item.professionalId,
                    professionalFirstName: firstName,
                    professionalLastName: rest.join(' '),
                    professionalEmail: prof?.email ?? 'prof@clinica.com',
                    professionalCouncilType: prof?.professionalCouncilType ?? null,
                    professionalCouncilState: prof?.professionalCouncilState ?? null,
                    professionalCouncilNumber: prof?.professionalCouncilNumber ?? null,
                });
            }
        }

        return rows.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
    }

    async findMany(filters: ProfessionalPayoutsListFilters): Promise<{ payouts: ProfessionalPayoutView[]; total: number }> {
        let rows = Array.from(this.payouts.values());
        if (filters.professionalId) {
            rows = rows.filter((p) => p.professionalId === filters.professionalId);
        }
        if (filters.departmentIds && filters.departmentIds.length > 0) {
            rows = rows.filter((p) => {
                const departments = this.userDepartments.get(p.professionalId) ?? [];
                return departments.some((departmentId) => filters.departmentIds!.includes(departmentId));
            });
        }
        if (filters.status) {
            rows = rows.filter((p) => p.status === filters.status);
        }
        if (filters.startDate) {
            const startMs = filters.startDate.getTime();
            rows = rows.filter((p) => p.createdAt.getTime() >= startMs);
        }
        if (filters.endDate) {
            const endMs = filters.endDate.getTime();
            rows = rows.filter((p) => p.createdAt.getTime() <= endMs);
        }
        rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const offset = (filters.page - 1) * filters.limit;
        return {
            payouts: rows.slice(offset, offset + filters.limit),
            total: rows.length,
        };
    }

    async findById(id: string): Promise<ProfessionalPayoutDetailView | null> {
        return this.payouts.get(id) ?? null;
    }

    async findProfessionalSummary(professionalId: string): Promise<{ id: string; name: string } | null> {
        const prof = this.professionals.get(professionalId);
        return prof ? { id: prof.id, name: prof.name } : null;
    }

    async closePayoutBatch(params: {
        professionalId: string;
        professionalName: string;
        periodStart: string;
        periodEnd: string;
        startBoundary: Date;
        endBoundary: Date;
        itemIds?: string[];
        paidAt: Date;
        notes: string | null;
        actorId: string;
    }): Promise<ProfessionalPayoutDetailView> {
        const requested = params.itemIds ? new Set(params.itemIds) : null;
        const matched: {
            itemId: string;
            orderOccurredAt: Date;
            patientName: string;
            item: FinancialOrderItemView;
        }[] = [];

        for (const order of this.ordersRepo.orders.values()) {
            if (order.status !== 'paid') continue;
            if (order.occurredAt.getTime() < params.startBoundary.getTime() || order.occurredAt.getTime() > params.endBoundary.getTime()) {
                continue;
            }
            for (const item of order.items) {
                if (item.professionalId !== params.professionalId) continue;
                if (item.payoutId !== null) continue;
                if (requested && !requested.has(item.id)) continue;
                matched.push({ itemId: item.id, orderOccurredAt: order.occurredAt, patientName: order.patientName, item });
            }
        }

        if (matched.length === 0 || (requested && matched.length !== requested.size)) {
            throw new AppError('Não há itens quitados pendentes de repasse para fechar neste período (ou parte dos itens já foi fechada em outro lote).', 409);
        }

        const payoutId = crypto.randomUUID();
        const prof = this.professionals.get(params.professionalId);
        const itemsSnapshot: ProfessionalPayoutItemSnapshotJson[] = matched.map((m) => ({
            itemId: m.itemId,
            orderId: m.item.orderId,
            occurredAt: m.orderOccurredAt.toISOString(),
            patientName: m.patientName,
            serviceName: m.item.serviceName,
            category: m.item.category,
            quantity: m.item.quantity,
            grossAmountCents: m.item.grossAmountCents,
            allocatedFeeCents: m.item.allocatedFeeCents,
            materialCostCents: m.item.materialCostCents,
            materialCostNotes: m.item.materialCostNotes,
            commissionBase: m.item.commissionBase,
            commissionBaseAmountCents: m.item.commissionBaseAmountCents,
            professionalPercentageBps: m.item.professionalPercentageBps,
            professionalAmountCents: m.item.professionalAmountCents,
            clinicAmountCents: m.item.clinicAmountCents,
        }));

        const detail: ProfessionalPayoutDetailView = {
            id: payoutId,
            professionalId: params.professionalId,
            professionalName: params.professionalName,
            periodStart: params.periodStart,
            periodEnd: params.periodEnd,
            itemsCount: matched.length,
            grossTotalCents: matched.reduce((a, m) => a + m.item.grossAmountCents, 0),
            feeTotalCents: matched.reduce((a, m) => a + m.item.allocatedFeeCents, 0),
            materialCostTotalCents: matched.reduce((a, m) => a + m.item.materialCostCents, 0),
            netTotalCents: matched.reduce((a, m) => a + m.item.netAmountCents, 0),
            professionalTotalCents: matched.reduce((a, m) => a + m.item.professionalAmountCents, 0),
            clinicTotalCents: matched.reduce((a, m) => a + m.item.clinicAmountCents, 0),
            status: 'paid',
            paidAt: params.paidAt,
            notes: params.notes,
            cancelledAt: null,
            cancelledById: null,
            cancellationReason: null,
            createdById: params.actorId,
            createdAt: new Date(),
            professionalCouncilType: prof?.professionalCouncilType ?? null,
            professionalCouncilState: prof?.professionalCouncilState ?? null,
            professionalCouncilNumber: prof?.professionalCouncilNumber ?? null,
            itemsSnapshot,
        };

        this.payouts.set(payoutId, detail);

        for (const m of matched) {
            m.item.payoutId = payoutId;
        }

        return detail;
    }

    async reopenPayoutBatch(id: string, data: { actorId: string; reason: string }): Promise<ProfessionalPayoutDetailView | null> {
        const existing = this.payouts.get(id);
        if (!existing || existing.status !== 'paid') return null;

        const updated: ProfessionalPayoutDetailView = {
            ...existing,
            status: 'cancelled',
            cancelledAt: new Date(),
            cancelledById: data.actorId,
            cancellationReason: data.reason,
        };
        this.payouts.set(id, updated);

        for (const order of this.ordersRepo.orders.values()) {
            for (const item of order.items) {
                if (item.payoutId === id) {
                    item.payoutId = null;
                }
            }
        }

        return updated;
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
