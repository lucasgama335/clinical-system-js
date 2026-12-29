import { AppError } from '@/common/exceptions/AppError';
import { DatabaseType, TransactionClient } from '@/database';
import { financialOrderItems, financialOrders, professionalPayouts, users } from '@/database/schema';
import type { ProfessionalPayoutItemSnapshotJson } from '@/database/schemas/financial.schema';
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, type SQL } from 'drizzle-orm';
import type { PayoutStatementFilters, ProfessionalPayoutDetailView, ProfessionalPayoutView, ProfessionalPayoutsListFilters } from '../types/professional-payouts.types';
import { buildProfessionalInDepartmentsSql } from './professional-department-filter';

export interface StatementJoinedRow {
    itemId: string;
    orderId: string;
    occurredAt: Date;
    patientName: string;
    billingType: typeof financialOrders.$inferSelect.billingType;
    orderStatus: typeof financialOrders.$inferSelect.status;
    serviceName: string;
    category: typeof financialOrderItems.$inferSelect.category;
    quantity: number;
    grossAmountCents: number;
    allocatedFeeCents: number;
    netAmountCents: number;
    materialCostCents: number;
    materialCostNotes: string | null;
    commissionBase: typeof financialOrderItems.$inferSelect.commissionBase;
    commissionBaseAmountCents: number;
    professionalPercentageBps: number;
    professionalAmountCents: number;
    clinicAmountCents: number;
    payoutId: string | null;
    professionalId: string;
    professionalFirstName: string;
    professionalLastName: string;
    professionalEmail: string;
    professionalCouncilType: string | null;
    professionalCouncilState: string | null;
    professionalCouncilNumber: string | null;
}

export interface IProfessionalPayoutsRepository {
    findStatementRows(filters: PayoutStatementFilters): Promise<StatementJoinedRow[]>;
    findMany(filters: ProfessionalPayoutsListFilters): Promise<{ payouts: ProfessionalPayoutView[]; total: number }>;
    findById(id: string): Promise<ProfessionalPayoutDetailView | null>;
    findProfessionalSummary(professionalId: string): Promise<{ id: string; name: string } | null>;
    closePayoutBatch(
        params: {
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
        },
        db: TransactionClient,
    ): Promise<ProfessionalPayoutDetailView>;
    reopenPayoutBatch(id: string, data: { actorId: string; reason: string }, db: TransactionClient): Promise<ProfessionalPayoutDetailView | null>;
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

const PAYOUT_VIEW_SELECT = {
    id: professionalPayouts.id,
    professionalId: professionalPayouts.professionalId,
    professionalName: professionalPayouts.professionalName,
    periodStart: professionalPayouts.periodStart,
    periodEnd: professionalPayouts.periodEnd,
    itemsCount: professionalPayouts.itemsCount,
    grossTotalCents: professionalPayouts.grossTotalCents,
    feeTotalCents: professionalPayouts.feeTotalCents,
    materialCostTotalCents: professionalPayouts.materialCostTotalCents,
    netTotalCents: professionalPayouts.netTotalCents,
    professionalTotalCents: professionalPayouts.professionalTotalCents,
    clinicTotalCents: professionalPayouts.clinicTotalCents,
    status: professionalPayouts.status,
    paidAt: professionalPayouts.paidAt,
    notes: professionalPayouts.notes,
    cancelledAt: professionalPayouts.cancelledAt,
    cancelledById: professionalPayouts.cancelledById,
    cancellationReason: professionalPayouts.cancellationReason,
    createdById: professionalPayouts.createdById,
    createdAt: professionalPayouts.createdAt,
};

const MAX_STATEMENT_ROWS = 5000;

export class DrizzleProfessionalPayoutsRepository implements IProfessionalPayoutsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findStatementRows(filters: PayoutStatementFilters): Promise<StatementJoinedRow[]> {
        const conditions: SQL[] = [ne(financialOrders.status, 'cancelled'), isNotNull(financialOrderItems.professionalId)];

        if (filters.professionalId) {
            conditions.push(eq(financialOrderItems.professionalId, filters.professionalId));
        }
        if (filters.departmentIds && filters.departmentIds.length > 0) {
            conditions.push(buildProfessionalInDepartmentsSql(financialOrderItems.professionalId, filters.departmentIds));
        }
        if (filters.startDate) {
            conditions.push(gte(financialOrders.occurredAt, filters.startDate));
        }
        if (filters.endDate) {
            conditions.push(lte(financialOrders.occurredAt, filters.endDate));
        }

