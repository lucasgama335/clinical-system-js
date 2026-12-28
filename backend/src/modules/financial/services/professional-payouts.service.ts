import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { clinicDateBoundaryToDate } from '@/modules/appointments/schemas/appointments.schemas';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IMetricsVersionInvalidator, noopMetricsVersionInvalidator } from '@/modules/metrics/utils/metrics-cache';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IProfessionalPayoutsRepository, StatementJoinedRow } from '../repositories/professional-payouts.repository';
import type {
    CreateProfessionalPayoutInput,
    PayoutStatementFilters,
    PayoutStatementLineItem,
    PayoutStatementResult,
    ProfessionalPayoutDetailView,
    ProfessionalPayoutStatementEntry,
    ProfessionalPayoutsListFilters,
    ProfessionalPayoutsListResult,
    ReopenProfessionalPayoutInput,
} from '../types/professional-payouts.types';

const ALL_PAYOUTS_VIEW_PERMISSIONS: readonly string[] = [PERMISSIONS.ALL, PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE, PERMISSIONS.FINANCIAL_SHOW_ALL];

function toLineItem(row: StatementJoinedRow, hideClinicMargin: boolean): PayoutStatementLineItem {
    return {
        itemId: row.itemId,
        orderId: row.orderId,
        occurredAt: row.occurredAt,
        patientName: row.patientName,
        billingType: row.billingType,
        orderStatus: row.orderStatus,
        serviceName: row.serviceName,
        category: row.category,
        quantity: row.quantity,
        grossAmountCents: row.grossAmountCents,
        allocatedFeeCents: row.allocatedFeeCents,
        netAmountCents: row.netAmountCents,
        materialCostCents: row.materialCostCents,
        materialCostNotes: row.materialCostNotes,
        commissionBase: row.commissionBase,
        commissionBaseAmountCents: row.commissionBaseAmountCents,
        professionalPercentageBps: row.professionalPercentageBps,
        professionalAmountCents: row.professionalAmountCents,
        clinicAmountCents: hideClinicMargin ? 0 : row.clinicAmountCents,
        payoutId: row.payoutId,
    };
}

export class ProfessionalPayoutsService {
    constructor(
        private readonly professionalPayoutsRepository: IProfessionalPayoutsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly metricsVersionInvalidator: IMetricsVersionInvalidator = noopMetricsVersionInvalidator,
    ) {}

    private async resolveScope(actorId: string): Promise<'all' | 'own'> {
        assertActorId(actorId);
        const permissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canViewAll = ALL_PAYOUTS_VIEW_PERMISSIONS.some((perm) => permissions.includes(perm));
        return canViewAll ? 'all' : 'own';
    }

    async getStatement(filters: PayoutStatementFilters, actorId: string): Promise<PayoutStatementResult> {
        const scope = await this.resolveScope(actorId);
        const now = new Date();
        const defaultStart = !filters.startDate && !filters.endDate ? new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000) : filters.startDate;
        const defaultEnd = !filters.startDate && !filters.endDate ? now : filters.endDate;
        const effectiveFilters: PayoutStatementFilters = {
            ...filters,
            startDate: defaultStart,
            endDate: defaultEnd,
            ...(scope === 'all' ? {} : { professionalId: actorId }),
        };

        const rows = await this.professionalPayoutsRepository.findStatementRows(effectiveFilters);
        const hideClinicMargin = scope === 'own';

        const grouped = new Map<string, ProfessionalPayoutStatementEntry>();

        for (const row of rows) {
            let entry = grouped.get(row.professionalId);
            if (!entry) {
                entry = {
                    professional: {
                        id: row.professionalId,
                        name: `${row.professionalFirstName} ${row.professionalLastName}`.trim(),
                        email: row.professionalEmail,
                        professionalCouncilType: row.professionalCouncilType,
                        professionalCouncilState: row.professionalCouncilState,
                        professionalCouncilNumber: row.professionalCouncilNumber,
                    },
                    eligible: {
                        itemsCount: 0,
                        grossTotalCents: 0,
                        feeTotalCents: 0,
                        materialCostTotalCents: 0,
                        commissionBaseTotalCents: 0,
                        professionalTotalCents: 0,
                        clinicTotalCents: 0,
                        items: [],
                    },
                    awaitingSettlement: {
                        itemsCount: 0,
                        grossTotalCents: 0,
                        estimatedProfessionalTotalCents: 0,
                        items: [],
                    },
                    paidOut: {
                        itemsCount: 0,
                        professionalTotalCents: 0,
                        items: [],
                    },
                };
                grouped.set(row.professionalId, entry);
            }

            const lineItem = toLineItem(row, hideClinicMargin);

            if (row.payoutId !== null) {
                entry.paidOut.itemsCount += 1;
                entry.paidOut.professionalTotalCents += row.professionalAmountCents;
                entry.paidOut.items.push(lineItem);
            } else if (row.orderStatus === 'paid') {
                entry.eligible.itemsCount += 1;
                entry.eligible.grossTotalCents += row.grossAmountCents;
                entry.eligible.feeTotalCents += row.allocatedFeeCents;
                entry.eligible.materialCostTotalCents += row.materialCostCents;
                entry.eligible.commissionBaseTotalCents += row.commissionBaseAmountCents;
                entry.eligible.professionalTotalCents += row.professionalAmountCents;
                if (!hideClinicMargin) {
                    entry.eligible.clinicTotalCents += row.clinicAmountCents;
                }
                entry.eligible.items.push(lineItem);
            } else {
                entry.awaitingSettlement.itemsCount += 1;
                entry.awaitingSettlement.grossTotalCents += row.grossAmountCents;
                entry.awaitingSettlement.estimatedProfessionalTotalCents += row.professionalAmountCents;
                entry.awaitingSettlement.items.push(lineItem);
            }
        }

