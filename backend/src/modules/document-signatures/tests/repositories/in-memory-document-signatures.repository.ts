import crypto from 'node:crypto';
import type {
    CreateSignatureRequestPersistenceInput,
    CreateSignatureSignerPersistenceInput,
    CreateWebhookEventInput,
    DocumentSignatureRequestRecord,
    DocumentSignatureRequestWithSigners,
    DocumentSignatureSignerRecord,
    DocumentSignatureTargetType,
    DocumentSignatureWebhookEventRecord,
} from '../../document-signatures.types';
import type { IDocumentSignaturesRepository, UpdateSignatureRequestPatch, UpdateSignatureSignerPatch } from '../../document-signatures.repository';

function targetId(request: DocumentSignatureRequestRecord): string | null {
    if (request.targetType === 'clinical_evolution') return request.clinicalEvolutionId;
    if (request.targetType === 'patient_document') return request.patientDocumentId;
    return request.budgetContractId;
}

export class InMemoryDocumentSignaturesRepository implements IDocumentSignaturesRepository {
    public requests: DocumentSignatureRequestRecord[] = [];
    public signers: DocumentSignatureSignerRecord[] = [];
    public webhookEvents: DocumentSignatureWebhookEventRecord[] = [];

    async createRequest(input: CreateSignatureRequestPersistenceInput, signers: CreateSignatureSignerPersistenceInput[]): Promise<DocumentSignatureRequestWithSigners> {
        const now = new Date();
        const request: DocumentSignatureRequestRecord = {
            id: crypto.randomUUID(),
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
            autentiqueDocumentId: null,
            autentiqueSandbox: input.autentiqueSandbox,
            originalPdfUploadId: null,
            signedFileUploadId: input.signedFileUploadId ?? null,
            certificateFileUploadId: null,
            signedAt: input.signedAt ?? null,
            lastError: null,
            createdById: input.createdById,
            createdAt: now,
            updatedAt: now,
        };
        this.requests.push(request);
        const insertedSigners = signers.map((signer) => {
            const record: DocumentSignatureSignerRecord = {
                id: crypto.randomUUID(),
                requestId: request.id,
                role: signer.role,
                name: signer.name,
                phone: signer.phone,
                phoneLast4: signer.phoneLast4,
                professionalUserId: signer.professionalUserId,
                autentiqueSignaturePublicId: null,
                signatureUrl: null,
                status: 'pending',
                sentAt: null,
                viewedAt: null,
                signedAt: null,
                rejectedAt: null,
                rejectionReason: null,
                createdAt: now,
                updatedAt: now,
            };
            this.signers.push(record);
            return record;
        });
        return { request: { ...request }, signers: insertedSigners.map((signer) => ({ ...signer })) };
    }

    private hydrate(request: DocumentSignatureRequestRecord): DocumentSignatureRequestWithSigners {
        return {
            request: { ...request },
            signers: this.signers.filter((signer) => signer.requestId === request.id).map((signer) => ({ ...signer })),
        };
    }

    async findById(requestId: string): Promise<DocumentSignatureRequestWithSigners | null> {
        const request = this.requests.find((item) => item.id === requestId);
        return request ? this.hydrate(request) : null;
    }

    async findLatestByTarget(targetType: DocumentSignatureTargetType, targetIdValue: string): Promise<DocumentSignatureRequestWithSigners | null> {
        const matches = this.requests
            .filter((request) => request.targetType === targetType && targetId(request) === targetIdValue)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return matches[0] ? this.hydrate(matches[0]) : null;
    }

    async findLatestByTargets(targetType: DocumentSignatureTargetType, targetIds: readonly string[]): Promise<DocumentSignatureRequestWithSigners[]> {
        const result: DocumentSignatureRequestWithSigners[] = [];
        for (const id of new Set(targetIds)) {
            const latest = await this.findLatestByTarget(targetType, id);
            if (latest) result.push(latest);
        }
        return result;
    }

    async findActiveByTarget(targetType: DocumentSignatureTargetType, targetIdValue: string): Promise<DocumentSignatureRequestWithSigners | null> {
        const match = this.requests.find(
            (request) => request.targetType === targetType && targetId(request) === targetIdValue && ['creating', 'pending', 'partially_signed'].includes(request.status),
        );
        return match ? this.hydrate(match) : null;
    }

    async findByAutentiqueDocumentId(autentiqueDocumentId: string): Promise<DocumentSignatureRequestWithSigners | null> {
        const match = this.requests.find((request) => request.autentiqueDocumentId === autentiqueDocumentId);
        return match ? this.hydrate(match) : null;
    }

