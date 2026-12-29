import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import {
    dentalFollowups,
    financialOrders,
    patientBudgetContracts,
    patientBudgetItems,
    patientBudgets,
    patients,
} from '@/database/schema';
import { buildScopedPatientAccessCondition } from '@/modules/patients/registration/patients.repository';
import type { PatientListAccessScope } from '@/modules/patients/registration/patients.types';
import type {
    BudgetAccessSubject,
    BudgetContractUpsertPersistenceInput,
    BudgetFinancialOrderSummary,
    BudgetSignatureAccessContext,
    PatientBudgetContractRow,
    PatientBudgetItemRow,
    PatientBudgetListRecord,
    PatientBudgetRow,
    PatientBudgetStatus,
} from './patient-budgets.types';
import { and, asc, count, desc, eq, exists, ilike, inArray, isNull, max, or, sql, type SQL } from 'drizzle-orm';

export interface BudgetItemPersistenceInput {
    sortOrder: number;
    serviceId: string | null;
    serviceName: string;
    category: PatientBudgetItemRow['category'];
    serviceType: PatientBudgetItemRow['serviceType'];
    professionalId: string | null;
    professionalName: string;
    singleValueForRegions: boolean;
    totalPriceCents: number;
    regions: PatientBudgetItemRow['regions'];
}

export interface CreatePatientBudgetPersistenceInput {
    patientId: string;
    number: number;
    description: string;
    issueDate: string;
    dueDate: string | null;
    notes: string | null;
    responsibleProfessionalId: string | null;
    responsibleProfessionalName: string;
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
    sourceBudgetId: string | null;
    createdById: string;
}

export interface UpdatePatientBudgetPersistenceInput {
    description: string;
    issueDate: string;
    dueDate: string | null;
    notes: string | null;
    responsibleProfessionalId: string | null;
    responsibleProfessionalName: string;
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
    updatedById: string;
}

export interface PatientBudgetStatusPatch {
    status: PatientBudgetStatus;
    rejectionReason?: string | null;
    rejectedAt?: Date | null;
    rejectedById?: string | null;
    approvedAt?: Date | null;
    approvedById?: string | null;
    updatedById?: string | null;
}

export type PatientBudgetsScope = { scope: 'all' } | { scope: 'scoped'; actorId: string };

export interface UnapprovedDentalBudgetsQuery {
    patient?: string;
    treatment?: string;
    page: number;
    limit: number;
    scope: PatientBudgetsScope;
    patientAccessScope?: PatientListAccessScope;
}

export interface UnapprovedDentalBudgetResult {
    record: PatientBudgetListRecord;
    patientName: string;
}

export interface IPatientBudgetsRepository {
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
    lockPatientForNumbering(patientId: string, tx: TransactionClient): Promise<boolean>;
    nextNumber(patientId: string, tx: TransactionClient): Promise<number>;
    findManyByPatient(patientId: string, scope: PatientBudgetsScope): Promise<PatientBudgetListRecord[]>;
    findPendingDentalBudgets(filters: UnapprovedDentalBudgetsQuery): Promise<{ rows: UnapprovedDentalBudgetResult[]; total: number }>;
    findById(patientId: string, budgetId: string, db?: DatabaseType | TransactionClient): Promise<PatientBudgetListRecord | null>;
    findRowByIdForUpdate(budgetId: string, tx: TransactionClient): Promise<PatientBudgetRow | null>;
    create(data: CreatePatientBudgetPersistenceInput, items: readonly BudgetItemPersistenceInput[], tx: TransactionClient): Promise<PatientBudgetListRecord>;
    replace(budgetId: string, data: UpdatePatientBudgetPersistenceInput, items: readonly BudgetItemPersistenceInput[], tx: TransactionClient): Promise<PatientBudgetListRecord>;
    updateStatus(budgetId: string, patch: PatientBudgetStatusPatch, tx?: TransactionClient): Promise<PatientBudgetRow | null>;
    linkOdontogram(patientId: string, budgetId: string, odontogramId: string, tx: TransactionClient): Promise<boolean>;
    delete(budgetId: string, tx?: TransactionClient): Promise<void>;
}