        const professionals = Array.from(grouped.values()).sort((a, b) => {
            if (b.eligible.professionalTotalCents !== a.eligible.professionalTotalCents) {
                return b.eligible.professionalTotalCents - a.eligible.professionalTotalCents;
            }
            return a.professional.name.localeCompare(b.professional.name);
        });

        const totals = professionals.reduce(
            (acc, entry) => ({
                eligibleProfessionalCents: acc.eligibleProfessionalCents + entry.eligible.professionalTotalCents,
                awaitingProfessionalCents: acc.awaitingProfessionalCents + entry.awaitingSettlement.estimatedProfessionalTotalCents,
                paidOutProfessionalCents: acc.paidOutProfessionalCents + entry.paidOut.professionalTotalCents,
                eligibleItemsCount: acc.eligibleItemsCount + entry.eligible.itemsCount,
            }),
            {
                eligibleProfessionalCents: 0,
                awaitingProfessionalCents: 0,
                paidOutProfessionalCents: 0,
                eligibleItemsCount: 0,
            },
        );

        return {
            scope,
            totals,
            professionals,
        };
    }

    async list(filters: ProfessionalPayoutsListFilters, actorId: string): Promise<ProfessionalPayoutsListResult> {
        const scope = await this.resolveScope(actorId);
        const effectiveFilters: ProfessionalPayoutsListFilters = scope === 'all' ? filters : { ...filters, professionalId: actorId };

        const { payouts, total } = await this.professionalPayoutsRepository.findMany(effectiveFilters);
        const sanitizedPayouts = scope === 'own' ? payouts.map((p) => ({ ...p, clinicTotalCents: 0 })) : payouts;
        const totalPages = Math.ceil(total / effectiveFilters.limit) || 1;

        return {
            payouts: sanitizedPayouts,
            meta: {
                page: effectiveFilters.page,
                limit: effectiveFilters.limit,
                total,
                totalPages,
            },
        };
    }

    async show(id: string, actorId: string): Promise<ProfessionalPayoutDetailView> {
        const scope = await this.resolveScope(actorId);
        const payout = await this.professionalPayoutsRepository.findById(id);
        if (!payout) {
            throw new AppError('Lote de repasse não encontrado.', 404);
        }

        if (scope === 'own' && payout.professionalId !== actorId) {
            throw new AppError('Você só pode visualizar seus próprios lotes de repasse.', 403);
        }

        if (scope === 'own') {
            return {
                ...payout,
                clinicTotalCents: 0,
                itemsSnapshot: payout.itemsSnapshot.map((item) => ({ ...item, clinicAmountCents: 0 })),
            };
        }

        return payout;
    }

    async create(input: CreateProfessionalPayoutInput, actorId: string): Promise<ProfessionalPayoutDetailView> {
        assertActorId(actorId);

        const professional = await this.professionalPayoutsRepository.findProfessionalSummary(input.professionalId);
        if (!professional) {
            throw new AppError('Profissional não encontrado.', 404);
        }

        const startBoundary = clinicDateBoundaryToDate(input.periodStart, 'start');
        const endBoundary = clinicDateBoundaryToDate(input.periodEnd, 'end');
        const paidAt = input.paidAt ?? new Date();

        const created = await this.professionalPayoutsRepository.transaction(async (tx) => {
            const payout = await this.professionalPayoutsRepository.closePayoutBatch(
                {
                    professionalId: professional.id,
                    professionalName: professional.name,
                    periodStart: input.periodStart,
                    periodEnd: input.periodEnd,
                    startBoundary,
                    endBoundary,
                    itemIds: input.itemIds,
                    paidAt,
                    notes: input.notes ?? null,
                    actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PROFESSIONAL_PAYOUT_CREATED,
                    entityType: 'professional_payout',
                    entityId: payout.id,
                    subjectId: payout.professionalId,
                    metadata: {
                        periodStart: payout.periodStart,
                        periodEnd: payout.periodEnd,
                        itemsCount: payout.itemsCount,
                        grossTotalCents: payout.grossTotalCents,
                        feeTotalCents: payout.feeTotalCents,
                        materialCostTotalCents: payout.materialCostTotalCents,
                        professionalTotalCents: payout.professionalTotalCents,
                    },
                },
                tx,
            );

            return payout;
        });
        this.metricsVersionInvalidator.invalidateFinancial();
        return created;
    }

    async reopen(id: string, input: ReopenProfessionalPayoutInput, actorId: string): Promise<ProfessionalPayoutDetailView> {
        assertActorId(actorId);

        const existing = await this.professionalPayoutsRepository.findById(id);
        if (!existing) {
            throw new AppError('Lote de repasse não encontrado.', 404);
        }

        if (existing.status === 'cancelled') {
            throw new AppError('Este lote de repasse já foi estornado.', 409);
        }

        const reopened = await this.professionalPayoutsRepository.transaction(async (tx) => {
            const payout = await this.professionalPayoutsRepository.reopenPayoutBatch(id, { actorId, reason: input.reason }, tx);
            if (!payout) {
                throw new AppError('Este lote de repasse já foi estornado ou não existe.', 409);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PROFESSIONAL_PAYOUT_REOPENED,
                    entityType: 'professional_payout',
                    entityId: payout.id,
                    subjectId: payout.professionalId,
                    metadata: {
                        reason: input.reason,
                        itemsUnlockedCount: payout.itemsCount,
                        professionalTotalCents: payout.professionalTotalCents,
                    },
                },
                tx,
            );

            return payout;
        });
        this.metricsVersionInvalidator.invalidateFinancial();
        return reopened;
    }
}