        const rows = await this.db
            .select({
                itemId: financialOrderItems.id,
                orderId: financialOrders.id,
                occurredAt: financialOrders.occurredAt,
                patientName: financialOrders.patientName,
                billingType: financialOrders.billingType,
                orderStatus: financialOrders.status,
                serviceName: financialOrderItems.serviceName,
                category: financialOrderItems.category,
                quantity: financialOrderItems.quantity,
                grossAmountCents: financialOrderItems.grossAmountCents,
                allocatedFeeCents: financialOrderItems.allocatedFeeCents,
                netAmountCents: financialOrderItems.netAmountCents,
                materialCostCents: financialOrderItems.materialCostCents,
                materialCostNotes: financialOrderItems.materialCostNotes,
                commissionBase: financialOrderItems.commissionBase,
                commissionBaseAmountCents: financialOrderItems.commissionBaseAmountCents,
                professionalPercentageBps: financialOrderItems.professionalPercentageBps,
                professionalAmountCents: financialOrderItems.professionalAmountCents,
                clinicAmountCents: financialOrderItems.clinicAmountCents,
                payoutId: financialOrderItems.payoutId,
                professionalId: users.id,
                professionalFirstName: users.firstName,
                professionalLastName: users.lastName,
                professionalEmail: users.email,
                professionalCouncilType: users.professionalCouncilType,
                professionalCouncilState: users.professionalCouncilState,
                professionalCouncilNumber: users.professionalCouncilNumber,
            })
            .from(financialOrderItems)
            .innerJoin(financialOrders, eq(financialOrderItems.orderId, financialOrders.id))
            .innerJoin(users, eq(financialOrderItems.professionalId, users.id))
            .where(and(...conditions))
            .orderBy(desc(financialOrders.occurredAt), desc(financialOrderItems.id))
            .limit(MAX_STATEMENT_ROWS);

        return rows;
    }

    async findMany(filters: ProfessionalPayoutsListFilters): Promise<{ payouts: ProfessionalPayoutView[]; total: number }> {
        const conditions: SQL[] = [];
        if (filters.professionalId) {
            conditions.push(eq(professionalPayouts.professionalId, filters.professionalId));
        }
        if (filters.departmentIds && filters.departmentIds.length > 0) {
            conditions.push(buildProfessionalInDepartmentsSql(professionalPayouts.professionalId, filters.departmentIds));
        }
        if (filters.status) {
            conditions.push(eq(professionalPayouts.status, filters.status));
        }
        if (filters.startDate) {
            conditions.push(gte(professionalPayouts.createdAt, filters.startDate));
        }
        if (filters.endDate) {
            conditions.push(lte(professionalPayouts.createdAt, filters.endDate));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const offset = (filters.page - 1) * filters.limit;

        const [payouts, totalRows] = await Promise.all([
            this.db
                .select(PAYOUT_VIEW_SELECT)
                .from(professionalPayouts)
                .where(whereClause)
                .orderBy(desc(professionalPayouts.createdAt), desc(professionalPayouts.id))
                .limit(filters.limit)
                .offset(offset),
            this.db.select({ total: count() }).from(professionalPayouts).where(whereClause),
        ]);

        return {
            payouts,
            total: Number(totalRows[0]?.total ?? 0),
        };
    }

    async findById(id: string, db: DatabaseType | TransactionClient = this.db): Promise<ProfessionalPayoutDetailView | null> {
        const [row] = await db
            .select({
                ...PAYOUT_VIEW_SELECT,
                itemsSnapshot: professionalPayouts.itemsSnapshot,
                professionalCouncilType: users.professionalCouncilType,
                professionalCouncilState: users.professionalCouncilState,
                professionalCouncilNumber: users.professionalCouncilNumber,
            })
            .from(professionalPayouts)
            .leftJoin(users, eq(professionalPayouts.professionalId, users.id))
            .where(eq(professionalPayouts.id, id))
            .limit(1);

        return row ?? null;
    }

    async findProfessionalSummary(professionalId: string): Promise<{ id: string; name: string } | null> {
        const [row] = await this.db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, professionalId)).limit(1);

