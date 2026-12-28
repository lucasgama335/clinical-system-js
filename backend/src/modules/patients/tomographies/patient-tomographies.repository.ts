import { DatabaseType, TransactionClient } from '@/database';
import {
    patientTomographies,
    patientTomographyImportArtifacts,
    patientTomographyImports,
    patientTomographyInstances,
    patientTomographySeries,
    users,
} from '@/database/schema';
import { and, asc, count, desc, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
    CreateTomographyImportInput,
    ParsedTomographyStudyInput,
    PatientTomographyDetailView,
    PatientTomographyImportArtifactRecord,
    PatientTomographyImportRecord,
    PatientTomographyImportStatus,
    PatientTomographyImportView,
    PatientTomographyInstanceFileRecord,
    PatientTomographyInstanceView,
    PatientTomographyRecord,
    PatientTomographySeriesView,
    PatientTomographyView,
    PatientTomographyAnnotation,
    PersistImportedStudiesResult,
    TomographyStorageDriver,
} from './patient-tomographies.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_IMPORT_HISTORY_LIMIT = 20;
const ACTIVE_IMPORT_STATUSES: PatientTomographyImportStatus[] = ['pending_upload', 'queued', 'processing'];
const DEFAULT_ACTOR_NAME = 'Profissional da equipe';

export interface PatientTomographiesListResult {
    tomographies: PatientTomographyView[];
    total: number;
}

export interface DeleteTomographyResult {
    study: PatientTomographyRecord;
    storageRefs: Array<{ storageDriver: TomographyStorageDriver; storageKey: string }>;
}

