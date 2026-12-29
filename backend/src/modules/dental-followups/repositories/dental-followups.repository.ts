import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { clinicalServices, dentalFollowupHistory, dentalFollowupNotes, dentalFollowups, dentalLabels, dentalLaboratories, patients, users } from '@/database/schema';
import { and, asc, desc, eq, inArray, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import { buildScopedPatientAccessCondition } from '@/modules/patients/registration/patients.repository';
import type { PatientListAccessScope } from '@/modules/patients/registration/patients.types';
import { DENTAL_FOLLOWUP_SERVICE_TYPE, DENTAL_FOLLOWUP_STAGES, normalizeRegions, normalizeToothCodes } from '../domain/dental-followups.constants';
import type {
    DentalFollowupBoardFilters,
    DentalFollowupHistoryView,
    DentalFollowupJoinedRow,
    DentalFollowupNoteView,
    DentalFollowupProfessionalsOption,
    DentalFollowupServiceOption,
} from '../dental-followups.types';

export type DentalFollowupRecord = typeof dentalFollowups.$inferSelect;
export type DentalFollowupNoteRecord = typeof dentalFollowupNotes.$inferSelect;
export type DentalFollowupHistoryRecord = typeof dentalFollowupHistory.$inferSelect;

export type CreateDentalFollowupPersistenceInput = {
    patientId: string;
    patientName: string;
    professionalId: string;
    professionalName: string;
    serviceId: string;
    serviceName: string;
    description: string;
    createdById: string;
    toothCodes?: string[];
    regions?: string[];
    budgetId?: string | null;
    budgetItemId?: string | null;
    financialOrderId?: string | null;
};

export type UpdateDentalFollowupPersistenceInput = Partial<{
    patientId: string | null;
    patientName: string;
    professionalId: string | null;
    professionalName: string;
    serviceId: string | null;
    serviceName: string;
    description: string;
    stage: DentalFollowupRecord['stage'];
    labelId: string | null;
    toothCodes: string[];
    regions: string[];
    color: string | null;
    laboratoryId: string | null;
    laboratoryName: string | null;
    labInstructions: string | null;
    sentDate: string | null;
    deliveryDueDate: string | null;
    appointmentId: string | null;
    financialOrderId: string | null;
    updatedById: string;
}>;

export type CreateDentalFollowupHistoryInput = {
    followupId: string;
    actorId: string | null;
    actorName: string;
    action: DentalFollowupHistoryRecord['action'];
    fromStage?: DentalFollowupHistoryRecord['fromStage'];
    toStage?: DentalFollowupHistoryRecord['toStage'];
    metadata?: DentalFollowupHistoryRecord['metadata'];
};

const joinedSelection = {
    id: dentalFollowups.id,
    patientId: dentalFollowups.patientId,
    patientName: sql<string>`COALESCE(${patients.fullName}, ${dentalFollowups.patientName})`,
    professionalId: dentalFollowups.professionalId,
    professionalName: sql<string>`COALESCE(NULLIF(TRIM(CONCAT_WS(' ', ${users.firstName}, ${users.lastName})), ''), ${dentalFollowups.professionalName})`,
    serviceId: dentalFollowups.serviceId,
    serviceName: sql<string>`COALESCE(${clinicalServices.name}, ${dentalFollowups.serviceName})`,
    description: dentalFollowups.description,
    stage: dentalFollowups.stage,
    labelId: dentalFollowups.labelId,
    labelName: dentalLabels.name,
    labelColor: dentalLabels.color,
    toothCodes: dentalFollowups.toothCodes,
    regions: dentalFollowups.regions,
    color: dentalFollowups.color,
    laboratoryId: dentalFollowups.laboratoryId,
    laboratoryName: sql<string | null>`COALESCE(${dentalLaboratories.name}, ${dentalFollowups.laboratoryName})`,
    laboratoryWhatsappPhone: dentalLaboratories.whatsappPhone,
    labInstructions: dentalFollowups.labInstructions,
    sentDate: dentalFollowups.sentDate,
    deliveryDueDate: dentalFollowups.deliveryDueDate,
    isOverdue: sql<boolean>`(${dentalFollowups.stage} IN ('sent', 'lab', 'scheduled') AND ${dentalFollowups.deliveryDueDate} IS NOT NULL AND ${dentalFollowups.deliveryDueDate} < CURRENT_DATE)`,
    appointmentId: dentalFollowups.appointmentId,
    financialOrderId: dentalFollowups.financialOrderId,
    createdAt: dentalFollowups.createdAt,
    updatedAt: dentalFollowups.updatedAt,
};

function mapJoinedRow(row: Record<string, unknown>): DentalFollowupJoinedRow {
    return {
        id: row.id as string,
        patientId: (row.patientId as string | null) ?? null,
        patientName: row.patientName as string,
        professionalId: (row.professionalId as string | null) ?? null,
        professionalName: row.professionalName as string,
        serviceId: (row.serviceId as string | null) ?? null,
        serviceName: row.serviceName as string,
        description: row.description as string,
        stage: row.stage as DentalFollowupJoinedRow['stage'],
        labelId: (row.labelId as string | null) ?? null,
        labelName: (row.labelName as string | null) ?? null,
        labelColor: (row.labelColor as string | null) ?? null,
        toothCodes: normalizeToothCodes((row.toothCodes as string[] | null) ?? []),
        regions: normalizeRegions((row.regions as string[] | null) ?? []),
        color: (row.color as string | null) ?? null,
        laboratoryId: (row.laboratoryId as string | null) ?? null,
        laboratoryName: (row.laboratoryName as string | null) ?? null,
        laboratoryWhatsappPhone: (row.laboratoryWhatsappPhone as string | null) ?? null,
        labInstructions: (row.labInstructions as string | null) ?? null,
        sentDate: (row.sentDate as string | null) ?? null,
        deliveryDueDate: (row.deliveryDueDate as string | null) ?? null,
        isOverdue: Boolean(row.isOverdue),
        appointmentId: (row.appointmentId as string | null) ?? null,
        financialOrderId: (row.financialOrderId as string | null) ?? null,
        createdAt: row.createdAt as Date,
        updatedAt: row.updatedAt as Date,
    };
}

export interface IDentalFollowupsRepository {
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
    findBoard(filters: DentalFollowupBoardFilters, accessScope?: PatientListAccessScope): Promise<DentalFollowupJoinedRow[]>;
    countByStageForProfessional(professionalId: string): Promise<Record<DentalFollowupJoinedRow['stage'], number>>;
    findJoinedById(id: string): Promise<DentalFollowupJoinedRow | null>;
    findRecordById(id: string, tx?: TransactionClient): Promise<DentalFollowupRecord | null>;
    findRecordByIdForUpdate(id: string, tx: TransactionClient): Promise<DentalFollowupRecord | null>;
    findExistingBudgetItemIds(budgetItemIds: readonly string[], tx?: TransactionClient): Promise<Set<string>>;
    create(input: CreateDentalFollowupPersistenceInput, tx?: TransactionClient): Promise<DentalFollowupRecord>;
    update(id: string, data: UpdateDentalFollowupPersistenceInput, tx?: TransactionClient): Promise<DentalFollowupRecord | null>;
    updateStage(
        id: string,
        data: {
            stage: DentalFollowupRecord['stage'];
            sentDate?: string | null;
            deliveryDueDate?: string | null;
        },
        actorId: string,
        tx?: TransactionClient,
    ): Promise<DentalFollowupRecord | null>;
    updateLinks(
        id: string,
        data: { appointmentId?: string | null; financialOrderId?: string | null },
        actorId: string,
        tx?: TransactionClient,
    ): Promise<DentalFollowupRecord | null>;
    updateLaboratorySnapshot(laboratoryId: string, name: string, tx?: TransactionClient): Promise<void>;
    findRecordsByLabelId(labelId: string, tx?: TransactionClient): Promise<DentalFollowupRecord[]>;
    findRecordsByLaboratoryId(laboratoryId: string, tx?: TransactionClient): Promise<DentalFollowupRecord[]>;
    createNote(input: { followupId: string; authorId: string | null; authorName: string; content: string }, tx?: TransactionClient): Promise<DentalFollowupNoteRecord>;
    findNotesByFollowupId(followupId: string): Promise<DentalFollowupNoteView[]>;
    createHistory(input: CreateDentalFollowupHistoryInput, tx?: TransactionClient): Promise<DentalFollowupHistoryRecord>;
    findHistoryByFollowupId(followupId: string): Promise<DentalFollowupHistoryView[]>;
    listActiveProfessionals(): Promise<DentalFollowupProfessionalsOption[]>;
    listDentalServices(): Promise<DentalFollowupServiceOption[]>;
    findDentalServiceById(id: string, tx?: TransactionClient): Promise<DentalFollowupServiceOption | null>;
}

export class DrizzleDentalFollowupsRepository implements IDentalFollowupsRepository {
    constructor(private readonly db: DatabaseType) {}

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }

    private buildJoinedQuery(executor: DatabaseType | TransactionClient) {
        return executor
            .select(joinedSelection)
            .from(dentalFollowups)
            .leftJoin(patients, eq(dentalFollowups.patientId, patients.id))
            .leftJoin(users, eq(dentalFollowups.professionalId, users.id))
            .leftJoin(clinicalServices, eq(dentalFollowups.serviceId, clinicalServices.id))
            .leftJoin(dentalLabels, eq(dentalFollowups.labelId, dentalLabels.id))
            .leftJoin(dentalLaboratories, eq(dentalFollowups.laboratoryId, dentalLaboratories.id));
    }

    async findBoard(filters: DentalFollowupBoardFilters, accessScope?: PatientListAccessScope): Promise<DentalFollowupJoinedRow[]> {
        const conditions: SQL[] = [];
        if (accessScope?.scope === 'scoped') {
            conditions.push(
                or(
                    eq(dentalFollowups.professionalId, accessScope.actorId),
                    and(isNotNull(dentalFollowups.patientId), buildScopedPatientAccessCondition(this.db, accessScope.actorId)),
                )!,
            );
        }
        if (filters.patient) {
            const pattern = `%${escapeLikePattern(filters.patient)}%`;
            conditions.push(sql`(COALESCE(${patients.fullName}, ${dentalFollowups.patientName}) ILIKE ${pattern} OR COALESCE(${patients.socialName}, '') ILIKE ${pattern})`);
        }
        if (filters.treatment) {
            const pattern = `%${escapeLikePattern(filters.treatment)}%`;
            conditions.push(sql`(COALESCE(${clinicalServices.name}, ${dentalFollowups.serviceName}) ILIKE ${pattern} OR ${dentalFollowups.description} ILIKE ${pattern})`);
        }
        if (filters.laboratory) {
            const pattern = `%${escapeLikePattern(filters.laboratory)}%`;
            conditions.push(sql`COALESCE(${dentalLaboratories.name}, ${dentalFollowups.laboratoryName}, '') ILIKE ${pattern}`);
        }
        if (filters.overdue) {
            conditions.push(
                sql`(${dentalFollowups.stage} IN ('sent', 'lab', 'scheduled') AND ${dentalFollowups.deliveryDueDate} IS NOT NULL AND ${dentalFollowups.deliveryDueDate} < CURRENT_DATE)`,
            );
        }

        const rows = await this.buildJoinedQuery(this.db)
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(desc(dentalFollowups.updatedAt), desc(dentalFollowups.id))
            .limit(500);
        return rows.map((row) => mapJoinedRow(row as Record<string, unknown>));
    }

    async countByStageForProfessional(professionalId: string): Promise<Record<DentalFollowupJoinedRow['stage'], number>> {
        const rows = await this.db
            .select({
                stage: dentalFollowups.stage,
                count: sql<number>`COUNT(*)::int`,
            })
            .from(dentalFollowups)
            .where(eq(dentalFollowups.professionalId, professionalId))
            .groupBy(dentalFollowups.stage);

        const counts = Object.fromEntries(DENTAL_FOLLOWUP_STAGES.map((stage) => [stage, 0])) as Record<DentalFollowupJoinedRow['stage'], number>;
        for (const row of rows) {
            if (row.stage in counts) {
                counts[row.stage] = Number(row.count ?? 0);
            }
        }
        return counts;
    }

    async findJoinedById(id: string): Promise<DentalFollowupJoinedRow | null> {
        const [row] = await this.buildJoinedQuery(this.db).where(eq(dentalFollowups.id, id)).limit(1);
        return row ? mapJoinedRow(row as Record<string, unknown>) : null;
    }

    async findRecordById(id: string, tx?: TransactionClient): Promise<DentalFollowupRecord | null> {
        const executor = tx ?? this.db;
        const [record] = await executor.select().from(dentalFollowups).where(eq(dentalFollowups.id, id)).limit(1);
        return record ?? null;
    }

    async findRecordByIdForUpdate(id: string, tx: TransactionClient): Promise<DentalFollowupRecord | null> {
        const [record] = await tx.select().from(dentalFollowups).where(eq(dentalFollowups.id, id)).limit(1).for('update');
        return record ?? null;
    }

    async findExistingBudgetItemIds(budgetItemIds: readonly string[], tx?: TransactionClient): Promise<Set<string>> {
        if (budgetItemIds.length === 0) return new Set();
        const executor = tx ?? this.db;
        const rows = await executor
            .select({ budgetItemId: dentalFollowups.budgetItemId })
            .from(dentalFollowups)
            .where(inArray(dentalFollowups.budgetItemId, [...budgetItemIds]));
        return new Set(rows.map((row) => row.budgetItemId).filter((id): id is string => Boolean(id)));
    }

    async create(input: CreateDentalFollowupPersistenceInput, tx?: TransactionClient): Promise<DentalFollowupRecord> {
        const executor = tx ?? this.db;
        const [created] = await executor
            .insert(dentalFollowups)
            .values({
                patientId: input.patientId,
                patientName: input.patientName,
                professionalId: input.professionalId,
                professionalName: input.professionalName,
                serviceId: input.serviceId,
                serviceName: input.serviceName,
                description: input.description,
                stage: 'pre_lab',
                toothCodes: input.toothCodes ?? [],
                regions: input.regions ?? [],
                budgetId: input.budgetId ?? null,
                budgetItemId: input.budgetItemId ?? null,
                financialOrderId: input.financialOrderId ?? null,
                createdById: input.createdById,
                updatedById: input.createdById,
            })
            .returning();
        if (!created) {
            throw new Error('Não foi possível criar o serviço do FollowUp Odontológico.');
        }
        return created;
    }

    async update(id: string, data: UpdateDentalFollowupPersistenceInput, tx?: TransactionClient): Promise<DentalFollowupRecord | null> {
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(dentalFollowups)
            .set({
                ...data,
                updatedAt: sql`GREATEST(now(), ${dentalFollowups.updatedAt} + interval '1 millisecond')`,
            })
            .where(eq(dentalFollowups.id, id))
            .returning();
        return updated ?? null;
    }

    async updateStage(
        id: string,
        data: {
            stage: DentalFollowupRecord['stage'];
            sentDate?: string | null;
            deliveryDueDate?: string | null;
        },
        actorId: string,
        tx?: TransactionClient,
    ): Promise<DentalFollowupRecord | null> {
        const updateData: UpdateDentalFollowupPersistenceInput = {
            stage: data.stage,
            updatedById: actorId,
        };
        if (data.sentDate !== undefined) updateData.sentDate = data.sentDate;
        if (data.deliveryDueDate !== undefined) updateData.deliveryDueDate = data.deliveryDueDate;
        return this.update(id, updateData, tx);
    }

    async updateLinks(
        id: string,
        data: { appointmentId?: string | null; financialOrderId?: string | null },
        actorId: string,
        tx?: TransactionClient,
    ): Promise<DentalFollowupRecord | null> {
        const updateData: UpdateDentalFollowupPersistenceInput = { updatedById: actorId };
        if (data.appointmentId !== undefined) updateData.appointmentId = data.appointmentId;
        if (data.financialOrderId !== undefined) updateData.financialOrderId = data.financialOrderId;
        return this.update(id, updateData, tx);
    }

    async updateLaboratorySnapshot(laboratoryId: string, name: string, tx?: TransactionClient): Promise<void> {
        const executor = tx ?? this.db;
        await executor.update(dentalFollowups).set({ laboratoryName: name }).where(eq(dentalFollowups.laboratoryId, laboratoryId));
    }

    async findRecordsByLabelId(labelId: string, tx?: TransactionClient): Promise<DentalFollowupRecord[]> {
        const executor = tx ?? this.db;
        return executor.select().from(dentalFollowups).where(eq(dentalFollowups.labelId, labelId));
    }

    async findRecordsByLaboratoryId(laboratoryId: string, tx?: TransactionClient): Promise<DentalFollowupRecord[]> {
        const executor = tx ?? this.db;
        return executor.select().from(dentalFollowups).where(eq(dentalFollowups.laboratoryId, laboratoryId));
    }

    async createNote(input: { followupId: string; authorId: string | null; authorName: string; content: string }, tx?: TransactionClient): Promise<DentalFollowupNoteRecord> {
        const executor = tx ?? this.db;
        const [created] = await executor
            .insert(dentalFollowupNotes)
            .values({
                followupId: input.followupId,
                authorId: input.authorId,
                authorName: input.authorName,
                content: input.content,
            })
            .returning();
        if (!created) {
            throw new Error('Não foi possível criar a anotação.');
        }
        return created;
    }

    async findNotesByFollowupId(followupId: string): Promise<DentalFollowupNoteView[]> {
        const rows = await this.db
            .select()
            .from(dentalFollowupNotes)
            .where(eq(dentalFollowupNotes.followupId, followupId))
            .orderBy(desc(dentalFollowupNotes.createdAt), desc(dentalFollowupNotes.id));
        return rows.map((row) => ({
            id: row.id,
            authorId: row.authorId,
            authorName: row.authorName,
            content: row.content,
            createdAt: row.createdAt.toISOString(),
        }));
    }

    async createHistory(input: CreateDentalFollowupHistoryInput, tx?: TransactionClient): Promise<DentalFollowupHistoryRecord> {
        const executor = tx ?? this.db;
        const [created] = await executor
            .insert(dentalFollowupHistory)
            .values({
                followupId: input.followupId,
                actorId: input.actorId,
                actorName: input.actorName,
                action: input.action,
                fromStage: input.fromStage ?? null,
                toStage: input.toStage ?? null,
                metadata: input.metadata ?? {},
            })
            .returning();
        if (!created) {
            throw new Error('Não foi possível registrar o histórico do FollowUp Odontológico.');
        }
        return created;
    }

    async findHistoryByFollowupId(followupId: string): Promise<DentalFollowupHistoryView[]> {
        const rows = await this.db
            .select()
            .from(dentalFollowupHistory)
            .where(eq(dentalFollowupHistory.followupId, followupId))
            .orderBy(desc(dentalFollowupHistory.createdAt), desc(dentalFollowupHistory.id));
        return rows.map((row) => ({
            id: row.id,
            actorId: row.actorId,
            actorName: row.actorName,
            action: row.action,
            fromStage: row.fromStage,
            toStage: row.toStage,
            metadata: row.metadata,
            createdAt: row.createdAt.toISOString(),
        }));
    }

    async listActiveProfessionals(): Promise<DentalFollowupProfessionalsOption[]> {
        const rows = await this.db
            .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
            .from(users)
            .where(eq(users.isActive, true))
            .orderBy(asc(users.firstName), asc(users.lastName));
        return rows.map((row) => ({ id: row.id, name: `${row.firstName} ${row.lastName}`.trim() }));
    }

    private dentalServiceSelection() {
        return {
            id: clinicalServices.id,
            name: clinicalServices.name,
            category: sql<string>`${clinicalServices.category}::text`,
            cashPriceCents: clinicalServices.cashPriceCents,
            installmentPriceCents: clinicalServices.installmentPriceCents,
            defaultMaterialCostCents: clinicalServices.defaultMaterialCostCents,
        };
    }

    async listDentalServices(): Promise<DentalFollowupServiceOption[]> {
        const rows = await this.db
            .select(this.dentalServiceSelection())
            .from(clinicalServices)
            .where(and(eq(clinicalServices.isActive, true), eq(clinicalServices.serviceType, DENTAL_FOLLOWUP_SERVICE_TYPE)))
            .orderBy(asc(clinicalServices.name));
        return rows.map((row) => ({
            id: row.id,
            name: row.name,
            category: row.category,
            cashPriceCents: row.cashPriceCents,
            installmentPriceCents: row.installmentPriceCents,
            defaultMaterialCostCents: row.defaultMaterialCostCents,
        }));
    }

    async findDentalServiceById(id: string, tx?: TransactionClient): Promise<DentalFollowupServiceOption | null> {
        const executor = tx ?? this.db;
        const [row] = await executor
            .select(this.dentalServiceSelection())
            .from(clinicalServices)
            .where(and(eq(clinicalServices.id, id), eq(clinicalServices.isActive, true), eq(clinicalServices.serviceType, DENTAL_FOLLOWUP_SERVICE_TYPE)))
            .limit(1);
        if (!row) {
            return null;
        }
        return {
            id: row.id,
            name: row.name,
            category: row.category,
            cashPriceCents: row.cashPriceCents,
            installmentPriceCents: row.installmentPriceCents,
            defaultMaterialCostCents: row.defaultMaterialCostCents,
        };
    }
}
