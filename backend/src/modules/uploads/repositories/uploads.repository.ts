import type { DatabaseType, TransactionClient } from '@/database';
import { uploads } from '@/database/schemas/uploads.schema';
import { and, asc, eq, gt, inArray, isNull, lte } from 'drizzle-orm';
import type { UploadPurpose, UploadStorageDriver } from '../policies/uploads.policies';
import type { ClaimUploadParams, ReleaseUploadParams, UploadRecord, UploadStorageRef } from '../types/uploads.types';

type DatabaseExecutor = DatabaseType | TransactionClient;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STORAGE_REF_SELECTION = {
    id: uploads.id,
    storageDriver: uploads.storageDriver,
    storageKey: uploads.storageKey,
};

export interface CreateUploadRecordInput {
    purpose: UploadPurpose;
    storageDriver: UploadStorageDriver;
    storageKey: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    uploadedById: string;
    expiresAt: Date;
}

export interface MarkUploadReadyParams {
    uploadId: string;
    actorId: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    expiresAt: Date;
    now?: Date;
}

export interface MarkPendingUploadDeletedParams {
    uploadId: string;
    actorId: string;
    now?: Date;
}

export interface CreateStoredUploadRecordInput {
    purpose: UploadPurpose;
    storageDriver: UploadStorageDriver;
    storageKey: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    uploadedById: string | null;
    ownerEntityType: 'patient';
    ownerEntityId: string;
    claimedAt: Date;
}

export interface IUploadsRepository {
    create(input: CreateUploadRecordInput, tx?: TransactionClient): Promise<UploadRecord>;
    createStored(input: CreateStoredUploadRecordInput, tx?: TransactionClient): Promise<UploadRecord>;
    findById(id: string, tx?: TransactionClient): Promise<UploadRecord | null>;
    markReady(params: MarkUploadReadyParams, tx?: TransactionClient): Promise<UploadRecord | null>;
    markPendingDeleted(params: MarkPendingUploadDeletedParams, tx?: TransactionClient): Promise<UploadStorageRef | null>;
    claim(params: ClaimUploadParams, tx?: TransactionClient): Promise<UploadRecord | null>;
    release(params: ReleaseUploadParams, tx?: TransactionClient): Promise<UploadStorageRef | null>;
    markExpiredAsDeleted(now: Date, limit: number, tx?: TransactionClient): Promise<UploadStorageRef[]>;
    findDeletedForPurge(deletedBefore: Date, limit: number, tx?: TransactionClient): Promise<UploadStorageRef[]>;
    deletePurgedById(id: string, tx?: TransactionClient): Promise<boolean>;
}

export class DrizzleUploadsRepository implements IUploadsRepository {
    constructor(private readonly db: DatabaseType) {}

    private getExecutor(tx?: TransactionClient): DatabaseExecutor {
        return tx ?? this.db;
    }

    async create(input: CreateUploadRecordInput, tx?: TransactionClient): Promise<UploadRecord> {
        const executor = this.getExecutor(tx);

        const [created] = await executor
            .insert(uploads)
            .values({
                purpose: input.purpose,
                status: 'pending',
                storageDriver: input.storageDriver,
                storageKey: input.storageKey,
                originalFilename: input.originalFilename,
                mimeType: input.mimeType,
                sizeBytes: input.sizeBytes,
                uploadedById: input.uploadedById,
                expiresAt: input.expiresAt,
            })
            .returning();

        if (!created) {
            throw new Error('Falha ao persistir registro de upload.');
        }

        return created;
    }

    async createStored(input: CreateStoredUploadRecordInput, tx?: TransactionClient): Promise<UploadRecord> {
        const executor = this.getExecutor(tx);
        const [created] = await executor
            .insert(uploads)
            .values({
                purpose: input.purpose,
                status: 'claimed',
                storageDriver: input.storageDriver,
                storageKey: input.storageKey,
                originalFilename: input.originalFilename,
                mimeType: input.mimeType,
                sizeBytes: input.sizeBytes,
                sha256: input.sha256,
                uploadedById: input.uploadedById,
                ownerEntityType: input.ownerEntityType,
                ownerEntityId: input.ownerEntityId,
                claimedAt: input.claimedAt,
                expiresAt: null,
            })
            .returning();
        if (!created) {
            throw new Error('Falha ao persistir arquivo gerado.');
        }
        return created;
    }