export interface IPatientTomographiesRepository {
    listByPatient(patientId: string, page: number, limit: number): Promise<PatientTomographiesListResult>;
    findDetail(patientId: string, tomographyId: string): Promise<PatientTomographyDetailView | null>;
    findInstanceFile(patientId: string, tomographyId: string, instanceId: string): Promise<PatientTomographyInstanceFileRecord | null>;
    findStudyForUpdate(patientId: string, tomographyId: string, tx: TransactionClient): Promise<PatientTomographyRecord | null>;
    updateTitle(patientId: string, tomographyId: string, title: string, tx: TransactionClient): Promise<PatientTomographyRecord | null>;
    updateAnnotations(
        patientId: string,
        tomographyId: string,
        annotations: PatientTomographyAnnotation[],
        tx: TransactionClient,
    ): Promise<PatientTomographyRecord | null>;
    deleteStudy(patientId: string, tomographyId: string, tx: TransactionClient): Promise<DeleteTomographyResult | null>;
    createImport(data: CreateTomographyImportInput, tx?: TransactionClient): Promise<PatientTomographyImportRecord>;
    findImportById(patientId: string, importId: string): Promise<PatientTomographyImportRecord | null>;
    listImports(patientId: string, activeOnly: boolean, limit?: number): Promise<PatientTomographyImportView[]>;
    updateImportArchiveSize(importId: string, sizeBytes: number): Promise<void>;
    markImportQueued(patientId: string, importId: string, actorId: string, sizeBytes: number): Promise<PatientTomographyImportRecord | null>;
    claimNextQueuedImport(): Promise<PatientTomographyImportRecord | null>;
    markImportFailed(importId: string, errorCode: string, errorMessage: string): Promise<PatientTomographyImportRecord | null>;
    markImportCompleted(importId: string, resultSummary: Record<string, unknown>): Promise<PatientTomographyImportRecord | null>;
    markImportCancelled(importId: string, errorCode: string, errorMessage: string): Promise<PatientTomographyImportRecord | null>;
    recoverStaleProcessing(cutoff: Date): Promise<PatientTomographyImportRecord[]>;
    listExpiredPendingImports(now: Date, limit: number): Promise<PatientTomographyImportRecord[]>;
    claimExpiredPendingImports?(now: Date, limit: number): Promise<PatientTomographyImportRecord[]>;
    addImportArtifact(importId: string, storageDriver: TomographyStorageDriver, storageKey: string, sizeBytes: number): Promise<void>;
    listImportArtifacts(importId: string): Promise<PatientTomographyImportArtifactRecord[]>;
    deleteImportArtifacts(importId: string): Promise<void>;
    persistImportedStudies(
        patientId: string,
        uploaderId: string | null,
        uploaderName: string,
        studies: ParsedTomographyStudyInput[],
    ): Promise<PersistImportedStudiesResult>;
    findStudyStorageRefs(patientId: string, studyIds: string[]): Promise<Array<{ storageDriver: TomographyStorageDriver; storageKey: string }>>;
    findImportStorageRefsByPatient(patientId: string, tx?: TransactionClient): Promise<Array<{ storageDriver: TomographyStorageDriver; storageKey: string }>>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

function mapStudyToView(row: PatientTomographyRecord, uploaderName: string | null): PatientTomographyView {
    return {
        id: row.id,
        patientId: row.patientId,
        studyInstanceUid: row.studyInstanceUid,
        title: row.title,
        description: row.description,
        modality: row.modality,
        studyDate: row.studyDate,
        bodyPartExamined: row.bodyPartExamined,
        dicomPatientName: row.dicomPatientName,
        dicomPatientId: row.dicomPatientId,
        hasPatientDataMismatch: row.hasPatientDataMismatch,
        seriesCount: row.seriesCount,
        instanceCount: row.instanceCount,
        totalSizeBytes: Number(row.totalSizeBytes),
        uploadedBy:
            row.uploadedById || row.uploadedByName || uploaderName
                ? {
                      id: row.uploadedById,
                      name: uploaderName?.trim() || row.uploadedByName?.trim() || DEFAULT_ACTOR_NAME,
                  }
                : null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

function mapImportToView(row: PatientTomographyImportRecord): PatientTomographyImportView {
    return {
        id: row.id,
        patientId: row.patientId,
        status: row.status,
        title: row.title,
        originalFilename: row.originalFilename,
        errorCode: row.errorCode,
        errorMessage: row.errorMessage,
        resultSummary: row.resultSummary,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        completedAt: row.completedAt,
        expiresAt: row.expiresAt,
    };
}

export class DrizzlePatientTomographiesRepository implements IPatientTomographiesRepository {
    constructor(private readonly db: DatabaseType) {}

    async listByPatient(patientId: string, page: number, limit: number): Promise<PatientTomographiesListResult> {
        if (!UUID_REGEX.test(patientId)) {
            return { tomographies: [], total: 0 };
        }

        const uploaderUsers = alias(users, 'tomography_uploader_users');
        const totalResult = await this.db
            .select({ total: count() })
            .from(patientTomographies)
            .where(eq(patientTomographies.patientId, patientId));
        const total = Number(totalResult[0]?.total ?? 0);
        if (total === 0) {
            return { tomographies: [], total: 0 };
        }

        const rows = await this.db
            .select({
                tomography: patientTomographies,
                uploaderFirstName: uploaderUsers.firstName,
                uploaderLastName: uploaderUsers.lastName,
            })
            .from(patientTomographies)
            .leftJoin(uploaderUsers, eq(patientTomographies.uploadedById, uploaderUsers.id))
            .where(eq(patientTomographies.patientId, patientId))
            .orderBy(sql`${patientTomographies.studyDate} DESC NULLS LAST`, desc(patientTomographies.createdAt), desc(patientTomographies.id))
            .limit(limit)
            .offset((page - 1) * limit);

        return {
            tomographies: rows.map((row) => {
                const liveName = [row.uploaderFirstName, row.uploaderLastName].filter(Boolean).join(' ').trim();
                return mapStudyToView(row.tomography, liveName || null);
            }),
            total,
        };
    }

    async findDetail(patientId: string, tomographyId: string): Promise<PatientTomographyDetailView | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(tomographyId)) {
            return null;
        }

        const uploaderUsers = alias(users, 'tomography_detail_uploader_users');
        const [row] = await this.db
            .select({
                tomography: patientTomographies,
                uploaderFirstName: uploaderUsers.firstName,
                uploaderLastName: uploaderUsers.lastName,
            })
            .from(patientTomographies)
            .leftJoin(uploaderUsers, eq(patientTomographies.uploadedById, uploaderUsers.id))
            .where(and(eq(patientTomographies.id, tomographyId), eq(patientTomographies.patientId, patientId)))
            .limit(1);

        if (!row) {
            return null;
        }

        const seriesRows = await this.db
            .select()
            .from(patientTomographySeries)
            .where(eq(patientTomographySeries.tomographyId, tomographyId))
            .orderBy(sql`${patientTomographySeries.seriesNumber} ASC NULLS LAST`, asc(patientTomographySeries.id));

        const seriesIds = seriesRows.map((item) => item.id);
        const instanceRows =
            seriesIds.length > 0
                ? await this.db
                      .select({
                          id: patientTomographyInstances.id,
                          seriesId: patientTomographyInstances.seriesId,
                          instanceNumber: patientTomographyInstances.instanceNumber,
                          imagePositionPatient: patientTomographyInstances.imagePositionPatient,
                      })
                      .from(patientTomographyInstances)
                      .where(inArray(patientTomographyInstances.seriesId, seriesIds))
                      .orderBy(sql`${patientTomographyInstances.instanceNumber} ASC NULLS LAST`, asc(patientTomographyInstances.id))
                : [];

        const instancesBySeries = new Map<string, PatientTomographyInstanceView[]>();
        for (const instance of instanceRows) {
            const list = instancesBySeries.get(instance.seriesId) ?? [];
            list.push({
                id: instance.id,
                instanceNumber: instance.instanceNumber,
                imagePositionPatient: instance.imagePositionPatient ?? null,
            });
            instancesBySeries.set(instance.seriesId, list);
        }

        const liveUploaderName = [row.uploaderFirstName, row.uploaderLastName].filter(Boolean).join(' ').trim() || null;
        const base = mapStudyToView(row.tomography, liveUploaderName);

        const series: PatientTomographySeriesView[] = seriesRows.map((item) => ({
            id: item.id,
            seriesInstanceUid: item.seriesInstanceUid,
            description: item.description,
            protocolName: item.protocolName,
            modality: item.modality,
            seriesNumber: item.seriesNumber,
            bodyPartExamined: item.bodyPartExamined,
            sliceThickness: item.sliceThickness,
            rows: item.rows,
            columns: item.columns,
            instanceCount: item.instanceCount,
            instances: instancesBySeries.get(item.id) ?? [],
        }));

        const { seriesCount: _seriesCount, instanceCount: _instanceCount, ...rest } = base;
        void _seriesCount;
        void _instanceCount;
        return {
            ...rest,
            series,
            annotations: Array.isArray(row.tomography.annotations) ? row.tomography.annotations : [],
        };
    }

    async findInstanceFile(patientId: string, tomographyId: string, instanceId: string): Promise<PatientTomographyInstanceFileRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(tomographyId) || !UUID_REGEX.test(instanceId)) {
            return null;
        }

