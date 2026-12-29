import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { savedPrescriptionMedications } from '@/database/schema';
import { and, asc, count, eq, ilike, ne, or, sql } from 'drizzle-orm';
import type {
    PrescriptionMedicationsListFilters,
    SavedPrescriptionMedicationInput,
    SavedPrescriptionMedicationRow,
    SavedPrescriptionMedicationView,
} from './prescription-medications.types';

export interface IPrescriptionMedicationsRepository {
    findPaginated(filters: PrescriptionMedicationsListFilters): Promise<{
        medications: SavedPrescriptionMedicationView[];
        total: number;
    }>;
    findById(id: string, ownerUserId: string, db?: DatabaseType | TransactionClient): Promise<SavedPrescriptionMedicationView | null>;
    findByKey(
        ownerUserId: string,
        medication: string,
        dosage: string,
        excludeId?: string,
    ): Promise<{ id: string; medication: string; dosage: string } | null>;
    create(
        data: SavedPrescriptionMedicationInput & { ownerUserId: string },
        db?: TransactionClient,
    ): Promise<SavedPrescriptionMedicationView>;
    update(
        id: string,
        ownerUserId: string,
        data: Partial<SavedPrescriptionMedicationInput>,
        db?: TransactionClient,
    ): Promise<SavedPrescriptionMedicationView | null>;
    delete(id: string, ownerUserId: string, db?: TransactionClient): Promise<boolean>;
}

function toView(row: SavedPrescriptionMedicationRow): SavedPrescriptionMedicationView {
    return {
        id: row.id,
        medication: row.medication,
        dosage: row.dosage,
        route: row.route,
        frequency: row.frequency,
        duration: row.duration,
        quantity: row.quantity,
        instructions: row.instructions,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

export class DrizzlePrescriptionMedicationsRepository implements IPrescriptionMedicationsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findPaginated(filters: PrescriptionMedicationsListFilters): Promise<{
        medications: SavedPrescriptionMedicationView[];
        total: number;
    }> {
        const searchPattern = filters.search ? `%${escapeLikePattern(filters.search)}%` : undefined;
        const searchCondition = searchPattern
            ? or(
                  ilike(savedPrescriptionMedications.medication, searchPattern),
                  ilike(savedPrescriptionMedications.dosage, searchPattern),
                  ilike(savedPrescriptionMedications.frequency, searchPattern),
              )
            : undefined;
        const where = searchCondition
            ? and(eq(savedPrescriptionMedications.ownerUserId, filters.ownerUserId), searchCondition)
            : eq(savedPrescriptionMedications.ownerUserId, filters.ownerUserId);
        const offset = (filters.page - 1) * filters.limit;

        const [rows, totalRows] = await Promise.all([
            this.db
                .select({
                    id: savedPrescriptionMedications.id,
                    medication: savedPrescriptionMedications.medication,
                    dosage: savedPrescriptionMedications.dosage,
                    route: savedPrescriptionMedications.route,
                    frequency: savedPrescriptionMedications.frequency,
                    duration: savedPrescriptionMedications.duration,
                    quantity: savedPrescriptionMedications.quantity,
                    instructions: savedPrescriptionMedications.instructions,
                    createdAt: savedPrescriptionMedications.createdAt,
                    updatedAt: savedPrescriptionMedications.updatedAt,
                })
                .from(savedPrescriptionMedications)
                .where(where)
                .orderBy(
                    asc(sql`lower(${savedPrescriptionMedications.medication})`),
                    asc(sql`lower(${savedPrescriptionMedications.dosage})`),
                    asc(savedPrescriptionMedications.id),
                )
                .limit(filters.limit)
                .offset(offset),
            this.db.select({ total: count() }).from(savedPrescriptionMedications).where(where),
        ]);

        return {
            medications: rows,
            total: Number(totalRows[0]?.total ?? 0),
        };
    }

    async findById(
        id: string,
        ownerUserId: string,
        db: DatabaseType | TransactionClient = this.db,
    ): Promise<SavedPrescriptionMedicationView | null> {
        const [row] = await db
            .select()
            .from(savedPrescriptionMedications)
            .where(and(eq(savedPrescriptionMedications.id, id), eq(savedPrescriptionMedications.ownerUserId, ownerUserId)))
            .limit(1);
        return row ? toView(row) : null;
    }

    async findByKey(
        ownerUserId: string,
        medication: string,
        dosage: string,
        excludeId?: string,
    ): Promise<{ id: string; medication: string; dosage: string } | null> {
        const keyCondition = and(
            eq(savedPrescriptionMedications.ownerUserId, ownerUserId),
            sql`lower(${savedPrescriptionMedications.medication}) = lower(${medication})`,
            sql`lower(${savedPrescriptionMedications.dosage}) = lower(${dosage})`,
        );
        const where = excludeId ? and(keyCondition, ne(savedPrescriptionMedications.id, excludeId)) : keyCondition;
        const [row] = await this.db
            .select({
                id: savedPrescriptionMedications.id,
                medication: savedPrescriptionMedications.medication,
                dosage: savedPrescriptionMedications.dosage,
            })
            .from(savedPrescriptionMedications)
            .where(where)
            .limit(1);
        return row ?? null;
    }

    async create(
        data: SavedPrescriptionMedicationInput & { ownerUserId: string },
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<SavedPrescriptionMedicationView> {
        const now = new Date();
        const [row] = await db
            .insert(savedPrescriptionMedications)
            .values({
                ownerUserId: data.ownerUserId,
                medication: data.medication,
                dosage: data.dosage,
                route: data.route,
                frequency: data.frequency,
                duration: data.duration,
                quantity: data.quantity,
                instructions: data.instructions,
                createdAt: now,
                updatedAt: now,
            })
            .returning();
        return toView(row);
    }

    async update(
        id: string,
        ownerUserId: string,
        data: Partial<SavedPrescriptionMedicationInput>,
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<SavedPrescriptionMedicationView | null> {
        const [row] = await db
            .update(savedPrescriptionMedications)
            .set({
                ...(data.medication !== undefined ? { medication: data.medication } : {}),
                ...(data.dosage !== undefined ? { dosage: data.dosage } : {}),
                ...(data.route !== undefined ? { route: data.route } : {}),
                ...(data.frequency !== undefined ? { frequency: data.frequency } : {}),
                ...(data.duration !== undefined ? { duration: data.duration } : {}),
                ...(data.quantity !== undefined ? { quantity: data.quantity } : {}),
                ...(data.instructions !== undefined ? { instructions: data.instructions } : {}),
                updatedAt: sql`GREATEST(now(), ${savedPrescriptionMedications.updatedAt} + interval '1 millisecond')`,
            })
            .where(and(eq(savedPrescriptionMedications.id, id), eq(savedPrescriptionMedications.ownerUserId, ownerUserId)))
            .returning();
        return row ? toView(row) : null;
    }

    async delete(
        id: string,
        ownerUserId: string,
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<boolean> {
        const deleted = await db
            .delete(savedPrescriptionMedications)
            .where(and(eq(savedPrescriptionMedications.id, id), eq(savedPrescriptionMedications.ownerUserId, ownerUserId)))
            .returning({ id: savedPrescriptionMedications.id });
        return deleted.length > 0;
    }
}