export interface IPatientBudgetContractsRepository {
    findByBudgetId(patientId: string, budgetId: string, db?: DatabaseType | TransactionClient): Promise<PatientBudgetContractRow | null>;
    findById(contractId: string): Promise<PatientBudgetContractRow | null>;
    findAccessContextById(contractId: string): Promise<BudgetSignatureAccessContext | null>;
    findAccessContextByBudgetId(patientId: string, budgetId: string): Promise<BudgetSignatureAccessContext | null>;
    findAccessContextByPdfUploadId(uploadId: string): Promise<BudgetSignatureAccessContext | null>;
    upsert(data: BudgetContractUpsertPersistenceInput, tx?: TransactionClient): Promise<PatientBudgetContractRow>;
    delete(contractId: string, tx?: TransactionClient): Promise<void>;
}

type Executor = DatabaseType | TransactionClient;

export class DrizzlePatientBudgetsRepository implements IPatientBudgetsRepository {
    constructor(private readonly db: DatabaseType) {}

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }

    async lockPatientForNumbering(patientId: string, tx: TransactionClient): Promise<boolean> {
        const rows = await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, patientId)).for('update').limit(1);
        return rows.length > 0;
    }

    async nextNumber(patientId: string, tx: TransactionClient): Promise<number> {
        const [row] = await tx.select({ value: max(patientBudgets.number) }).from(patientBudgets).where(eq(patientBudgets.patientId, patientId));
        return Number(row?.value ?? 0) + 1;
    }

    private async hydrate(rows: PatientBudgetRow[], db: Executor): Promise<PatientBudgetListRecord[]> {
        if (rows.length === 0) return [];
        const budgetIds = rows.map((row) => row.id);
        const [itemRows, orderRows, contractRows, followupCountRows] = await Promise.all([
            db
                .select()
                .from(patientBudgetItems)
                .where(inArray(patientBudgetItems.budgetId, budgetIds))
                .orderBy(asc(patientBudgetItems.sortOrder), asc(patientBudgetItems.createdAt)),
            db
                .select({
                    id: financialOrders.id,
                    budgetId: financialOrders.budgetId,
                    status: financialOrders.status,
                    grossTotalCents: financialOrders.grossTotalCents,
                    totalPaidCents: financialOrders.totalPaidCents,
                })
                .from(financialOrders)
                .where(inArray(financialOrders.budgetId, budgetIds)),
            db
                .select({
                    id: patientBudgetContracts.id,
                    budgetId: patientBudgetContracts.budgetId,
                    generatedAt: patientBudgetContracts.generatedAt,
                })
                .from(patientBudgetContracts)
                .where(inArray(patientBudgetContracts.budgetId, budgetIds)),
            db
                .select({
                    budgetId: dentalFollowups.budgetId,
                    total: sql<number>`count(*)::int`,
                })
                .from(dentalFollowups)
                .where(inArray(dentalFollowups.budgetId, budgetIds))
                .groupBy(dentalFollowups.budgetId),
        ]);

        const itemsByBudget = new Map<string, PatientBudgetItemRow[]>();
        for (const item of itemRows) {
            const list = itemsByBudget.get(item.budgetId) ?? [];
            list.push(item);
            itemsByBudget.set(item.budgetId, list);
        }
        const orderByBudget = new Map<string, BudgetFinancialOrderSummary>();
        for (const order of orderRows) {
            if (!order.budgetId) continue;
            orderByBudget.set(order.budgetId, {
                id: order.id,
                status: order.status,
                grossTotalCents: order.grossTotalCents,
                totalPaidCents: order.totalPaidCents,
            });
        }
        const contractByBudget = new Map<string, { id: string; generatedAt: Date }>();
        for (const contract of contractRows) {
            contractByBudget.set(contract.budgetId, { id: contract.id, generatedAt: contract.generatedAt });
        }
        const followupCountByBudget = new Map<string, number>();
        for (const row of followupCountRows) {
            if (row.budgetId) {
                followupCountByBudget.set(row.budgetId, Number(row.total ?? 0));
            }
        }

        return rows.map((budget) => ({
            budget,
            items: itemsByBudget.get(budget.id) ?? [],
            financialOrder: orderByBudget.get(budget.id) ?? null,
            contract: contractByBudget.get(budget.id) ?? null,
            dentalFollowupCount: followupCountByBudget.get(budget.id) ?? 0,
        }));
    }

    async findManyByPatient(patientId: string, scope: PatientBudgetsScope): Promise<PatientBudgetListRecord[]> {
        const conditions: SQL[] = [eq(patientBudgets.patientId, patientId)];
        if (scope.scope === 'scoped') {
            const actorId = scope.actorId;
            const realizanteCondition = exists(
                this.db
                    .select({ id: patientBudgetItems.id })
                    .from(patientBudgetItems)
                    .where(and(eq(patientBudgetItems.budgetId, patientBudgets.id), eq(patientBudgetItems.professionalId, actorId))),
            );
            conditions.push(
                or(
                    eq(patientBudgets.createdById, actorId),
                    eq(patientBudgets.responsibleProfessionalId, actorId),
                    realizanteCondition,
                )!,
            );
        }
        const rows = await this.db
            .select()
            .from(patientBudgets)
            .where(and(...conditions))
            .orderBy(desc(patientBudgets.issueDate), desc(patientBudgets.number))
            .limit(200);
        return this.hydrate(rows, this.db);
    }

    async findPendingDentalBudgets(filters: UnapprovedDentalBudgetsQuery): Promise<{ rows: UnapprovedDentalBudgetResult[]; total: number }> {
        const conditions: SQL[] = [eq(patientBudgets.status, 'pending')];
        conditions.push(
            exists(
                this.db
                    .select({ id: patientBudgetItems.id })
                    .from(patientBudgetItems)
                    .where(and(eq(patientBudgetItems.budgetId, patientBudgets.id), eq(patientBudgetItems.serviceType, 'odontologia'))),
            ),
        );
        if (filters.scope.scope === 'scoped') {
            const actorId = filters.scope.actorId;
            const realizanteCondition = exists(
                this.db
                    .select({ id: patientBudgetItems.id })
                    .from(patientBudgetItems)
                    .where(and(eq(patientBudgetItems.budgetId, patientBudgets.id), eq(patientBudgetItems.professionalId, actorId))),
            );
            conditions.push(
                or(
                    eq(patientBudgets.createdById, actorId),
                    eq(patientBudgets.responsibleProfessionalId, actorId),
                    realizanteCondition,
                )!,
            );
        }
        if (filters.patientAccessScope?.scope === 'scoped') {
            conditions.push(buildScopedPatientAccessCondition(this.db, filters.patientAccessScope.actorId));
        }
        if (filters.patient) {
            const pattern = `%${escapeLikePattern(filters.patient)}%`;
            conditions.push(or(ilike(patients.fullName, pattern), ilike(patients.socialName, pattern))!);
        }
        if (filters.treatment) {
            const pattern = `%${escapeLikePattern(filters.treatment)}%`;
            conditions.push(
                or(
                    ilike(patientBudgets.description, pattern),
                    exists(
                        this.db
                            .select({ id: patientBudgetItems.id })
                            .from(patientBudgetItems)
                            .where(
                                and(
                                    eq(patientBudgetItems.budgetId, patientBudgets.id),
                                    eq(patientBudgetItems.serviceType, 'odontologia'),
                                    ilike(patientBudgetItems.serviceName, pattern),
                                ),
                            ),
                    ),
                )!,
            );
        }
        const where = and(...conditions);
        const offset = (filters.page - 1) * filters.limit;
        const patientNameSql = sql<string>`COALESCE(NULLIF(TRIM(${patients.socialName}), ''), ${patients.fullName}, '')`;
        const [rows, totalRows] = await Promise.all([
            this.db
                .select({ budget: patientBudgets, patientName: patientNameSql })
                .from(patientBudgets)
                .leftJoin(patients, eq(patientBudgets.patientId, patients.id))
                .where(where)
                .orderBy(desc(patientBudgets.issueDate), desc(patientBudgets.number), desc(patientBudgets.id))
                .limit(filters.limit)
                .offset(offset),
            this.db
                .select({ total: count() })
                .from(patientBudgets)
                .leftJoin(patients, eq(patientBudgets.patientId, patients.id))
                .where(where),
        ]);
        const hydrated = await this.hydrate(
            rows.map((row) => row.budget),
            this.db,
        );
        const patientNameByBudgetId = new Map(rows.map((row) => [row.budget.id, row.patientName]));
        return {
            rows: hydrated.map((record) => ({
                record,
                patientName: patientNameByBudgetId.get(record.budget.id) ?? '',
            })),
            total: Number(totalRows[0]?.total ?? 0),
        };
    }

    async findById(patientId: string, budgetId: string, db: Executor = this.db): Promise<PatientBudgetListRecord | null> {
        const [row] = await db
            .select()
            .from(patientBudgets)
            .where(and(eq(patientBudgets.patientId, patientId), eq(patientBudgets.id, budgetId)))
            .limit(1);
        if (!row) return null;
        const [hydrated] = await this.hydrate([row], db);
        return hydrated ?? null;
    }

    async findRowByIdForUpdate(budgetId: string, tx: TransactionClient): Promise<PatientBudgetRow | null> {
        const [row] = await tx.select().from(patientBudgets).where(eq(patientBudgets.id, budgetId)).for('update').limit(1);
        return row ?? null;
    }

    async create(
        data: CreatePatientBudgetPersistenceInput,
        items: readonly BudgetItemPersistenceInput[],
        tx: TransactionClient,
    ): Promise<PatientBudgetListRecord> {
        const [created] = await tx
            .insert(patientBudgets)
            .values({
                patientId: data.patientId,
                number: data.number,
                description: data.description,
                issueDate: data.issueDate,
                dueDate: data.dueDate,
                notes: data.notes,
                responsibleProfessionalId: data.responsibleProfessionalId,
                responsibleProfessionalName: data.responsibleProfessionalName,
                subtotalCents: data.subtotalCents,
                discountCents: data.discountCents,
                totalCents: data.totalCents,
                sourceBudgetId: data.sourceBudgetId,
                createdById: data.createdById,
                updatedById: data.createdById,
            })
            .returning();
        if (!created) {
            throw new Error('Falha ao criar orçamento.');
        }
        if (items.length > 0) {
            await tx.insert(patientBudgetItems).values(
                items.map((item) => ({
                    budgetId: created.id,
                    ...item,
                })),
            );
        }
        const hydrated = await this.findById(data.patientId, created.id, tx);
        if (!hydrated) throw new Error('Falha ao carregar orçamento recém-criado.');
        return hydrated;
    }

    async replace(
        budgetId: string,
        data: UpdatePatientBudgetPersistenceInput,
        items: readonly BudgetItemPersistenceInput[],
        tx: TransactionClient,
    ): Promise<PatientBudgetListRecord> {
        const [updated] = await tx
            .update(patientBudgets)
            .set({
                description: data.description,
                issueDate: data.issueDate,
                dueDate: data.dueDate,
                notes: data.notes,
                responsibleProfessionalId: data.responsibleProfessionalId,
                responsibleProfessionalName: data.responsibleProfessionalName,
                subtotalCents: data.subtotalCents,
                discountCents: data.discountCents,
                totalCents: data.totalCents,
                updatedById: data.updatedById,
                updatedAt: new Date(),
            })
            .where(eq(patientBudgets.id, budgetId))
            .returning();
        if (!updated) {
            throw new Error('Orçamento não encontrado para atualização.');
        }
        await tx.delete(patientBudgetItems).where(eq(patientBudgetItems.budgetId, budgetId));
        if (items.length > 0) {
            await tx.insert(patientBudgetItems).values(
                items.map((item) => ({
                    budgetId,
                    ...item,
                })),
            );
        }
        const hydrated = await this.findById(updated.patientId, budgetId, tx);
        if (!hydrated) throw new Error('Falha ao recarregar orçamento atualizado.');
        return hydrated;
    }

    async updateStatus(budgetId: string, patch: PatientBudgetStatusPatch, tx?: TransactionClient): Promise<PatientBudgetRow | null> {
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(patientBudgets)
            .set({
                status: patch.status,
                ...(patch.rejectionReason !== undefined ? { rejectionReason: patch.rejectionReason } : {}),
                ...(patch.rejectedAt !== undefined ? { rejectedAt: patch.rejectedAt } : {}),
                ...(patch.rejectedById !== undefined ? { rejectedById: patch.rejectedById } : {}),
                ...(patch.approvedAt !== undefined ? { approvedAt: patch.approvedAt } : {}),
                ...(patch.approvedById !== undefined ? { approvedById: patch.approvedById } : {}),
                ...(patch.updatedById !== undefined ? { updatedById: patch.updatedById } : {}),
                updatedAt: new Date(),
            })
            .where(eq(patientBudgets.id, budgetId))
            .returning();
        return updated ?? null;
    }

    async linkOdontogram(
        patientId: string,
        budgetId: string,
        odontogramId: string,
        tx: TransactionClient,
    ): Promise<boolean> {
        const [updated] = await tx
            .update(patientBudgets)
            .set({ odontogramId, updatedAt: new Date() })
            .where(
                and(
                    eq(patientBudgets.id, budgetId),
                    eq(patientBudgets.patientId, patientId),
                    isNull(patientBudgets.odontogramId),
                ),
            )
            .returning({ id: patientBudgets.id });
        return Boolean(updated);
    }

    async delete(budgetId: string, tx?: TransactionClient): Promise<void> {
        const executor = tx ?? this.db;
        await executor.delete(patientBudgets).where(eq(patientBudgets.id, budgetId));
    }
}

