import { DatabaseType, TransactionClient } from '@/database';
import { patientAnthropometricAssessments, users } from '@/database/schema';
import { and, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
    CreatePatientAnthropometryPersistenceInput,
    PatientAnthropometryRecord,
    PatientAnthropometryView,
    UpdatePatientAnthropometryPersistenceInput,
} from './patient-anthropometry.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ASSESSMENTS_PER_PATIENT = 100;

export interface IPatientAnthropometryRepository {
    findManyByPatientId(patientId: string): Promise<PatientAnthropometryView[]>;
    findById(patientId: string, assessmentId: string): Promise<PatientAnthropometryView | null>;
    findRecordByIdForUpdate(patientId: string, assessmentId: string, db: TransactionClient): Promise<PatientAnthropometryRecord | null>;
    create(data: CreatePatientAnthropometryPersistenceInput, db?: TransactionClient): Promise<PatientAnthropometryRecord>;
    update(id: string, patientId: string, data: UpdatePatientAnthropometryPersistenceInput, db?: TransactionClient): Promise<PatientAnthropometryRecord | null>;
    delete(id: string, patientId: string, db?: TransactionClient): Promise<boolean>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

function formatPersonName(firstName: string | null | undefined, lastName: string | null | undefined, fallback: string | null | undefined): string | null {
    const live = [firstName, lastName].filter(Boolean).join(' ').trim();
    return live || fallback?.trim() || null;
}

function mapRowToView(row: {
    assessment: PatientAnthropometryRecord;
    creatorFirstName: string | null;
    creatorLastName: string | null;
    editorFirstName: string | null;
    editorLastName: string | null;
}): PatientAnthropometryView {
    const { assessment } = row;
    const creatorName = formatPersonName(row.creatorFirstName, row.creatorLastName, assessment.createdByName);
    const editorName = formatPersonName(row.editorFirstName, row.editorLastName, assessment.updatedByName);

    return {
        id: assessment.id,
        patientId: assessment.patientId,
        title: assessment.title,
        recordedAt: assessment.recordedAt,
        measurements: assessment.measurements,
        notes: assessment.notes,
        createdBy:
            assessment.createdById || creatorName
                ? {
                      id: assessment.createdById,
                      name: creatorName ?? 'Profissional da equipe',
                  }
                : null,
        updatedBy:
            assessment.updatedById || editorName
                ? {
                      id: assessment.updatedById,
                      name: editorName ?? 'Profissional da equipe',
                  }
                : null,
        createdAt: assessment.createdAt,
        updatedAt: assessment.updatedAt,
    };
}

export class DrizzlePatientAnthropometryRepository implements IPatientAnthropometryRepository {
    constructor(private readonly db: DatabaseType) {}

    async findManyByPatientId(patientId: string): Promise<PatientAnthropometryView[]> {
        if (!UUID_REGEX.test(patientId)) {
            return [];
        }

        const creatorUsers = alias(users, 'anthro_creator_users');
        const editorUsers = alias(users, 'anthro_editor_users');

        const rows = await this.db
            .select({
                assessment: patientAnthropometricAssessments,
                creatorFirstName: creatorUsers.firstName,
                creatorLastName: creatorUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
            })
            .from(patientAnthropometricAssessments)
            .leftJoin(creatorUsers, eq(patientAnthropometricAssessments.createdById, creatorUsers.id))
            .leftJoin(editorUsers, eq(patientAnthropometricAssessments.updatedById, editorUsers.id))
            .where(eq(patientAnthropometricAssessments.patientId, patientId))
            .orderBy(desc(patientAnthropometricAssessments.recordedAt), desc(patientAnthropometricAssessments.id))
            .limit(MAX_ASSESSMENTS_PER_PATIENT);

        return rows.map(mapRowToView);
    }

    async findById(patientId: string, assessmentId: string): Promise<PatientAnthropometryView | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(assessmentId)) {
            return null;
        }

        const creatorUsers = alias(users, 'anthro_creator_users');
        const editorUsers = alias(users, 'anthro_editor_users');

        const [row] = await this.db
            .select({
                assessment: patientAnthropometricAssessments,
                creatorFirstName: creatorUsers.firstName,
                creatorLastName: creatorUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
            })
            .from(patientAnthropometricAssessments)
            .leftJoin(creatorUsers, eq(patientAnthropometricAssessments.createdById, creatorUsers.id))
            .leftJoin(editorUsers, eq(patientAnthropometricAssessments.updatedById, editorUsers.id))
            .where(and(eq(patientAnthropometricAssessments.id, assessmentId), eq(patientAnthropometricAssessments.patientId, patientId)))
            .limit(1);

        return row ? mapRowToView(row) : null;
    }

    async findRecordByIdForUpdate(patientId: string, assessmentId: string, db: TransactionClient): Promise<PatientAnthropometryRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(assessmentId)) {
            return null;
        }

        const [row] = await db
            .select()
            .from(patientAnthropometricAssessments)
            .where(and(eq(patientAnthropometricAssessments.id, assessmentId), eq(patientAnthropometricAssessments.patientId, patientId)))
            .for('update');

        return row ?? null;
    }

    async create(data: CreatePatientAnthropometryPersistenceInput, db?: TransactionClient): Promise<PatientAnthropometryRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(patientAnthropometricAssessments).values(data).returning();
        return created;
    }

    async update(id: string, patientId: string, data: UpdatePatientAnthropometryPersistenceInput, db?: TransactionClient): Promise<PatientAnthropometryRecord | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }

        const executor = db || this.db;
        const [updated] = await executor
            .update(patientAnthropometricAssessments)
            .set({ ...data, updatedAt: sql`GREATEST(now(), ${patientAnthropometricAssessments.updatedAt} + interval '1 millisecond')` })
            .where(and(eq(patientAnthropometricAssessments.id, id), eq(patientAnthropometricAssessments.patientId, patientId)))
            .returning();

        return updated ?? null;
    }

    async delete(id: string, patientId: string, db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return false;
        }
        const executor = db || this.db;
        const deleted = await executor
            .delete(patientAnthropometricAssessments)
            .where(and(eq(patientAnthropometricAssessments.id, id), eq(patientAnthropometricAssessments.patientId, patientId)))
            .returning({ id: patientAnthropometricAssessments.id });
        return deleted.length > 0;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
