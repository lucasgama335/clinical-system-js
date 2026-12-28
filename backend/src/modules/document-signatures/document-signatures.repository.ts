import { DatabaseType, TransactionClient } from '@/database';
import { documentSignatureRequests, documentSignatureSigners, documentSignatureWebhookEvents } from '@/database/schema';
import { and, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import type {
    CreateSignatureRequestPersistenceInput,
    CreateSignatureSignerPersistenceInput,
    CreateWebhookEventInput,
    DocumentSignatureRequestRecord,
    DocumentSignatureRequestWithSigners,
    DocumentSignatureSignerRecord,
    DocumentSignatureStatus,
    DocumentSignatureTargetType,
    DocumentSignatureWebhookEventRecord,
} from './document-signatures.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACTIVE_STATUSES: DocumentSignatureStatus[] = ['creating', 'pending', 'partially_signed'];
const BLOCKING_STATUSES: DocumentSignatureStatus[] = ['creating', 'pending', 'partially_signed', 'signed'];

export interface UpdateSignatureRequestPatch {
    status?: DocumentSignatureStatus;
    autentiqueDocumentId?: string | null;
    originalPdfUploadId?: string | null;
    signedFileUploadId?: string | null;
    certificateFileUploadId?: string | null;
    signedAt?: Date | null;
    lastError?: string | null;
}

export interface UpdateSignatureSignerPatch {
    autentiqueSignaturePublicId?: string | null;
    signatureUrl?: string | null;
    status?: DocumentSignatureSignerRecord['status'];
    sentAt?: Date | null;
    viewedAt?: Date | null;
    signedAt?: Date | null;
    rejectedAt?: Date | null;
    rejectionReason?: string | null;
}

export interface IDocumentSignaturesRepository {
    createRequest(input: CreateSignatureRequestPersistenceInput, signers: CreateSignatureSignerPersistenceInput[], tx?: TransactionClient): Promise<DocumentSignatureRequestWithSigners>;
    findById(requestId: string): Promise<DocumentSignatureRequestWithSigners | null>;
    findByUploadId?(uploadId: string): Promise<DocumentSignatureRequestWithSigners | null>;
    findLatestByTarget(targetType: DocumentSignatureTargetType, targetId: string): Promise<DocumentSignatureRequestWithSigners | null>;
    findLatestByTargets(targetType: DocumentSignatureTargetType, targetIds: readonly string[]): Promise<DocumentSignatureRequestWithSigners[]>;
    findActiveByTarget(targetType: DocumentSignatureTargetType, targetId: string): Promise<DocumentSignatureRequestWithSigners | null>;
    findByAutentiqueDocumentId(autentiqueDocumentId: string): Promise<DocumentSignatureRequestWithSigners | null>;
    hasBlockingSignature(targetType: DocumentSignatureTargetType, targetId: string, tx?: TransactionClient): Promise<boolean>;
    findUploadIdsByTarget(targetType: DocumentSignatureTargetType, targetId: string, tx?: TransactionClient): Promise<string[]>;
    updateRequest(requestId: string, patch: UpdateSignatureRequestPatch, tx?: TransactionClient): Promise<DocumentSignatureRequestRecord | null>;
    updateRequestIfStatusIn(
        requestId: string,
        allowedStatuses: readonly DocumentSignatureStatus[],
        patch: UpdateSignatureRequestPatch,
        tx?: TransactionClient,
    ): Promise<DocumentSignatureRequestRecord | null>;
    updateRequestIfStatusNot(
        requestId: string,
        excludedStatus: DocumentSignatureStatus,
        patch: UpdateSignatureRequestPatch,
        tx?: TransactionClient,
    ): Promise<DocumentSignatureRequestRecord | null>;
    setSignedFileUploadIdIfUnset(requestId: string, uploadId: string, tx?: TransactionClient): Promise<DocumentSignatureRequestRecord | null>;
    setCertificateFileUploadIdIfUnset(requestId: string, uploadId: string, tx?: TransactionClient): Promise<DocumentSignatureRequestRecord | null>;
    updateSigner(signerId: string, patch: UpdateSignatureSignerPatch, tx?: TransactionClient): Promise<DocumentSignatureSignerRecord | null>;
    insertWebhookEvent(input: CreateWebhookEventInput): Promise<DocumentSignatureWebhookEventRecord | null>;
    markWebhookProcessed(eventRecordId: string, input: { requestId: string | null; error: string | null }): Promise<void>;
    transaction?<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

function targetColumn(targetType: DocumentSignatureTargetType) {
    if (targetType === 'clinical_evolution') return documentSignatureRequests.clinicalEvolutionId;
    if (targetType === 'patient_document') return documentSignatureRequests.patientDocumentId;
    return documentSignatureRequests.budgetContractId;
}

function targetIdFromRequest(request: DocumentSignatureRequestRecord): string | null {
    if (request.targetType === 'clinical_evolution') return request.clinicalEvolutionId;
    if (request.targetType === 'patient_document') return request.patientDocumentId;
    return request.budgetContractId;
}

export class DrizzleDocumentSignaturesRepository implements IDocumentSignaturesRepository {
    constructor(private readonly db: DatabaseType) {}

    private async loadSigners(requestIds: string[], tx?: TransactionClient): Promise<DocumentSignatureSignerRecord[]> {
        if (requestIds.length === 0) {
            return [];
        }
        const executor = tx ?? this.db;
        return executor
            .select()
            .from(documentSignatureSigners)
            .where(inArray(documentSignatureSigners.requestId, requestIds))
            .orderBy(documentSignatureSigners.createdAt, documentSignatureSigners.id);
    }

    private async hydrate(requests: DocumentSignatureRequestRecord[], tx?: TransactionClient): Promise<DocumentSignatureRequestWithSigners[]> {
        const signers = await this.loadSigners(
            requests.map((request) => request.id),
            tx,
        );
        const byRequest = new Map<string, DocumentSignatureSignerRecord[]>();
        for (const signer of signers) {
            const list = byRequest.get(signer.requestId);
            if (list) {
                list.push(signer);
            } else {
                byRequest.set(signer.requestId, [signer]);
            }
        }
        return requests.map((request) => ({ request, signers: byRequest.get(request.id) ?? [] }));
    }

    async createRequest(input: CreateSignatureRequestPersistenceInput, signers: CreateSignatureSignerPersistenceInput[], externalTx?: TransactionClient): Promise<DocumentSignatureRequestWithSigners> {
        const execute = async (tx: TransactionClient) => {
            const now = new Date();
            const [created] = await tx
                .insert(documentSignatureRequests)
                .values({
                    patientId: input.patientId,
                    targetType: input.targetType,
                    clinicalEvolutionId: input.clinicalEvolutionId,
                    patientDocumentId: input.patientDocumentId,
                    budgetContractId: input.budgetContractId ?? null,
                    documentType: input.documentType,
                    method: input.method,
                    status: input.status,
                    title: input.title,
                    originalFilename: input.originalFilename,
                    autentiqueSandbox: input.autentiqueSandbox,
                    signedFileUploadId: input.signedFileUploadId ?? null,
                    signedAt: input.signedAt ?? null,
                    createdById: input.createdById,
                    createdAt: now,
                    updatedAt: now,
                })
                .returning();
            if (!created) {
                throw new Error('Falha ao criar solicitação de assinatura.');
            }
            const insertedSigners: DocumentSignatureSignerRecord[] = [];
            for (const signer of signers) {
                const [inserted] = await tx
                    .insert(documentSignatureSigners)
                    .values({
                        requestId: created.id,
                        role: signer.role,
                        name: signer.name,
                        phone: signer.phone,
                        phoneLast4: signer.phoneLast4,
                        professionalUserId: signer.professionalUserId,
                        status: 'pending',
                        createdAt: now,
                        updatedAt: now,
                    })
                    .returning();
                if (inserted) {
                    insertedSigners.push(inserted);
                }
            }
            return { request: created, signers: insertedSigners };
        };
        return externalTx ? execute(externalTx) : this.db.transaction(execute);
    }

    async findById(requestId: string): Promise<DocumentSignatureRequestWithSigners | null> {
        if (!UUID_REGEX.test(requestId)) {
            return null;
        }
        const [request] = await this.db.select().from(documentSignatureRequests).where(eq(documentSignatureRequests.id, requestId)).limit(1);
        if (!request) {
            return null;
        }
        const [hydrated] = await this.hydrate([request]);
        return hydrated ?? null;
    }

    async findLatestByTarget(targetType: DocumentSignatureTargetType, targetId: string): Promise<DocumentSignatureRequestWithSigners | null> {
        if (!UUID_REGEX.test(targetId)) {
            return null;
        }
        const [request] = await this.db
            .select()
            .from(documentSignatureRequests)
            .where(and(eq(documentSignatureRequests.targetType, targetType), eq(targetColumn(targetType), targetId)))
            .orderBy(desc(documentSignatureRequests.createdAt), desc(documentSignatureRequests.id))
            .limit(1);
        if (!request) {
            return null;
        }
        const [hydrated] = await this.hydrate([request]);
        return hydrated ?? null;
    }

    async findLatestByTargets(targetType: DocumentSignatureTargetType, targetIds: readonly string[]): Promise<DocumentSignatureRequestWithSigners[]> {
        const ids = [...new Set(targetIds.filter((id) => UUID_REGEX.test(id)))];
        if (ids.length === 0) {
            return [];
        }
        const requests = await this.db
            .select()
            .from(documentSignatureRequests)
            .where(and(eq(documentSignatureRequests.targetType, targetType), inArray(targetColumn(targetType), ids)))
            .orderBy(desc(documentSignatureRequests.createdAt), desc(documentSignatureRequests.id));
        const latestByTarget = new Map<string, DocumentSignatureRequestRecord>();
        for (const request of requests) {
            const targetId = targetIdFromRequest(request);
            if (targetId && !latestByTarget.has(targetId)) {
                latestByTarget.set(targetId, request);
            }
        }
        const hydrated = await this.hydrate([...latestByTarget.values()]);
        // Mantém apenas solicitações cujo alvo ainda está na lista (já garantido pela query)
        return hydrated;
    }

    async findActiveByTarget(targetType: DocumentSignatureTargetType, targetId: string): Promise<DocumentSignatureRequestWithSigners | null> {
        if (!UUID_REGEX.test(targetId)) {
            return null;
        }
        const [request] = await this.db
            .select()
            .from(documentSignatureRequests)
            .where(and(eq(documentSignatureRequests.targetType, targetType), eq(targetColumn(targetType), targetId), inArray(documentSignatureRequests.status, ACTIVE_STATUSES)))
            .orderBy(desc(documentSignatureRequests.createdAt))
            .limit(1);
        if (!request) {
            return null;
        }
        const [hydrated] = await this.hydrate([request]);
        return hydrated ?? null;
    }

    async findByAutentiqueDocumentId(autentiqueDocumentId: string): Promise<DocumentSignatureRequestWithSigners | null> {
        if (!autentiqueDocumentId.trim()) {
            return null;
        }
        const [request] = await this.db.select().from(documentSignatureRequests).where(eq(documentSignatureRequests.autentiqueDocumentId, autentiqueDocumentId)).limit(1);
        if (!request) {
            return null;
        }
        const [hydrated] = await this.hydrate([request]);
        return hydrated ?? null;
    }

    async findByUploadId(uploadId: string): Promise<DocumentSignatureRequestWithSigners | null> {
        if (!UUID_REGEX.test(uploadId)) {
            return null;
        }
        const [request] = await this.db
            .select()
            .from(documentSignatureRequests)
            .where(
                or(
                    eq(documentSignatureRequests.originalPdfUploadId, uploadId),
                    eq(documentSignatureRequests.signedFileUploadId, uploadId),
                    eq(documentSignatureRequests.certificateFileUploadId, uploadId),
                ),
            )
            .limit(1);
        if (!request) {
            return null;
        }
        const [hydrated] = await this.hydrate([request]);
        return hydrated ?? null;
    }

    async hasBlockingSignature(targetType: DocumentSignatureTargetType, targetId: string, tx?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(targetId)) {
            return false;
        }
        const executor = tx ?? this.db;
        const [row] = await executor
            .select({ id: documentSignatureRequests.id })
            .from(documentSignatureRequests)
            .where(and(eq(documentSignatureRequests.targetType, targetType), eq(targetColumn(targetType), targetId), inArray(documentSignatureRequests.status, BLOCKING_STATUSES)))
            .limit(1);
        return Boolean(row);
    }

    async findUploadIdsByTarget(targetType: DocumentSignatureTargetType, targetId: string, tx?: TransactionClient): Promise<string[]> {
        if (!UUID_REGEX.test(targetId)) {
            return [];
        }
        const executor = tx ?? this.db;
        const rows = await executor
            .select({
                originalPdfUploadId: documentSignatureRequests.originalPdfUploadId,
                signedFileUploadId: documentSignatureRequests.signedFileUploadId,
                certificateFileUploadId: documentSignatureRequests.certificateFileUploadId,
            })
            .from(documentSignatureRequests)
            .where(and(eq(documentSignatureRequests.targetType, targetType), eq(targetColumn(targetType), targetId)));
        const uploadIds = new Set<string>();
        for (const row of rows) {
            if (row.originalPdfUploadId) uploadIds.add(row.originalPdfUploadId);
            if (row.signedFileUploadId) uploadIds.add(row.signedFileUploadId);
            if (row.certificateFileUploadId) uploadIds.add(row.certificateFileUploadId);
        }
        return [...uploadIds];
    }

    async updateRequest(requestId: string, patch: UpdateSignatureRequestPatch, tx?: TransactionClient): Promise<DocumentSignatureRequestRecord | null> {
        if (!UUID_REGEX.test(requestId)) {
            return null;
        }
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(documentSignatureRequests)
            .set({ ...patch, updatedAt: new Date() })
            .where(eq(documentSignatureRequests.id, requestId))
            .returning();
        return updated ?? null;
    }

    async updateRequestIfStatusIn(
        requestId: string,
        allowedStatuses: readonly DocumentSignatureStatus[],
        patch: UpdateSignatureRequestPatch,
        tx?: TransactionClient,
    ): Promise<DocumentSignatureRequestRecord | null> {
        if (!UUID_REGEX.test(requestId) || allowedStatuses.length === 0) {
            return null;
        }
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(documentSignatureRequests)
            .set({ ...patch, updatedAt: new Date() })
            .where(and(eq(documentSignatureRequests.id, requestId), inArray(documentSignatureRequests.status, [...allowedStatuses])))
            .returning();
        return updated ?? null;
    }

    async updateRequestIfStatusNot(
        requestId: string,
        excludedStatus: DocumentSignatureStatus,
        patch: UpdateSignatureRequestPatch,
        tx?: TransactionClient,
    ): Promise<DocumentSignatureRequestRecord | null> {
        if (!UUID_REGEX.test(requestId)) {
            return null;
        }
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(documentSignatureRequests)
            .set({ ...patch, updatedAt: new Date() })
            .where(and(eq(documentSignatureRequests.id, requestId), ne(documentSignatureRequests.status, excludedStatus)))
            .returning();
        return updated ?? null;
    }

    async setSignedFileUploadIdIfUnset(requestId: string, uploadId: string, tx?: TransactionClient): Promise<DocumentSignatureRequestRecord | null> {
        if (!UUID_REGEX.test(requestId)) {
            return null;
        }
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(documentSignatureRequests)
            .set({ signedFileUploadId: uploadId, updatedAt: new Date() })
            .where(and(eq(documentSignatureRequests.id, requestId), isNull(documentSignatureRequests.signedFileUploadId)))
            .returning();
        return updated ?? null;
    }

    async setCertificateFileUploadIdIfUnset(requestId: string, uploadId: string, tx?: TransactionClient): Promise<DocumentSignatureRequestRecord | null> {
        if (!UUID_REGEX.test(requestId)) {
            return null;
        }
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(documentSignatureRequests)
            .set({ certificateFileUploadId: uploadId, updatedAt: new Date() })
            .where(and(eq(documentSignatureRequests.id, requestId), isNull(documentSignatureRequests.certificateFileUploadId)))
            .returning();
        return updated ?? null;
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }

    async updateSigner(signerId: string, patch: UpdateSignatureSignerPatch, tx?: TransactionClient): Promise<DocumentSignatureSignerRecord | null> {
        if (!UUID_REGEX.test(signerId)) {
            return null;
        }
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(documentSignatureSigners)
            .set({ ...patch, updatedAt: new Date() })
            .where(eq(documentSignatureSigners.id, signerId))
            .returning();
        return updated ?? null;
    }

    async insertWebhookEvent(input: CreateWebhookEventInput): Promise<DocumentSignatureWebhookEventRecord | null> {
        const [created] = await this.db
            .insert(documentSignatureWebhookEvents)
            .values({
                eventId: input.eventId,
                eventType: input.eventType,
                autentiqueDocumentId: input.autentiqueDocumentId,
                requestId: input.requestId,
                payload: input.payload,
            })
            .onConflictDoNothing({ target: documentSignatureWebhookEvents.eventId })
            .returning();
        return created ?? null;
    }

    async markWebhookProcessed(eventRecordId: string, input: { requestId: string | null; error: string | null }): Promise<void> {
        if (!UUID_REGEX.test(eventRecordId)) {
            return;
        }
        await this.db
            .update(documentSignatureWebhookEvents)
            .set({
                requestId: input.requestId,
                processedAt: new Date(),
                processingError: input.error ? input.error.slice(0, 1000) : null,
            })
            .where(and(eq(documentSignatureWebhookEvents.id, eventRecordId), isNull(documentSignatureWebhookEvents.processedAt)));
    }
}