    async findById(id: string, tx?: TransactionClient): Promise<UploadRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }

        const executor = this.getExecutor(tx);

        const [record] = await executor.select().from(uploads).where(eq(uploads.id, id)).limit(1);

        return record ?? null;
    }

    async markReady(params: MarkUploadReadyParams, tx?: TransactionClient): Promise<UploadRecord | null> {
        if (!UUID_REGEX.test(params.uploadId) || !UUID_REGEX.test(params.actorId)) {
            return null;
        }

        const executor = this.getExecutor(tx);
        const now = params.now ?? new Date();

        const [updated] = await executor
            .update(uploads)
            .set({
                status: 'ready',
                storageKey: params.storageKey,
                mimeType: params.mimeType,
                sizeBytes: params.sizeBytes,
                sha256: params.sha256,
                expiresAt: params.expiresAt,
                updatedAt: now,
            })
            .where(
                and(
                    eq(uploads.id, params.uploadId),
                    eq(uploads.uploadedById, params.actorId),
                    eq(uploads.status, 'pending'),
                    isNull(uploads.deletedAt),
                    gt(uploads.expiresAt, now),
                ),
            )
            .returning();

        return updated ?? null;
    }

    async markPendingDeleted(params: MarkPendingUploadDeletedParams, tx?: TransactionClient): Promise<UploadStorageRef | null> {
        if (!UUID_REGEX.test(params.uploadId) || !UUID_REGEX.test(params.actorId)) {
            return null;
        }

        const executor = this.getExecutor(tx);
        const now = params.now ?? new Date();

        const [updated] = await executor
            .update(uploads)
            .set({
                status: 'deleted',
                deletedAt: now,
                expiresAt: null,
                updatedAt: now,
            })
            .where(and(eq(uploads.id, params.uploadId), eq(uploads.uploadedById, params.actorId), eq(uploads.status, 'pending'), isNull(uploads.deletedAt)))
            .returning(STORAGE_REF_SELECTION);

        return updated ?? null;
    }

    async claim(params: ClaimUploadParams, tx?: TransactionClient): Promise<UploadRecord | null> {
        if (!UUID_REGEX.test(params.uploadId) || !UUID_REGEX.test(params.actorId) || !UUID_REGEX.test(params.ownerEntityId)) {
            return null;
        }

        const executor = this.getExecutor(tx);
        const now = new Date();

        const [updated] = await executor
            .update(uploads)
            .set({
                status: 'claimed',
                ownerEntityType: params.ownerEntityType,
                ownerEntityId: params.ownerEntityId,
                claimedAt: now,
                expiresAt: null,
                updatedAt: now,
            })
            .where(
                and(
                    eq(uploads.id, params.uploadId),
                    eq(uploads.uploadedById, params.actorId),
                    eq(uploads.purpose, params.expectedPurpose),
                    eq(uploads.status, 'ready'),
                    isNull(uploads.deletedAt),
                    gt(uploads.expiresAt, now),
                ),
            )
            .returning();

        return updated ?? null;
    }

    async release(params: ReleaseUploadParams, tx?: TransactionClient): Promise<UploadStorageRef | null> {
        if (!UUID_REGEX.test(params.uploadId) || !UUID_REGEX.test(params.expectedOwnerEntityId)) {
            return null;
        }

        const executor = this.getExecutor(tx);
        const now = new Date();

        const [updated] = await executor
            .update(uploads)
            .set({
                status: 'deleted',
                deletedAt: now,
                expiresAt: null,
                updatedAt: now,
            })
            .where(
                and(
                    eq(uploads.id, params.uploadId),
                    eq(uploads.status, 'claimed'),
                    eq(uploads.ownerEntityType, params.expectedOwnerEntityType),
                    eq(uploads.ownerEntityId, params.expectedOwnerEntityId),
                    isNull(uploads.deletedAt),
                ),
            )
            .returning(STORAGE_REF_SELECTION);

        return updated ?? null;
    }

    async markExpiredAsDeleted(now: Date, limit: number, tx?: TransactionClient): Promise<UploadStorageRef[]> {
        if (!Number.isSafeInteger(limit) || limit <= 0) {
            throw new Error('Limite do lote de expiração inválido.');
        }

        const executor = this.getExecutor(tx);

        const expiredRows = await executor
            .select({ id: uploads.id })
            .from(uploads)
            .where(and(inArray(uploads.status, ['pending', 'ready']), lte(uploads.expiresAt, now)))
            .orderBy(asc(uploads.expiresAt))
            .limit(limit);

        if (expiredRows.length === 0) {
            return [];
        }

        const expiredIds = expiredRows.map((row) => row.id);

        return executor
            .update(uploads)
            .set({
                status: 'deleted',
                deletedAt: now,
                expiresAt: null,
                updatedAt: now,
            })
            .where(and(inArray(uploads.id, expiredIds), inArray(uploads.status, ['pending', 'ready']), lte(uploads.expiresAt, now)))
            .returning(STORAGE_REF_SELECTION);
    }

    async findDeletedForPurge(deletedBefore: Date, limit: number, tx?: TransactionClient): Promise<UploadStorageRef[]> {
        if (!Number.isSafeInteger(limit) || limit <= 0) {
            throw new Error('Limite do lote de limpeza inválido.');
        }

        const executor = this.getExecutor(tx);

        return executor
            .select(STORAGE_REF_SELECTION)
            .from(uploads)
            .where(and(eq(uploads.status, 'deleted'), lte(uploads.deletedAt, deletedBefore)))
            .orderBy(asc(uploads.deletedAt))
            .limit(limit);
    }

    async deletePurgedById(id: string, tx?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(id)) {
            return false;
        }

        const executor = this.getExecutor(tx);

        const [deleted] = await executor
            .delete(uploads)
            .where(and(eq(uploads.id, id), eq(uploads.status, 'deleted')))
            .returning({ id: uploads.id });

        return Boolean(deleted);
    }
}