    async findByUploadId(uploadId: string): Promise<DocumentSignatureRequestWithSigners | null> {
        const match = this.requests.find(
            (request) => request.originalPdfUploadId === uploadId || request.signedFileUploadId === uploadId || request.certificateFileUploadId === uploadId,
        );
        return match ? this.hydrate(match) : null;
    }

    async hasBlockingSignature(targetType: DocumentSignatureTargetType, targetIdValue: string): Promise<boolean> {
        return this.requests.some(
            (request) => request.targetType === targetType && targetId(request) === targetIdValue && ['creating', 'pending', 'partially_signed', 'signed'].includes(request.status),
        );
    }

    async findUploadIdsByTarget(targetType: DocumentSignatureTargetType, targetIdValue: string): Promise<string[]> {
        const ids = new Set<string>();
        for (const request of this.requests) {
            if (request.targetType !== targetType || targetId(request) !== targetIdValue) continue;
            if (request.originalPdfUploadId) ids.add(request.originalPdfUploadId);
            if (request.signedFileUploadId) ids.add(request.signedFileUploadId);
            if (request.certificateFileUploadId) ids.add(request.certificateFileUploadId);
        }
        return [...ids];
    }

    async updateRequest(requestId: string, patch: UpdateSignatureRequestPatch): Promise<DocumentSignatureRequestRecord | null> {
        const request = this.requests.find((item) => item.id === requestId);
        if (!request) return null;
        Object.assign(request, patch, { updatedAt: new Date() });
        return { ...request };
    }

    async updateRequestIfStatusIn(
        requestId: string,
        allowedStatuses: readonly DocumentSignatureRequestRecord['status'][],
        patch: UpdateSignatureRequestPatch,
    ): Promise<DocumentSignatureRequestRecord | null> {
        const request = this.requests.find((item) => item.id === requestId && allowedStatuses.includes(item.status));
        if (!request) return null;
        Object.assign(request, patch, { updatedAt: new Date() });
        return { ...request };
    }

    async updateRequestIfStatusNot(
        requestId: string,
        excludedStatus: DocumentSignatureRequestRecord['status'],
        patch: UpdateSignatureRequestPatch,
    ): Promise<DocumentSignatureRequestRecord | null> {
        const request = this.requests.find((item) => item.id === requestId && item.status !== excludedStatus);
        if (!request) return null;
        Object.assign(request, patch, { updatedAt: new Date() });
        return { ...request };
    }

    async setSignedFileUploadIdIfUnset(requestId: string, uploadId: string): Promise<DocumentSignatureRequestRecord | null> {
        const request = this.requests.find((item) => item.id === requestId && item.signedFileUploadId === null);
        if (!request) return null;
        request.signedFileUploadId = uploadId;
        request.updatedAt = new Date();
        return { ...request };
    }

    async setCertificateFileUploadIdIfUnset(requestId: string, uploadId: string): Promise<DocumentSignatureRequestRecord | null> {
        const request = this.requests.find((item) => item.id === requestId && item.certificateFileUploadId === null);
        if (!request) return null;
        request.certificateFileUploadId = uploadId;
        request.updatedAt = new Date();
        return { ...request };
    }

    async updateSigner(signerId: string, patch: UpdateSignatureSignerPatch): Promise<DocumentSignatureSignerRecord | null> {
        const signer = this.signers.find((item) => item.id === signerId);
        if (!signer) return null;
        Object.assign(signer, patch, { updatedAt: new Date() });
        return { ...signer };
    }

    async insertWebhookEvent(input: CreateWebhookEventInput): Promise<DocumentSignatureWebhookEventRecord | null> {
        if (this.webhookEvents.some((event) => event.eventId === input.eventId)) return null;
        const record: DocumentSignatureWebhookEventRecord = {
            id: crypto.randomUUID(),
            eventId: input.eventId,
            eventType: input.eventType,
            autentiqueDocumentId: input.autentiqueDocumentId,
            requestId: input.requestId,
            payload: input.payload,
            processedAt: null,
            processingError: null,
            createdAt: new Date(),
        };
        this.webhookEvents.push(record);
        return { ...record };
    }

    async markWebhookProcessed(eventRecordId: string, input: { requestId: string | null; error: string | null }): Promise<void> {
        const event = this.webhookEvents.find((item) => item.id === eventRecordId);
        if (!event) return;
        event.requestId = input.requestId;
        event.processedAt = new Date();
        event.processingError = input.error ? input.error.slice(0, 1000) : null;
    }
}
