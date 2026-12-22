import type { UploadTarget } from '@/common/infra/providers/storage/storage.provider';
import type { uploads } from '@/database/schemas/uploads.schema';
import type { Readable } from 'node:stream';
import type { UploadOwnerEntityType, UploadPurpose, UploadStatus } from '../policies/uploads.policies';

export type UploadRecord = typeof uploads.$inferSelect;
export type NewUploadRecord = typeof uploads.$inferInsert;

export type UploadStorageRef = Pick<UploadRecord, 'id' | 'storageDriver' | 'storageKey'>;

export interface UploadSummaryDTO {
    id: string;
    purpose: UploadPurpose;
    status: UploadStatus;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    contentUrl: string;
    expiresAt: Date | null;
    claimedAt: Date | null;
    createdAt: Date;
}

export interface InitUploadInput {
    purpose: UploadPurpose;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    actorId: string;
}

export interface InitUploadResult {
    upload: UploadSummaryDTO;
    target: UploadTarget;
}

export interface StoreGeneratedFileInput {
    purpose: UploadPurpose;
    patientId: string;
    actorId: string | null;
    originalFilename: string;
    mimeType: string;
    buffer: Buffer;
}

export interface PutLocalUploadContentInput {
    uploadId: string;
    actorId: string;
    contentType: string;
    body: Buffer;
}

export interface CompleteUploadInput {
    uploadId: string;
    actorId: string;
}

export interface GetUploadContentInput {
    uploadId: string;
    actorId: string;
    isEmailConfirmed?: boolean;
}

export interface UploadContentResult {
    stream: Readable;
    mimeType: string;
    sizeBytes: number | null;
    originalFilename: string;
}

export interface ClaimUploadParams {
    uploadId: string;
    actorId: string;
    expectedPurpose: UploadPurpose;
    ownerEntityType: UploadOwnerEntityType;
    ownerEntityId: string;
}

export interface ReleaseUploadParams {
    uploadId: string;
    expectedOwnerEntityType: UploadOwnerEntityType;
    expectedOwnerEntityId: string;
}

export interface UploadReadAuthorizerContext {
    upload: UploadRecord;
    actorId: string;
}

export type UploadReadAuthorizer = (context: UploadReadAuthorizerContext) => Promise<void>;

export type UploadReadAuthorizerRegistry = Readonly<Record<UploadPurpose, UploadReadAuthorizer>>;