export class DrizzlePatientBudgetContractsRepository implements IPatientBudgetContractsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findByBudgetId(patientId: string, budgetId: string, db: Executor = this.db): Promise<PatientBudgetContractRow | null> {
        const [row] = await db
            .select()
            .from(patientBudgetContracts)
            .where(and(eq(patientBudgetContracts.patientId, patientId), eq(patientBudgetContracts.budgetId, budgetId)))
            .limit(1);
        return row ?? null;
    }

    async findById(contractId: string): Promise<PatientBudgetContractRow | null> {
        const [row] = await this.db.select().from(patientBudgetContracts).where(eq(patientBudgetContracts.id, contractId)).limit(1);
        return row ?? null;
    }

    private async buildAccessContext(contract: PatientBudgetContractRow): Promise<BudgetSignatureAccessContext | null> {
        const [budget] = await this.db.select().from(patientBudgets).where(eq(patientBudgets.id, contract.budgetId)).limit(1);
        if (!budget) return null;
        const items = await this.db
            .select({ professionalId: patientBudgetItems.professionalId })
            .from(patientBudgetItems)
            .where(eq(patientBudgetItems.budgetId, budget.id));
        const realizanteProfessionalIds = [...new Set(items.map((item) => item.professionalId).filter((id): id is string => Boolean(id)))];
        const subject: BudgetAccessSubject = {
            createdById: budget.createdById,
            responsibleProfessionalId: budget.responsibleProfessionalId,
            realizanteProfessionalIds,
        };
        return {
            contractId: contract.id,
            budgetId: budget.id,
            patientId: contract.patientId,
            budget: subject,
            contract,
        };
    }

    async findAccessContextById(contractId: string): Promise<BudgetSignatureAccessContext | null> {
        const contract = await this.findById(contractId);
        if (!contract) return null;
        return this.buildAccessContext(contract);
    }

    async findAccessContextByBudgetId(patientId: string, budgetId: string): Promise<BudgetSignatureAccessContext | null> {
        const contract = await this.findByBudgetId(patientId, budgetId);
        if (!contract) return null;
        return this.buildAccessContext(contract);
    }

    async findAccessContextByPdfUploadId(uploadId: string): Promise<BudgetSignatureAccessContext | null> {
        const [contract] = await this.db.select().from(patientBudgetContracts).where(eq(patientBudgetContracts.pdfUploadId, uploadId)).limit(1);
        if (!contract) return null;
        return this.buildAccessContext(contract);
    }

    async upsert(data: BudgetContractUpsertPersistenceInput, tx?: TransactionClient): Promise<PatientBudgetContractRow> {
        const executor = tx ?? this.db;
        const now = new Date();
        const [saved] = await executor
            .insert(patientBudgetContracts)
            .values({
                budgetId: data.budgetId,
                patientId: data.patientId,
                title: data.title,
                content: data.content,
                snapshot: data.snapshot,
                allowPatientSignature: data.allowPatientSignature,
                allowProfessionalSignature: data.allowProfessionalSignature,
                pdfUploadId: data.pdfUploadId,
                generatedById: data.generatedById,
                generatedAt: now,
                createdById: data.generatedById,
                updatedById: data.generatedById,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: patientBudgetContracts.budgetId,
                set: {
                    title: data.title,
                    content: data.content,
                    snapshot: data.snapshot,
                    allowPatientSignature: data.allowPatientSignature,
                    allowProfessionalSignature: data.allowProfessionalSignature,
                    pdfUploadId: data.pdfUploadId,
                    generatedById: data.generatedById,
                    generatedAt: now,
                    updatedById: data.generatedById,
                    updatedAt: now,
                },
            })
            .returning();
        if (!saved) {
            throw new Error('Falha ao salvar contrato do orçamento.');
        }
        return saved;
    }

    async delete(contractId: string, tx?: TransactionClient): Promise<void> {
        const executor = tx ?? this.db;
        await executor.delete(patientBudgetContracts).where(eq(patientBudgetContracts.id, contractId));
    }
}
