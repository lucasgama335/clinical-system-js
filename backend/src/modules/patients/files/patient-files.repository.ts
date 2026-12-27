import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { patientFiles, users } from '@/database/schema';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import { and, count, desc, eq, ilike, or, SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type {
    CreatePatientFileInput,
    PatientFileRecord,
    PatientFileView,
    PatientFilesListFilters,
    PatientFilesListResult,
} from './patient-files.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_ACTOR_NAME = 'Profissional da equipe';

export function mapPatientFileRecordToView(record: PatientFileRecord, uploaderName?: string | null): PatientFileView {
    const resolvedName = uploaderName?.trim() || record.uploadedByName?.trim() || DEFAULT_ACTOR_NAME;
    return {
        id: record.id,
        patientId: record.patientId,
        uploadId: record.uploadId,
        title: record.title,
        description: record.description,
        originalFilename: record.originalFilename,
        mimeType: record.mimeType,
        kind: record.kind,
        sizeBytes: record.sizeBytes,
        contentUrl: buildUploadContentUrl(record.uploadId),
        uploadedBy:
            record.uploadedById || record.uploadedByName
                ? {
                      id: record.uploadedById,
                      name: resolvedName,
                  }
                : null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

export interface IPatientFilesRepository {
    findMany(patientId: string, filters: PatientFilesListFilters): Promise<PatientFilesListResult>;
    findRecordByIdForUpdate(patientId: string, fileId: string, tx: TransactionClient): Promise<PatientFileRecord | null>;
    create(input: CreatePatientFileInput, tx?: TransactionClient): Promise<PatientFileRecord>;
    delete(patientId: string, fileId: string, tx: TransactionClient): Promise<PatientFileRecord | null>;
    findUploadIdsByPatient(patientId: string, tx?: TransactionClient): Promise<string[]>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzlePatientFilesRepository implements IPatientFilesRepository {
    constructor(private readonly db: DatabaseType) {}

    async findMany(patientId: string, filters: PatientFilesListFilters): Promise<PatientFilesListResult> {
        if (!UUID_REGEX.test(patientId)) {
            return { files: [], total: 0 };
        }

        const conditions: SQL[] = [eq(patientFiles.patientId, patientId)];
        if (filters.kind) {
            conditions.push(eq(patientFiles.kind, filters.kind));
        }
        const search = filters.search?.trim();
        if (search) {
            const pattern = `%${escapeLikePattern(search)}%`;
            const searchCondition = or(ilike(patientFiles.title, pattern), ilike(patientFiles.originalFilename, pattern));
            if (searchCondition) {
                conditions.push(searchCondition);
            }
        }
        const where = and(...conditions);

        const uploaderUsers = alias(users, 'patient_file_uploader_users');
        const rows = await this.db
            .select({
                file: patientFiles,
                uploaderFirstName: uploaderUsers.firstName,
                uploaderLastName: uploaderUsers.lastName,
            })
            .from(patientFiles)
            .leftJoin(uploaderUsers, eq(patientFiles.uploadedById, uploaderUsers.id))
            .where(where)
            .orderBy(desc(patientFiles.createdAt), desc(patientFiles.id))
            .limit(filters.limit)
            .offset((filters.page - 1) * filters.limit);

        const [totalRow] = await this.db.select({ total: count() }).from(patientFiles).where(where);
        const total = Number(totalRow?.total ?? 0);

        return {
            total,
            files: rows.map((row) => {
                const liveName = [row.uploaderFirstName, row.uploaderLastName].filter(Boolean).join(' ').trim();
                return mapPatientFileRecordToView(row.file, liveName || null);
            }),
        };
    }

    async findRecordByIdForUpdate(patientId: string, fileId: string, tx: TransactionClient): Promise<PatientFileRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(fileId)) {
            return null;
        }
        const [record] = await tx
            .select()
            .from(patientFiles)
            .where(and(eq(patientFiles.id, fileId), eq(patientFiles.patientId, patientId)))
            .for('update');
        return record ?? null;
    }

    async create(input: CreatePatientFileInput, tx?: TransactionClient): Promise<PatientFileRecord> {
        const executor = tx ?? this.db;
        const [created] = await executor
            .insert(patientFiles)
            .values({
                patientId: input.patientId,
                uploadId: input.uploadId,
                title: input.title,
                description: input.description,
                originalFilename: input.originalFilename,
                mimeType: input.mimeType,
                kind: input.kind,
                sizeBytes: input.sizeBytes,
                uploadedById: input.uploadedById,
                uploadedByName: input.uploadedByName,
            })
            .returning();
        if (!created) {
            throw new Error('Falha ao persistir arquivo do paciente.');
        }
        return created;
    }

    async delete(patientId: string, fileId: string, tx: TransactionClient): Promise<PatientFileRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(fileId)) {
            return null;
        }
        const [deleted] = await tx
            .delete(patientFiles)
            .where(and(eq(patientFiles.id, fileId), eq(patientFiles.patientId, patientId)))
            .returning();
        return deleted ?? null;
    }

    async findUploadIdsByPatient(patientId: string, tx?: TransactionClient): Promise<string[]> {
        if (!UUID_REGEX.test(patientId)) {
            return [];
        }
        const executor = tx ?? this.db;
        const rows = await executor.select({ uploadId: patientFiles.uploadId }).from(patientFiles).where(eq(patientFiles.patientId, patientId));
        return rows.map((row) => row.uploadId);
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