        if (!row) return null;
        return {
            id: row.id,
            name: `${row.firstName} ${row.lastName}`.trim(),
        };
    }

    async closePayoutBatch(
        params: {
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
        },
        db: TransactionClient,
    ): Promise<ProfessionalPayoutDetailView> {
        const uniqueRequestedIds = params.itemIds ? [...new Set(params.itemIds)] : undefined;
        const conditions: SQL[] = [
            eq(financialOrders.status, 'paid'),
            eq(financialOrderItems.professionalId, params.professionalId),
            isNull(financialOrderItems.payoutId),
            gte(financialOrders.occurredAt, params.startBoundary),
            lte(financialOrders.occurredAt, params.endBoundary),
        ];

        if (uniqueRequestedIds && uniqueRequestedIds.length > 0) {
            conditions.push(inArray(financialOrderItems.id, uniqueRequestedIds));
        }

        const eligibleRows = await db
            .select({
                itemId: financialOrderItems.id,
                orderId: financialOrderItems.orderId,
                occurredAt: financialOrders.occurredAt,
                patientName: financialOrders.patientName,
                serviceName: financialOrderItems.serviceName,
                category: financialOrderItems.category,
                quantity: financialOrderItems.quantity,
                grossAmountCents: financialOrderItems.grossAmountCents,
                allocatedFeeCents: financialOrderItems.allocatedFeeCents,
                netAmountCents: financialOrderItems.netAmountCents,
                materialCostCents: financialOrderItems.materialCostCents,
                materialCostNotes: financialOrderItems.materialCostNotes,
                commissionBase: financialOrderItems.commissionBase,
                commissionBaseAmountCents: financialOrderItems.commissionBaseAmountCents,
                professionalPercentageBps: financialOrderItems.professionalPercentageBps,
                professionalAmountCents: financialOrderItems.professionalAmountCents,
                clinicAmountCents: financialOrderItems.clinicAmountCents,
            })
            .from(financialOrderItems)
            .innerJoin(financialOrders, eq(financialOrderItems.orderId, financialOrders.id))
            .where(and(...conditions))
            .orderBy(asc(financialOrders.id), asc(financialOrderItems.id))
            .for('update', { of: financialOrders });

        eligibleRows.sort((a, b) => {
            const timeDiff = b.occurredAt.getTime() - a.occurredAt.getTime();
            if (timeDiff !== 0) return timeDiff;
            return b.itemId.localeCompare(a.itemId);
        });

        if (eligibleRows.length === 0 || (uniqueRequestedIds && eligibleRows.length !== uniqueRequestedIds.length)) {
            throw new AppError('Não há itens quitados pendentes de repasse para fechar neste período (ou parte dos itens já foi fechada em outro lote).', 409);
        }
        if (eligibleRows.length > 500) {
            throw new AppError(
                'O período selecionado possui mais de 500 itens elegíveis. Reduza o período ou selecione os itens manualmente.',
                400,
                'PAYOUT_BATCH_TOO_LARGE',
            );
        }

        const grossTotalCents = eligibleRows.reduce((acc, r) => acc + r.grossAmountCents, 0);
        const feeTotalCents = eligibleRows.reduce((acc, r) => acc + r.allocatedFeeCents, 0);
        const materialCostTotalCents = eligibleRows.reduce((acc, r) => acc + r.materialCostCents, 0);
        const netTotalCents = eligibleRows.reduce((acc, r) => acc + r.netAmountCents, 0);
        const professionalTotalCents = eligibleRows.reduce((acc, r) => acc + r.professionalAmountCents, 0);
        const clinicTotalCents = eligibleRows.reduce((acc, r) => acc + r.clinicAmountCents, 0);

        const itemsSnapshot: ProfessionalPayoutItemSnapshotJson[] = eligibleRows.map((row) => ({
            itemId: row.itemId,
            orderId: row.orderId,
            occurredAt: row.occurredAt.toISOString(),
            patientName: row.patientName,
            serviceName: row.serviceName,
            category: row.category,
            quantity: row.quantity,
            grossAmountCents: row.grossAmountCents,
            allocatedFeeCents: row.allocatedFeeCents,
            materialCostCents: row.materialCostCents,
            materialCostNotes: row.materialCostNotes,
            commissionBase: row.commissionBase,
            commissionBaseAmountCents: row.commissionBaseAmountCents,
            professionalPercentageBps: row.professionalPercentageBps,
            professionalAmountCents: row.professionalAmountCents,
            clinicAmountCents: row.clinicAmountCents,
        }));

        const [created] = await db
            .insert(professionalPayouts)
            .values({
                professionalId: params.professionalId,
                professionalName: params.professionalName,
                periodStart: params.periodStart,
                periodEnd: params.periodEnd,
                itemsCount: eligibleRows.length,
                grossTotalCents,
                feeTotalCents,
                materialCostTotalCents,
                netTotalCents,
                professionalTotalCents,
                clinicTotalCents,
                status: 'paid',
                paidAt: params.paidAt,
                notes: params.notes,
                itemsSnapshot,
                createdById: params.actorId,
            })
            .returning({ id: professionalPayouts.id });

        const targetIds = eligibleRows.map((r) => r.itemId);
        const updatedItems = await db
            .update(financialOrderItems)
            .set({ payoutId: created.id })
            .where(and(inArray(financialOrderItems.id, targetIds), isNull(financialOrderItems.payoutId)))
            .returning({ id: financialOrderItems.id });

        if (updatedItems.length !== targetIds.length) {
            throw new AppError('Conflito de concorrência ao vincular itens ao lote de repasse. Tente novamente.', 409);
        }

        const detail = await this.findById(created.id, db);
        if (!detail) {
            throw new Error('Falha ao carregar lote de repasse recém-fechado.');
        }
        return detail;
    }

    async reopenPayoutBatch(id: string, data: { actorId: string; reason: string }, db: TransactionClient): Promise<ProfessionalPayoutDetailView | null> {
        const [updated] = await db
            .update(professionalPayouts)
            .set({
                status: 'cancelled',
                cancelledAt: new Date(),
                cancelledById: data.actorId,
                cancellationReason: data.reason,
            })
            .where(and(eq(professionalPayouts.id, id), eq(professionalPayouts.status, 'paid')))
            .returning({ id: professionalPayouts.id });

        if (!updated) {
            return null;
        }

        await db.update(financialOrderItems).set({ payoutId: null }).where(eq(financialOrderItems.payoutId, id));

        return this.findById(id, db);
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
