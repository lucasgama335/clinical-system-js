import type { TransactionClient } from '@/database';
import type {
    documentSignatureMethod,
    documentSignatureRequests,
    documentSignatureSignerRole,
    documentSignatureSignerStatus,
    documentSignatureSigners,
    documentSignatureStatus,
    documentSignatureTargetType,
    documentSignatureWebhookEvents,
} from '@/database/schema';
import type { UploadStorageRef } from '@/modules/uploads/types/uploads.types';

export type DocumentSignatureTargetType = (typeof documentSignatureTargetType.enumValues)[number];
export type DocumentSignatureMethod = (typeof documentSignatureMethod.enumValues)[number];
export type DocumentSignatureStatus = (typeof documentSignatureStatus.enumValues)[number];
export type DocumentSignatureSignerRole = (typeof documentSignatureSignerRole.enumValues)[number];
export type DocumentSignatureSignerStatus = (typeof documentSignatureSignerStatus.enumValues)[number];

export type DocumentSignatureRequestRecord = typeof documentSignatureRequests.$inferSelect;
export type NewDocumentSignatureRequestRecord = typeof documentSignatureRequests.$inferInsert;
export type DocumentSignatureSignerRecord = typeof documentSignatureSigners.$inferSelect;
export type NewDocumentSignatureSignerRecord = typeof documentSignatureSigners.$inferInsert;
export type DocumentSignatureWebhookEventRecord = typeof documentSignatureWebhookEvents.$inferSelect;

export interface DocumentSignatureRequestWithSigners {
    request: DocumentSignatureRequestRecord;
    signers: DocumentSignatureSignerRecord[];
}

export interface DocumentSignatureSignerDTO {
    id: string;
    role: DocumentSignatureSignerRole;
    name: string;
    phoneLast4: string | null;
    status: DocumentSignatureSignerStatus;
    signatureUrl: string | null;
    waMeUrl: string | null;
    sentAt: Date | null;
    viewedAt: Date | null;
    signedAt: Date | null;
    rejectedAt: Date | null;
    rejectionReason: string | null;
}

export interface DocumentSignatureFilesDTO {
    originalUrl: string | null;
    signedUrl: string | null;
    certificateUrl: string | null;
}

export interface DocumentSignatureSummaryDTO {
    id: string;
    targetType: DocumentSignatureTargetType;
    targetId: string;
    documentType: string;
    method: DocumentSignatureMethod;
    status: DocumentSignatureStatus;
    title: string;
    originalFilename: string;
    autentiqueSandbox: boolean;
    whatsappDeliveryMode: 'system' | 'wa_me';
    signedAt: Date | null;
    lastError: string | null;
    createdAt: Date;
    updatedAt: Date;
    files: DocumentSignatureFilesDTO;
    signers: DocumentSignatureSignerDTO[];
}

export interface CreateSignatureRequestPersistenceInput {
    patientId: string;
    targetType: DocumentSignatureTargetType;
    clinicalEvolutionId: string | null;
    patientDocumentId: string | null;
    budgetContractId?: string | null;
    documentType: string;
    method: DocumentSignatureMethod;
    status: DocumentSignatureStatus;
    title: string;
    originalFilename: string;
    autentiqueSandbox: boolean;
    signedFileUploadId?: string | null;
    signedAt?: Date | null;
    createdById: string;
}

export interface CreateSignatureSignerPersistenceInput {
    role: DocumentSignatureSignerRole;
    name: string;
    phone: string | null;
    phoneLast4: string | null;
    professionalUserId: string | null;
}

export interface CreateWebhookEventInput {
    eventId: string;
    eventType: string;
    autentiqueDocumentId: string | null;
    requestId: string | null;
    payload: Record<string, unknown>;
}

export interface DocumentSignatureSummaryProvider {
    getLatestSummary(patientId: string, targetType: DocumentSignatureTargetType, targetId: string): Promise<DocumentSignatureSummaryDTO | null>;
    getLatestSummaries(patientId: string, targetType: DocumentSignatureTargetType, targetIds: readonly string[]): Promise<Map<string, DocumentSignatureSummaryDTO>>;
}

export interface DocumentSignatureDeleteOptions {
    allowSigned?: boolean;
    actorId?: string;
}

export interface DocumentSignatureDeleteGuard {
    assertCanUpdateTarget?(
        patientId: string,
        targetType: DocumentSignatureTargetType,
        targetId: string,
        tx?: TransactionClient,
    ): Promise<void>;
    assertCanDeleteTarget(
        patientId: string,
        targetType: DocumentSignatureTargetType,
        targetId: string,
        options?: DocumentSignatureDeleteOptions,
        tx?: TransactionClient,
    ): Promise<{ autentiqueDocumentIdToDelete: string | null } | void>;
    deleteExternalDocumentBestEffort?(autentiqueDocumentId: string | null): Promise<void>;
    releaseUploadsForDeletedTarget(
        patientId: string,
        targetType: DocumentSignatureTargetType,
        targetId: string,
        tx: TransactionClient,
    ): Promise<UploadStorageRef[]>;
    deleteReleasedUploads(refs: readonly UploadStorageRef[]): Promise<void>;
}

export interface AutentiqueSignaturePayload {
    publicId: string;
    name: string | null;
    email: string | null;
    shortLink: string | null;
    signedAt: Date | null;
    rejectedAt: Date | null;
    viewedAt: Date | null;
    rejectionReason: string | null;
}

export interface AutentiqueDocumentPayload {
    id: string;
    name: string;
    sandbox: boolean;
    files: {
        original: string | null;
        signed: string | null;
        certified: string | null;
        pades: string | null;
    };
    signatures: AutentiqueSignaturePayload[];
}