        const [row] = await this.db
            .select({
                instanceId: patientTomographyInstances.id,
                tomographyId: patientTomographies.id,
                patientId: patientTomographies.patientId,
                storageDriver: patientTomographyInstances.storageDriver,
                storageKey: patientTomographyInstances.storageKey,
                sizeBytes: patientTomographyInstances.sizeBytes,
                sopInstanceUid: patientTomographyInstances.sopInstanceUid,
            })
            .from(patientTomographyInstances)
            .innerJoin(patientTomographySeries, eq(patientTomographyInstances.seriesId, patientTomographySeries.id))
            .innerJoin(patientTomographies, eq(patientTomographySeries.tomographyId, patientTomographies.id))
            .where(
                and(
                    eq(patientTomographyInstances.id, instanceId),
                    eq(patientTomographySeries.tomographyId, tomographyId),
                    eq(patientTomographies.patientId, patientId),
                ),
            )
            .limit(1);

        return row ?? null;
    }

    async findStudyForUpdate(patientId: string, tomographyId: string, tx: TransactionClient): Promise<PatientTomographyRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(tomographyId)) {
            return null;
        }
        const [row] = await tx
            .select()
            .from(patientTomographies)
            .where(and(eq(patientTomographies.id, tomographyId), eq(patientTomographies.patientId, patientId)))
            .for('update');
        return row ?? null;
    }

    async updateTitle(patientId: string, tomographyId: string, title: string, tx: TransactionClient): Promise<PatientTomographyRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(tomographyId)) {
            return null;
        }
        const [updated] = await tx
            .update(patientTomographies)
            .set({ title, updatedAt: new Date() })
            .where(and(eq(patientTomographies.id, tomographyId), eq(patientTomographies.patientId, patientId)))
            .returning();
        return updated ?? null;
    }

    async updateAnnotations(
        patientId: string,
        tomographyId: string,
        annotations: PatientTomographyAnnotation[],
        tx: TransactionClient,
    ): Promise<PatientTomographyRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(tomographyId)) {
            return null;
        }
        const [updated] = await tx
            .update(patientTomographies)
            .set({ annotations, updatedAt: new Date() })
            .where(and(eq(patientTomographies.id, tomographyId), eq(patientTomographies.patientId, patientId)))
            .returning();
        return updated ?? null;
    }

    async deleteStudy(patientId: string, tomographyId: string, tx: TransactionClient): Promise<DeleteTomographyResult | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(tomographyId)) {
            return null;
        }
        const [study] = await tx
            .select()
            .from(patientTomographies)
            .where(and(eq(patientTomographies.id, tomographyId), eq(patientTomographies.patientId, patientId)))
            .for('update');
        if (!study) {
            return null;
        }
        const storageRefs = await tx
            .select({
                storageDriver: patientTomographyInstances.storageDriver,
                storageKey: patientTomographyInstances.storageKey,
            })
            .from(patientTomographyInstances)
            .innerJoin(patientTomographySeries, eq(patientTomographyInstances.seriesId, patientTomographySeries.id))
            .where(eq(patientTomographySeries.tomographyId, tomographyId));
        await tx.delete(patientTomographies).where(eq(patientTomographies.id, tomographyId));
        return { study, storageRefs };
    }

    async createImport(data: CreateTomographyImportInput, tx?: TransactionClient): Promise<PatientTomographyImportRecord> {
        const executor = tx ?? this.db;
        const [created] = await executor
            .insert(patientTomographyImports)
            .values({
                patientId: data.patientId,
                status: 'pending_upload',
                title: data.title,
                originalFilename: data.originalFilename,
                archiveStorageDriver: data.archiveStorageDriver,
                archiveStorageKey: data.archiveStorageKey,
                archiveSizeBytes: data.archiveSizeBytes,
                requestedById: data.requestedById,
                expiresAt: data.expiresAt,
            })
            .returning();
        if (!created) {
            throw new Error('Falha ao persistir importação de tomografia.');
        }
        return created;
    }

    async findImportById(patientId: string, importId: string): Promise<PatientTomographyImportRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(importId)) {
            return null;
        }
        const [row] = await this.db
            .select()
            .from(patientTomographyImports)
            .where(and(eq(patientTomographyImports.id, importId), eq(patientTomographyImports.patientId, patientId)))
            .limit(1);
        return row ?? null;
    }

    async listImports(patientId: string, activeOnly: boolean, limit = DEFAULT_IMPORT_HISTORY_LIMIT): Promise<PatientTomographyImportView[]> {
        if (!UUID_REGEX.test(patientId)) {
            return [];
        }
        const conditions = [eq(patientTomographyImports.patientId, patientId)];
        if (activeOnly) {
            conditions.push(inArray(patientTomographyImports.status, ACTIVE_IMPORT_STATUSES));
        }
        const rows = await this.db
            .select()
            .from(patientTomographyImports)
            .where(and(...conditions))
            .orderBy(desc(patientTomographyImports.createdAt))
            .limit(limit);
        return rows.map(mapImportToView);
    }

    async updateImportArchiveSize(importId: string, sizeBytes: number): Promise<void> {
        if (!UUID_REGEX.test(importId)) {
            return;
        }
        await this.db
            .update(patientTomographyImports)
            .set({ archiveSizeBytes: sizeBytes, updatedAt: new Date() })
            .where(eq(patientTomographyImports.id, importId));
    }

    async markImportQueued(patientId: string, importId: string, actorId: string, sizeBytes: number): Promise<PatientTomographyImportRecord | null> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(importId) || !UUID_REGEX.test(actorId)) {
            return null;
        }
        const now = new Date();
        const [updated] = await this.db
            .update(patientTomographyImports)
            .set({ status: 'queued', archiveSizeBytes: sizeBytes, updatedAt: now })
            .where(
                and(
                    eq(patientTomographyImports.id, importId),
                    eq(patientTomographyImports.patientId, patientId),
                    eq(patientTomographyImports.requestedById, actorId),
                    eq(patientTomographyImports.status, 'pending_upload'),
                    sql`${patientTomographyImports.expiresAt} > ${now}`,
                ),
            )
            .returning();
        return updated ?? null;
    }

    async claimNextQueuedImport(): Promise<PatientTomographyImportRecord | null> {
        return this.db.transaction(async (tx) => {
            const [candidate] = await tx
                .select()
                .from(patientTomographyImports)
                .where(eq(patientTomographyImports.status, 'queued'))
                .orderBy(asc(patientTomographyImports.createdAt))
                .limit(1)
                .for('update', { skipLocked: true });
            if (!candidate) {
                return null;
            }
            const now = new Date();
            const [claimed] = await tx
                .update(patientTomographyImports)
                .set({ status: 'processing', processingStartedAt: now, errorCode: null, errorMessage: null, updatedAt: now })
                .where(eq(patientTomographyImports.id, candidate.id))
                .returning();
            return claimed ?? null;
        });
    }

    async markImportFailed(importId: string, errorCode: string, errorMessage: string): Promise<PatientTomographyImportRecord | null> {
        if (!UUID_REGEX.test(importId)) {
            return null;
        }
        const now = new Date();
        const [updated] = await this.db
            .update(patientTomographyImports)
            .set({
                status: 'failed',
                errorCode: errorCode.slice(0, 80),
                errorMessage: errorMessage.slice(0, 500),
                completedAt: now,
                updatedAt: now,
            })
            .where(eq(patientTomographyImports.id, importId))
            .returning();
        return updated ?? null;
    }

    async markImportCompleted(importId: string, resultSummary: Record<string, unknown>): Promise<PatientTomographyImportRecord | null> {
        if (!UUID_REGEX.test(importId)) {
            return null;
        }
        const now = new Date();
        const [updated] = await this.db
            .update(patientTomographyImports)
            .set({ status: 'completed', resultSummary, errorCode: null, errorMessage: null, completedAt: now, updatedAt: now })
            .where(eq(patientTomographyImports.id, importId))
            .returning();
        return updated ?? null;
    }

    async markImportCancelled(importId: string, errorCode: string, errorMessage: string): Promise<PatientTomographyImportRecord | null> {
        if (!UUID_REGEX.test(importId)) {
            return null;
        }
        const now = new Date();
        const [updated] = await this.db
            .update(patientTomographyImports)
            .set({
                status: 'cancelled',
                errorCode: errorCode.slice(0, 80),
                errorMessage: errorMessage.slice(0, 500),
                completedAt: now,
                updatedAt: now,
            })
            .where(eq(patientTomographyImports.id, importId))
            .returning();
        return updated ?? null;
    }

    async recoverStaleProcessing(cutoff: Date): Promise<PatientTomographyImportRecord[]> {
        const rows = await this.db
            .update(patientTomographyImports)
            .set({
                status: 'failed',
                errorCode: 'PROCESSING_INTERRUPTED',
                errorMessage: 'O processamento foi interrompido antes da conclusão.',
                completedAt: new Date(),
                updatedAt: new Date(),
            })
            .where(and(eq(patientTomographyImports.status, 'processing'), lt(patientTomographyImports.processingStartedAt, cutoff)))
            .returning();
        return rows;
    }

    async listExpiredPendingImports(now: Date, limit: number): Promise<PatientTomographyImportRecord[]> {
        return this.db
            .select()
            .from(patientTomographyImports)
            .where(and(eq(patientTomographyImports.status, 'pending_upload'), lt(patientTomographyImports.expiresAt, now)))
            .orderBy(asc(patientTomographyImports.createdAt))
            .limit(limit);
    }

    async claimExpiredPendingImports(now: Date, limit: number): Promise<PatientTomographyImportRecord[]> {
        return this.db.transaction(async (tx) => {
            const candidates = await tx
                .select({ id: patientTomographyImports.id })
                .from(patientTomographyImports)
                .where(and(eq(patientTomographyImports.status, 'pending_upload'), lt(patientTomographyImports.expiresAt, now)))
                .orderBy(asc(patientTomographyImports.createdAt))
                .limit(limit)
                .for('update', { skipLocked: true });
            if (candidates.length === 0) {
                return [];
            }
            const ids = candidates.map((row) => row.id);
            return tx
                .update(patientTomographyImports)
                .set({
                    status: 'cancelled',
                    errorCode: 'IMPORT_EXPIRED',
                    errorMessage: 'O prazo para envio da importação expirou.',
                    completedAt: now,
                    updatedAt: now,
                })
                .where(and(inArray(patientTomographyImports.id, ids), eq(patientTomographyImports.status, 'pending_upload')))
                .returning();
        });
    }

    async addImportArtifact(importId: string, storageDriver: TomographyStorageDriver, storageKey: string, sizeBytes: number): Promise<void> {
        await this.db.insert(patientTomographyImportArtifacts).values({
            importId,
            storageDriver,
            storageKey,
            sizeBytes,
        });
    }

    async listImportArtifacts(importId: string): Promise<PatientTomographyImportArtifactRecord[]> {
        if (!UUID_REGEX.test(importId)) {
            return [];
        }
        return this.db.select().from(patientTomographyImportArtifacts).where(eq(patientTomographyImportArtifacts.importId, importId));
    }

    async deleteImportArtifacts(importId: string): Promise<void> {
        if (!UUID_REGEX.test(importId)) {
            return;
        }
        await this.db.delete(patientTomographyImportArtifacts).where(eq(patientTomographyImportArtifacts.importId, importId));
    }

    async persistImportedStudies(
        patientId: string,
        uploaderId: string | null,
        uploaderName: string,
        studies: ParsedTomographyStudyInput[],
    ): Promise<PersistImportedStudiesResult> {
        return this.db.transaction(async (tx) => {
            const studyIds: string[] = [];
            const referencedStorageKeys = new Set<string>();
            let totalSeries = 0;
            let totalInstances = 0;
            let skippedDuplicateInstances = 0;

            const sortedStudies = [...studies].sort((a, b) => a.studyInstanceUid.localeCompare(b.studyInstanceUid));

            for (const study of sortedStudies) {
                const now = new Date();
                const [studyRecord] = await tx
                    .insert(patientTomographies)
                    .values({
                        patientId,
                        studyInstanceUid: study.studyInstanceUid,
                        title: study.title,
                        description: study.description,
                        modality: study.modality,
                        studyDate: study.studyDate,
                        bodyPartExamined: study.bodyPartExamined,
                        dicomPatientName: study.dicomPatientName,
                        dicomPatientId: study.dicomPatientId,
                        hasPatientDataMismatch: study.hasPatientDataMismatch,
                        uploadedById: uploaderId,
                        uploadedByName: uploaderName,
                        createdAt: now,
                        updatedAt: now,
                    })
                    .onConflictDoUpdate({
                        target: [patientTomographies.patientId, patientTomographies.studyInstanceUid],
                        set: {
                            description: sql`COALESCE(EXCLUDED.description, ${patientTomographies.description})`,
                            modality: sql`COALESCE(EXCLUDED.modality, ${patientTomographies.modality})`,
                            studyDate: sql`COALESCE(EXCLUDED.study_date, ${patientTomographies.studyDate})`,
                            bodyPartExamined: sql`COALESCE(EXCLUDED.body_part_examined, ${patientTomographies.bodyPartExamined})`,
                            dicomPatientName: sql`COALESCE(EXCLUDED.dicom_patient_name, ${patientTomographies.dicomPatientName})`,
                            dicomPatientId: sql`COALESCE(EXCLUDED.dicom_patient_id, ${patientTomographies.dicomPatientId})`,
                            hasPatientDataMismatch: sql`${patientTomographies.hasPatientDataMismatch} OR EXCLUDED.has_patient_data_mismatch`,
                            updatedAt: now,
                        },
                    })
                    .returning();
                if (!studyRecord) {
                    throw new Error('Falha ao persistir tomografia.');
                }
                studyIds.push(studyRecord.id);

                const sortedSeries = [...study.series].sort((a, b) => a.seriesInstanceUid.localeCompare(b.seriesInstanceUid));
                for (const series of sortedSeries) {
                    totalSeries += 1;
                    const [seriesRecord] = await tx
                        .insert(patientTomographySeries)
                        .values({
                            tomographyId: studyRecord.id,
                            seriesInstanceUid: series.seriesInstanceUid,
                            description: series.description,
                            protocolName: series.protocolName,
                            modality: series.modality,
                            seriesNumber: series.seriesNumber,
                            bodyPartExamined: series.bodyPartExamined,
                            sliceThickness: series.sliceThickness,
                            rows: series.rows,
                            columns: series.columns,
                        })
                        .onConflictDoUpdate({
                            target: [patientTomographySeries.tomographyId, patientTomographySeries.seriesInstanceUid],
                            set: {
                                description: sql`COALESCE(EXCLUDED.description, ${patientTomographySeries.description})`,
                                protocolName: sql`COALESCE(EXCLUDED.protocol_name, ${patientTomographySeries.protocolName})`,
                                modality: sql`COALESCE(EXCLUDED.modality, ${patientTomographySeries.modality})`,
                                seriesNumber: sql`COALESCE(EXCLUDED.series_number, ${patientTomographySeries.seriesNumber})`,
                                bodyPartExamined: sql`COALESCE(EXCLUDED.body_part_examined, ${patientTomographySeries.bodyPartExamined})`,
                                sliceThickness: sql`COALESCE(EXCLUDED.slice_thickness, ${patientTomographySeries.sliceThickness})`,
                                rows: sql`COALESCE(EXCLUDED.rows, ${patientTomographySeries.rows})`,
                                columns: sql`COALESCE(EXCLUDED.columns, ${patientTomographySeries.columns})`,
                            },
                        })
                        .returning();
                    if (!seriesRecord) {
                        throw new Error('Falha ao persistir série da tomografia.');
                    }

                    let insertedForSeries = 0;
                    const BATCH_SIZE = 500;
                    for (let i = 0; i < series.instances.length; i += BATCH_SIZE) {
                        const chunk = series.instances.slice(i, i + BATCH_SIZE);
                        const insertedRows = await tx
                            .insert(patientTomographyInstances)
                            .values(
                                chunk.map((instance) => ({
                                    seriesId: seriesRecord.id,
                                    sopInstanceUid: instance.sopInstanceUid,
                                    instanceNumber: instance.instanceNumber,
                                    imagePositionPatient: instance.imagePositionPatient,
                                    storageDriver: instance.storageDriver,
                                    storageKey: instance.storageKey,
                                    sizeBytes: instance.sizeBytes,
                                })),
                            )
                            .onConflictDoNothing()
                            .returning({ id: patientTomographyInstances.id, storageKey: patientTomographyInstances.storageKey });
                        for (const row of insertedRows) {
                            referencedStorageKeys.add(row.storageKey);
                        }
                        insertedForSeries += insertedRows.length;
                        totalInstances += insertedRows.length;
                        skippedDuplicateInstances += chunk.length - insertedRows.length;
                    }
                    void insertedForSeries;

                    const [seriesStats] = await tx
                        .select({
                            instanceCount: count(),
                            sizeBytes: sql<number>`COALESCE(SUM(${patientTomographyInstances.sizeBytes}), 0)::bigint`,
                        })
                        .from(patientTomographyInstances)
                        .where(eq(patientTomographyInstances.seriesId, seriesRecord.id));
                    await tx
                        .update(patientTomographySeries)
                        .set({ instanceCount: Number(seriesStats?.instanceCount ?? 0) })
                        .where(eq(patientTomographySeries.id, seriesRecord.id));
                }

                const [studyStats] = await tx
                    .select({
                        seriesCount: count(patientTomographySeries.id),
                        instanceCount: sql<number>`COALESCE(SUM(${patientTomographySeries.instanceCount}), 0)::int`,
                    })
                    .from(patientTomographySeries)
                    .where(eq(patientTomographySeries.tomographyId, studyRecord.id));

                const [sizeStats] = await tx
                    .select({
                        totalSizeBytes: sql<number>`COALESCE(SUM(${patientTomographyInstances.sizeBytes}), 0)::bigint`,
                    })
                    .from(patientTomographyInstances)
                    .innerJoin(patientTomographySeries, eq(patientTomographyInstances.seriesId, patientTomographySeries.id))
                    .where(eq(patientTomographySeries.tomographyId, studyRecord.id));

                await tx
                    .update(patientTomographies)
                    .set({
                        seriesCount: Number(studyStats?.seriesCount ?? 0),
                        instanceCount: Number(studyStats?.instanceCount ?? 0),
                        totalSizeBytes: Number(sizeStats?.totalSizeBytes ?? 0),
                        updatedAt: new Date(),
                    })
                    .where(eq(patientTomographies.id, studyRecord.id));
            }

            return {
                studyIds,
                referencedStorageKeys,
                seriesCount: totalSeries,
                instanceCount: totalInstances,
                skippedDuplicateInstances,
            };
        });
    }

    async findStudyStorageRefs(patientId: string, studyIds: string[]): Promise<Array<{ storageDriver: TomographyStorageDriver; storageKey: string }>> {
        if (!UUID_REGEX.test(patientId) || studyIds.length === 0) {
            return [];
        }
        return this.db
            .select({
                storageDriver: patientTomographyInstances.storageDriver,
                storageKey: patientTomographyInstances.storageKey,
            })
            .from(patientTomographyInstances)
            .innerJoin(patientTomographySeries, eq(patientTomographyInstances.seriesId, patientTomographySeries.id))
            .innerJoin(patientTomographies, eq(patientTomographySeries.tomographyId, patientTomographies.id))
            .where(and(eq(patientTomographies.patientId, patientId), inArray(patientTomographies.id, studyIds)));
    }

    async findImportStorageRefsByPatient(patientId: string, tx?: TransactionClient): Promise<Array<{ storageDriver: TomographyStorageDriver; storageKey: string }>> {
        if (!UUID_REGEX.test(patientId)) {
            return [];
        }
        const executor = tx ?? this.db;
        const archiveRows = await executor
            .select({
                storageDriver: patientTomographyImports.archiveStorageDriver,
                storageKey: patientTomographyImports.archiveStorageKey,
            })
            .from(patientTomographyImports)
            .where(
                and(
                    eq(patientTomographyImports.patientId, patientId),
                    isNotNull(patientTomographyImports.archiveStorageDriver),
                    isNotNull(patientTomographyImports.archiveStorageKey),
                ),
            );
        const artifactRows = await executor
            .select({
                storageDriver: patientTomographyImportArtifacts.storageDriver,
                storageKey: patientTomographyImportArtifacts.storageKey,
            })
            .from(patientTomographyImportArtifacts)
            .innerJoin(patientTomographyImports, eq(patientTomographyImportArtifacts.importId, patientTomographyImports.id))
            .where(eq(patientTomographyImports.patientId, patientId));

        const deduped = new Map<string, { storageDriver: TomographyStorageDriver; storageKey: string }>();
        for (const row of archiveRows) {
            if (row.storageDriver && row.storageKey) {
                deduped.set(`${row.storageDriver}:${row.storageKey}`, {
                    storageDriver: row.storageDriver,
                    storageKey: row.storageKey,
                });
            }
        }
        for (const row of artifactRows) {
            deduped.set(`${row.storageDriver}:${row.storageKey}`, {
                storageDriver: row.storageDriver,
                storageKey: row.storageKey,
            });
        }
        return Array.from(deduped.values());
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
