import { DatabaseType, TransactionClient } from '@/database';
import { patientOdontograms, users } from '@/database/schema';
import { and, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
    CreatePatientOdontogramPersistenceInput,
    OdontogramDentitionMode,
    PatientOdontogramRecord,
    PatientOdontogramView,
    UpdatePatientOdontogramPersistenceInput,
} from './patient-odontogram.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ODONTOGRAMS_PER_PATIENT = 100;

export interface IPatientOdontogramRepository {
    findManyByPatientId(patientId: string): Promise<PatientOdontogramView[]>;
    findById(patientId: string, odontogramId: string): Promise<PatientOdontogramView | null>;
    findRecordByIdForUpdate(patientId: string, odontogramId: string, db: TransactionClient): Promise<PatientOdontogramRecord | null>;
    create(data: CreatePatientOdontogramPersistenceInput, db?: TransactionClient): Promise<PatientOdontogramRecord>;
    update(id: string, patientId: string, data: UpdatePatientOdontogramPersistenceInput, db?: TransactionClient): Promise<PatientOdontogramRecord | null>;
    delete(id: string, patientId: string, db?: TransactionClient): Promise<boolean>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

function formatPersonName(firstName: string | null | undefined, lastName: string | null | undefined, fallback: string | null | undefined): string | null {
    const live = [firstName, lastName].filter(Boolean).join(' ').trim();
    return live || fallback?.trim() || null;
}

function mapRowToView(row: {
    odontogram: PatientOdontogramRecord;
    creatorFirstName: string | null;
    creatorLastName: string | null;
    editorFirstName: string | null;
    editorLastName: string | null;
}): PatientOdontogramView {
    const { odontogram } = row;
    const dentitionMode: OdontogramDentitionMode = odontogram.dentitionMode === 'deciduous' ? 'deciduous' : 'permanent';
    const creatorName = formatPersonName(row.creatorFirstName, row.creatorLastName, odontogram.createdByName);
    const editorName = formatPersonName(row.editorFirstName, row.editorLastName, odontogram.updatedByName);

    return {
        id: odontogram.id,
        patientId: odontogram.patientId,
        title: odontogram.title,
        recordedAt: odontogram.recordedAt,
        dentitionMode,
        teeth: odontogram.teeth ?? {},
        generalNotes: odontogram.generalNotes,
        createdBy:
            odontogram.createdById || creatorName
                ? {
                      id: odontogram.createdById,
                      name: creatorName ?? 'Profissional da equipe',
                  }
                : null,
        updatedBy:
            odontogram.updatedById || editorName
                ? {
                      id: odontogram.updatedById,
                      name: editorName ?? 'Profissional da equipe',
                  }
                : null,
        createdAt: odontogram.createdAt,
        updatedAt: odontogram.updatedAt,
    };
}

export class DrizzlePatientOdontogramRepository implements IPatientOdontogramRepository {
    constructor(private readonly db: DatabaseType) {}

    async findManyByPatientId(patientId: string): Promise<PatientOdontogramView[]> {
        if (!UUID_REGEX.test(patientId)) {
            return [];
        }

        const creatorUsers = alias(users, 'odonto_creator_users');
        const editorUsers = alias(users, 'odonto_editor_users');

        const rows = await this.db
            .select({
                odontogram: patientOdontograms,
                creatorFirstName: creatorUsers.firstName,
                creatorLastName: creatorUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
            })
            .from(patientOdontograms)
            .leftJoin(creatorUsers, eq(patientOdontograms.createdById, creatorUsers.id))
            .leftJoin(editorUsers, eq(patientOdontograms.updatedById, editorUsers.id))
            .where(eq(patientOdontograms.patientId, patientId))
            .orderBy(desc(patientOdontograms.recordedAt), desc(patientOdontograms.id))
            .limit(MAX_ODONTOGRAMS_PER_PATIENT);

        return rows.map(mapRowToView);
    }

    async findById(patientId: string, odontogramId: string): Promise<PatientOdontogramView | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(odontogramId)) {
            return null;
        }

        const creatorUsers = alias(users, 'odonto_creator_users');
        const editorUsers = alias(users, 'odonto_editor_users');

        const [row] = await this.db
            .select({
                odontogram: patientOdontograms,
                creatorFirstName: creatorUsers.firstName,
                creatorLastName: creatorUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
            })
            .from(patientOdontograms)
            .leftJoin(creatorUsers, eq(patientOdontograms.createdById, creatorUsers.id))
            .leftJoin(editorUsers, eq(patientOdontograms.updatedById, editorUsers.id))
            .where(and(eq(patientOdontograms.id, odontogramId), eq(patientOdontograms.patientId, patientId)))
            .limit(1);

        return row ? mapRowToView(row) : null;
    }

    async findRecordByIdForUpdate(patientId: string, odontogramId: string, db: TransactionClient): Promise<PatientOdontogramRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(odontogramId)) {
            return null;
        }

        const [row] = await db
            .select()
            .from(patientOdontograms)
            .where(and(eq(patientOdontograms.id, odontogramId), eq(patientOdontograms.patientId, patientId)))
            .for('update');

        return row ?? null;
    }

    async create(data: CreatePatientOdontogramPersistenceInput, db?: TransactionClient): Promise<PatientOdontogramRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(patientOdontograms).values(data).returning();
        return created;
    }

    async update(id: string, patientId: string, data: UpdatePatientOdontogramPersistenceInput, db?: TransactionClient): Promise<PatientOdontogramRecord | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }

        const executor = db || this.db;
        const [updated] = await executor
            .update(patientOdontograms)
            .set({ ...data, updatedAt: sql`GREATEST(now(), ${patientOdontograms.updatedAt} + interval '1 millisecond')` })
            .where(and(eq(patientOdontograms.id, id), eq(patientOdontograms.patientId, patientId)))
            .returning();

        return updated ?? null;
    }

    async delete(id: string, patientId: string, db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return false;
        }
        const executor = db || this.db;
        const deleted = await executor
            .delete(patientOdontograms)
            .where(and(eq(patientOdontograms.id, id), eq(patientOdontograms.patientId, patientId)))
            .returning({ id: patientOdontograms.id });
        return deleted.length > 0;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
