import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { departments, patientDocuments, users } from '@/database/schema';
import { and, desc, eq, ilike, or, SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
    CreatePatientDocumentPersistenceInput,
    PatientDocumentCountsByType,
    PatientDocumentItem,
    PatientDocumentRecord,
    PatientDocumentsListFilters,
    UpdatePatientDocumentPersistenceInput,
} from './patient-documents.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface IPatientDocumentsRepository {
    findMany(patientId: string, filters: PatientDocumentsListFilters): Promise<PatientDocumentItem[]>;
    count?(patientId: string, filters: Omit<PatientDocumentsListFilters, 'page' | 'limit'>): Promise<number>;
    countByType(patientId: string): Promise<PatientDocumentCountsByType>;
    findById(patientId: string, documentId: string): Promise<PatientDocumentItem | null>;
    findRecordByIdForUpdate(patientId: string, documentId: string, db: TransactionClient): Promise<PatientDocumentRecord | null>;
    create(data: CreatePatientDocumentPersistenceInput, db?: TransactionClient): Promise<PatientDocumentRecord>;
    update(id: string, patientId: string, data: UpdatePatientDocumentPersistenceInput, db?: TransactionClient): Promise<PatientDocumentRecord | null>;
    delete(id: string, patientId: string, db?: TransactionClient): Promise<boolean>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

function formatPersonName(firstName: string | null | undefined, lastName: string | null | undefined, fallback: string): string {
    const liveName = [firstName, lastName].filter(Boolean).join(' ').trim();
    return liveName || fallback.trim() || 'Profissional da equipe';
}

function mapRowToItem(row: {
    document: PatientDocumentRecord;
    profFirstName: string | null;
    profLastName: string | null;
    editorFirstName: string | null;
    editorLastName: string | null;
    liveDepartmentName: string | null;
}): PatientDocumentItem {
    const { document } = row;
    const professionalName = formatPersonName(row.profFirstName, row.profLastName, document.professionalName);
    const departmentName = row.liveDepartmentName?.trim() || document.departmentName?.trim() || null;
    const editorName = document.updatedByName ? formatPersonName(row.editorFirstName, row.editorLastName, document.updatedByName) : null;

    return {
        id: document.id,
        patientId: document.patientId,
        type: document.type,
        title: document.title,
        issuedAt: document.issuedAt,
        professional: {
            id: document.professionalId,
            name: professionalName,
            council: document.professionalCouncil,
        },
        department:
            document.departmentId || departmentName
                ? {
                      id: document.departmentId,
                      name: departmentName,
                  }
                : null,
        payload: document.payload,
        updatedBy:
            document.updatedById || editorName
                ? {
                      id: document.updatedById,
                      name: editorName ?? 'Profissional da equipe',
                  }
                : null,
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
    };
}

export function createEmptyCountsByType(): PatientDocumentCountsByType {
    return {
        medical_certificate: 0,
        prescription: 0,
        attendance_declaration: 0,
        companion_declaration: 0,
    };
}

export class DrizzlePatientDocumentsRepository implements IPatientDocumentsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findMany(patientId: string, filters: PatientDocumentsListFilters): Promise<PatientDocumentItem[]> {
        if (!UUID_REGEX.test(patientId)) {
            return [];
        }
        const profUsers = alias(users, 'doc_prof_users');
        const editorUsers = alias(users, 'doc_editor_users');
        const conditions: SQL[] = [eq(patientDocuments.patientId, patientId)];

        if (filters.type) {
            conditions.push(eq(patientDocuments.type, filters.type));
        }

        if (filters.search && filters.search.trim().length > 0) {
            const pattern = `%${escapeLikePattern(filters.search.trim())}%`;
            const searchCond = or(
                ilike(patientDocuments.title, pattern),
                ilike(patientDocuments.professionalName, pattern),
                ilike(profUsers.firstName, pattern),
                ilike(profUsers.lastName, pattern),
            );
            if (searchCond) {
                conditions.push(searchCond);
            }
        }

        const page = Math.max(1, filters.page ?? 1);
        const offset = (page - 1) * filters.limit;

        const rows = await this.db
            .select({
                document: patientDocuments,
                profFirstName: profUsers.firstName,
                profLastName: profUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
                liveDepartmentName: departments.name,
            })
            .from(patientDocuments)
            .leftJoin(profUsers, eq(patientDocuments.professionalId, profUsers.id))
            .leftJoin(editorUsers, eq(patientDocuments.updatedById, editorUsers.id))
            .leftJoin(departments, eq(patientDocuments.departmentId, departments.id))
            .where(and(...conditions))
            .orderBy(desc(patientDocuments.issuedAt), desc(patientDocuments.id))
            .limit(filters.limit)
            .offset(offset);

