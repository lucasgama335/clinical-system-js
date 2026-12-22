import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import type {
    CreateStoredUploadRecordInput,
    CreateUploadRecordInput,
    IUploadsRepository,
    MarkPendingUploadDeletedParams,
    MarkUploadReadyParams,
} from '../../repositories/uploads.repository';
import type { ClaimUploadParams, ReleaseUploadParams, UploadRecord, UploadStorageRef } from '../../types/uploads.types';

export class InMemoryUploadsRepository implements IUploadsRepository {
    public items: UploadRecord[] = [];

    async create(input: CreateUploadRecordInput, _tx?: TransactionClient): Promise<UploadRecord> {
        const now = new Date();
        const record: UploadRecord = {
            id: crypto.randomUUID(),
            purpose: input.purpose,
            status: 'pending',
            storageDriver: input.storageDriver,
            storageKey: input.storageKey,
            originalFilename: input.originalFilename,
            mimeType: input.mimeType,
            sizeBytes: input.sizeBytes,
            sha256: null,
            uploadedById: input.uploadedById,
            ownerEntityType: null,
            ownerEntityId: null,
            expiresAt: input.expiresAt,
            claimedAt: null,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
        };

        this.items.push(record);
        return { ...record };
    }

    async createStored(input: CreateStoredUploadRecordInput, _tx?: TransactionClient): Promise<UploadRecord> {
        const now = new Date();
        const record: UploadRecord = {
            id: crypto.randomUUID(),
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
            expiresAt: null,
            claimedAt: input.claimedAt,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
        };
        this.items.push(record);
        return { ...record };
    }

    async findById(id: string, _tx?: TransactionClient): Promise<UploadRecord | null> {
        const found = this.items.find((item) => item.id === id);
        return found ? { ...found } : null;
    }

    async markReady(params: MarkUploadReadyParams, _tx?: TransactionClient): Promise<UploadRecord | null> {
        const index = this.items.findIndex(
            (item) =>
                item.id === params.uploadId &&
                item.uploadedById === params.actorId &&
                item.status === 'pending' &&
                item.deletedAt === null &&
                item.expiresAt !== null &&
                item.expiresAt.getTime() > (params.now ?? new Date()).getTime(),
        );

        if (index === -1) {
            return null;
        }

        const now = params.now ?? new Date();
        const updated: UploadRecord = {
            ...this.items[index],
            status: 'ready',
            storageKey: params.storageKey,
            mimeType: params.mimeType,
            sizeBytes: params.sizeBytes,
            sha256: params.sha256,
            expiresAt: params.expiresAt,
            updatedAt: now,
        };
        this.items[index] = updated;
        return { ...updated };
    }

    async markPendingDeleted(params: MarkPendingUploadDeletedParams, _tx?: TransactionClient): Promise<UploadStorageRef | null> {
        const index = this.items.findIndex((item) => item.id === params.uploadId && item.uploadedById === params.actorId && item.status === 'pending' && item.deletedAt === null);

        if (index === -1) {
            return null;
        }

        const now = params.now ?? new Date();
        const updated: UploadRecord = {
            ...this.items[index],
            status: 'deleted',
            deletedAt: now,
            expiresAt: null,
            updatedAt: now,
        };
        this.items[index] = updated;
        return { id: updated.id, storageDriver: updated.storageDriver, storageKey: updated.storageKey };
    }

    async claim(params: ClaimUploadParams, _tx?: TransactionClient): Promise<UploadRecord | null> {
        const now = new Date();
        const index = this.items.findIndex(
            (item) =>
                item.id === params.uploadId &&
                item.uploadedById === params.actorId &&
                item.purpose === params.expectedPurpose &&
                item.status === 'ready' &&
                item.deletedAt === null &&
                item.expiresAt !== null &&
                item.expiresAt.getTime() > now.getTime(),
        );

        if (index === -1) {
            return null;
        }

        const updated: UploadRecord = {
            ...this.items[index],
            status: 'claimed',
            ownerEntityType: params.ownerEntityType,
            ownerEntityId: params.ownerEntityId,
            claimedAt: now,
            expiresAt: null,
            updatedAt: now,
        };
        this.items[index] = updated;
        return { ...updated };
    }

    async release(params: ReleaseUploadParams, _tx?: TransactionClient): Promise<UploadStorageRef | null> {
        const now = new Date();
        const index = this.items.findIndex(
            (item) =>
                item.id === params.uploadId &&
                item.status === 'claimed' &&
                item.ownerEntityType === params.expectedOwnerEntityType &&
                item.ownerEntityId === params.expectedOwnerEntityId &&
                item.deletedAt === null,
        );

        if (index === -1) {
            return null;
        }

        const updated: UploadRecord = {
            ...this.items[index],
            status: 'deleted',
            deletedAt: now,
            expiresAt: null,
            updatedAt: now,
        };
        this.items[index] = updated;
        return { id: updated.id, storageDriver: updated.storageDriver, storageKey: updated.storageKey };
    }

    async markExpiredAsDeleted(now: Date, limit: number, _tx?: TransactionClient): Promise<UploadStorageRef[]> {
        if (!Number.isSafeInteger(limit) || limit <= 0) {
            throw new Error('Limite do lote de expiração inválido.');
        }

        const expired = this.items
            .filter((item) => (item.status === 'pending' || item.status === 'ready') && item.expiresAt !== null && item.expiresAt.getTime() <= now.getTime())
            .sort((a, b) => (a.expiresAt?.getTime() ?? 0) - (b.expiresAt?.getTime() ?? 0))
            .slice(0, limit);

        return expired.map((item) => {
            item.status = 'deleted';
            item.deletedAt = now;
            item.expiresAt = null;
            item.updatedAt = now;
            return { id: item.id, storageDriver: item.storageDriver, storageKey: item.storageKey };
        });
    }

    async findDeletedForPurge(deletedBefore: Date, limit: number, _tx?: TransactionClient): Promise<UploadStorageRef[]> {
        if (!Number.isSafeInteger(limit) || limit <= 0) {
            throw new Error('Limite do lote de limpeza inválido.');
        }

        return this.items
            .filter((item) => item.status === 'deleted' && item.deletedAt !== null && item.deletedAt.getTime() <= deletedBefore.getTime())
            .sort((a, b) => (a.deletedAt?.getTime() ?? 0) - (b.deletedAt?.getTime() ?? 0))
            .slice(0, limit)
            .map((item) => ({ id: item.id, storageDriver: item.storageDriver, storageKey: item.storageKey }));
    }

    async deletePurgedById(id: string, _tx?: TransactionClient): Promise<boolean> {
        const index = this.items.findIndex((item) => item.id === id && item.status === 'deleted');
        if (index === -1) {
            return false;
        }

        this.items.splice(index, 1);
        return true;
    }
}