        return rows.map(mapRowToItem);
    }

    async count(patientId: string, filters: Omit<PatientDocumentsListFilters, 'page' | 'limit'>): Promise<number> {
        if (!UUID_REGEX.test(patientId)) {
            return 0;
        }
        const profUsers = alias(users, 'doc_prof_users');
        const conditions: SQL[] = [eq(patientDocuments.patientId, patientId)];

        if (filters.type) {
            conditions.push(eq(patientDocuments.type, filters.type));
        }

        if (filters.search && filters.search.trim().length > 0) {
            const pattern = `%${escapeLikePattern(filters.search.trim())}%`;
            const searchCond = or(
                ilike(patientDocuments.title, pattern),
                ilike(patientDocuments.professionalName, pattern),
                ilike(profUsers.firstName, pattern),
                ilike(profUsers.lastName, pattern),
            );
            if (searchCond) {
                conditions.push(searchCond);
            }
        }

        const [row] = await this.db
            .select({ total: sql<number>`count(*)::int` })
            .from(patientDocuments)
            .leftJoin(profUsers, eq(patientDocuments.professionalId, profUsers.id))
            .where(and(...conditions));

        return Number(row?.total ?? 0);
    }

    async countByType(patientId: string): Promise<PatientDocumentCountsByType> {
        const counts = createEmptyCountsByType();
        if (!UUID_REGEX.test(patientId)) {
            return counts;
        }
        const rows = await this.db
            .select({
                type: patientDocuments.type,
                total: sql<number>`count(*)::int`,
            })
            .from(patientDocuments)
            .where(eq(patientDocuments.patientId, patientId))
            .groupBy(patientDocuments.type);

        for (const row of rows) {
            counts[row.type] = Number(row.total);
        }
        return counts;
    }

    async findById(patientId: string, documentId: string): Promise<PatientDocumentItem | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(documentId)) {
            return null;
        }
        const profUsers = alias(users, 'doc_prof_users');
        const editorUsers = alias(users, 'doc_editor_users');
        const [row] = await this.db
            .select({
                document: patientDocuments,
                profFirstName: profUsers.firstName,
                profLastName: profUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
                liveDepartmentName: departments.name,
            })
            .from(patientDocuments)
            .leftJoin(profUsers, eq(patientDocuments.professionalId, profUsers.id))
            .leftJoin(editorUsers, eq(patientDocuments.updatedById, editorUsers.id))
            .leftJoin(departments, eq(patientDocuments.departmentId, departments.id))
            .where(and(eq(patientDocuments.id, documentId), eq(patientDocuments.patientId, patientId)))
            .limit(1);

        return row ? mapRowToItem(row) : null;
    }

    async findRecordByIdForUpdate(patientId: string, documentId: string, db: TransactionClient): Promise<PatientDocumentRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(documentId)) {
            return null;
        }
        const [row] = await db
            .select()
            .from(patientDocuments)
            .where(and(eq(patientDocuments.id, documentId), eq(patientDocuments.patientId, patientId)))
            .for('update');
        return row ?? null;
    }

    async create(data: CreatePatientDocumentPersistenceInput, db?: TransactionClient): Promise<PatientDocumentRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(patientDocuments).values(data).returning();
        return created;
    }

    async update(id: string, patientId: string, data: UpdatePatientDocumentPersistenceInput, db?: TransactionClient): Promise<PatientDocumentRecord | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }
        const executor = db || this.db;
        const [updated] = await executor
            .update(patientDocuments)
            .set({ ...data, updatedAt: sql`GREATEST(now(), ${patientDocuments.updatedAt} + interval '1 millisecond')` })
            .where(and(eq(patientDocuments.id, id), eq(patientDocuments.patientId, patientId)))
            .returning();
        return updated ?? null;
    }

    async delete(id: string, patientId: string, db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return false;
        }
        const executor = db || this.db;
        const deleted = await executor
            .delete(patientDocuments)
            .where(and(eq(patientDocuments.id, id), eq(patientDocuments.patientId, patientId)))
            .returning({ id: patientDocuments.id });
        return deleted.length > 0;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
