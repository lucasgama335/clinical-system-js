import { AppError } from '@/common/exceptions/AppError';
import { logger } from '@/common/utils/logger';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import type { UploadsService } from '@/modules/uploads/uploads.service';
import type { IDocumentSignaturesRepository } from '../document-signatures.repository';
import type {
    AutentiqueDocumentPayload,
    DocumentSignatureRequestWithSigners,
    DocumentSignatureSignerRecord,
    DocumentSignatureStatus,
} from '../document-signatures.types';
import type { IAutentiqueClient } from './autentique.client';
import {
    deriveRequestStatus,
    errorMessage,
    mergeSignerStatus,
    sourceStatus,
    targetIdOfRequest,
    targetTimelineCategory,
    type ParsedAutentiqueWebhookEvent,
} from './autentique-webhook.utils';

const SIGNATURE_RECONCILABLE_STATUSES: DocumentSignatureStatus[] = ['creating', 'pending', 'partially_signed'];
const TERMINAL_NON_SIGNED_STATUSES: ReadonlySet<DocumentSignatureStatus> = new Set(['cancelled', 'failed', 'expired']);

export interface AutentiqueReconcilerDeps {
    repository: IDocumentSignaturesRepository;
    autentiqueClient: IAutentiqueClient;
    uploadsService: Pick<UploadsService, 'storeGeneratedFile' | 'releaseUpload' | 'deleteObjectAfterCommit'>;
    auditLogger: IAuditLogger;
    timelineRecorder: IPatientTimelineRecorder;
    now: () => Date;
}

export async function downloadSignedArtifacts(
    deps: AutentiqueReconcilerDeps,
    entry: DocumentSignatureRequestWithSigners,
    files: AutentiqueDocumentPayload['files'],
): Promise<void> {
    const request = entry.request;
    let lastError: string | null = null;
    try {
        if (!request.signedFileUploadId && files.signed) {
            const buffer = await deps.autentiqueClient.downloadFile(files.signed);
            const upload = await deps.uploadsService.storeGeneratedFile({
                purpose: 'document_signature_file',
                patientId: request.patientId,
                actorId: null,
                originalFilename: `${request.title}-assinado.pdf`,
                mimeType: 'application/pdf',
                buffer,
            });
            const saved = await deps.repository.setSignedFileUploadIdIfUnset(request.id, upload.id);
            if (!saved) {
                const released = await deps.uploadsService.releaseUpload({
                    uploadId: upload.id,
                    expectedOwnerEntityType: 'patient',
                    expectedOwnerEntityId: request.patientId,
                });
                await deps.uploadsService.deleteObjectAfterCommit(released);
            }
        }
        if (!request.certificateFileUploadId && files.certified) {
            const buffer = await deps.autentiqueClient.downloadFile(files.certified);
            const upload = await deps.uploadsService.storeGeneratedFile({
                purpose: 'document_signature_file',
                patientId: request.patientId,
                actorId: null,
                originalFilename: `${request.title}-certificado.pdf`,
                mimeType: 'application/pdf',
                buffer,
            });
            const saved = await deps.repository.setCertificateFileUploadIdIfUnset(request.id, upload.id);
            if (!saved) {
                const released = await deps.uploadsService.releaseUpload({
                    uploadId: upload.id,
                    expectedOwnerEntityType: 'patient',
                    expectedOwnerEntityId: request.patientId,
                });
                await deps.uploadsService.deleteObjectAfterCommit(released);
            }
        }
        if (!files.signed) {
            lastError = 'Documento assinado, mas o PDF assinado ainda não está disponível na Autentique.';
        }
    } catch (error) {
        lastError = `Documento assinado, mas houve falha ao baixar os arquivos: ${errorMessage(error)}`;
        logger.warn({ err: error, requestId: request.id }, '[DocumentSignatures] Falha ao baixar arquivos assinados da Autentique.');
    }
    await deps.repository.updateRequest(request.id, { lastError: lastError ? lastError.slice(0, 1000) : null });
}

export async function reconcileAutentiqueRequest(
    deps: AutentiqueReconcilerDeps,
    requestId: string,
    payload: AutentiqueDocumentPayload,
    actorId: string | null,
    allowDownload = true,
): Promise<void> {
    const entry = await deps.repository.findById(requestId);
    if (!entry) return;
    if (TERMINAL_NON_SIGNED_STATUSES.has(entry.request.status)) return;
    const previousStatus = entry.request.status;
    for (const signature of payload.signatures) {
        let signer: DocumentSignatureSignerRecord | undefined = entry.signers.find((item) => item.autentiqueSignaturePublicId === signature.publicId);
        if (!signer) {
            const index = payload.signatures.indexOf(signature);
            signer = entry.signers[index];
        }
        if (!signer) continue;
        const merged = mergeSignerStatus(signer.status, sourceStatus(signature));
        await deps.repository.updateSigner(signer.id, {
            autentiqueSignaturePublicId: signer.autentiqueSignaturePublicId ?? signature.publicId,
            signatureUrl: signature.shortLink ?? signer.signatureUrl,
            status: merged,
            ...(signature.signedAt ? { signedAt: signature.signedAt } : {}),
            ...(signature.rejectedAt ? { rejectedAt: signature.rejectedAt, rejectionReason: signature.rejectionReason } : {}),
            ...(signature.viewedAt ? { viewedAt: signature.viewedAt } : {}),
        });
    }
    const refreshed = (await deps.repository.findById(requestId)) ?? entry;
    const nextStatus = deriveRequestStatus(refreshed.signers);
    const signedAt =
        nextStatus === 'signed'
            ? (refreshed.request.signedAt ??
              refreshed.signers.reduce<Date | null>((latest, signer) => (signer.signedAt && (!latest || signer.signedAt > latest) ? signer.signedAt : latest), null) ??
              deps.now())
            : null;

    if (nextStatus === 'signed') {
        const transitioned = await deps.repository.updateRequestIfStatusIn(requestId, SIGNATURE_RECONCILABLE_STATUSES, { status: 'signed', signedAt });
        if (allowDownload) {
            await downloadSignedArtifacts(deps, refreshed, payload.files);
        }
        if (transitioned) {
            await deps.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_SIGNED,
                entityType: 'document_signature_request',
                entityId: requestId,
                subjectId: refreshed.request.patientId,
                metadata: {
                    autentiqueDocumentId: refreshed.request.autentiqueDocumentId,
                    method: refreshed.request.method,
                    signerCount: refreshed.signers.length,
                    sandbox: refreshed.request.autentiqueSandbox,
                },
            });
            await deps.timelineRecorder.record({
                patientId: refreshed.request.patientId,
                actorId,
                actorName: actorId ? undefined : 'Sistema',
                category: targetTimelineCategory(refreshed.request.targetType),
                visibility: 'clinical',
                action: PATIENT_TIMELINE_ACTIONS.DOCUMENT_SIGNATURE_SIGNED,
                title: 'Documento assinado digitalmente',
                summary: `Todas as assinaturas de "${refreshed.request.title}" foram concluídas.`,
                entityType: 'document_signature_request',
                entityId: requestId,
                metadata: {
                    autentiqueDocumentId: refreshed.request.autentiqueDocumentId,
                    targetType: refreshed.request.targetType,
                    targetId: targetIdOfRequest(refreshed.request),
                },
                occurredAt: signedAt ?? deps.now(),
            });
        }
        return;
    }
    if (nextStatus === 'rejected') {
        if (previousStatus !== 'rejected') {
            await deps.repository.updateRequest(requestId, { status: 'rejected' });
            await deps.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_REJECTED,
                entityType: 'document_signature_request',
                entityId: requestId,
                subjectId: refreshed.request.patientId,
                metadata: {
                    autentiqueDocumentId: refreshed.request.autentiqueDocumentId,
                    targetType: refreshed.request.targetType,
                    targetId: targetIdOfRequest(refreshed.request),
                },
            });
        }
        return;
    }
    if (nextStatus === 'partially_signed' || nextStatus === 'pending') {
        const targetStatus = nextStatus === 'pending' && refreshed.request.status === 'partially_signed' ? 'pending' : nextStatus;
        await deps.repository.updateRequestIfStatusIn(requestId, SIGNATURE_RECONCILABLE_STATUSES, { status: targetStatus });
    }
}

export async function syncFromAutentique(
    deps: AutentiqueReconcilerDeps,
    requestId: string,
    fallback: AutentiqueDocumentPayload | null,
): Promise<DocumentSignatureRequestWithSigners> {
    const entry = await deps.repository.findById(requestId);
    if (!entry) throw new AppError('Solicitação de assinatura não encontrada.', 404);
    if (!entry.request.autentiqueDocumentId) throw new AppError('Solicitação sem documento na Autentique.', 400);
    let payload: AutentiqueDocumentPayload;
    try {
        payload = await deps.autentiqueClient.getDocument(entry.request.autentiqueDocumentId);
    } catch (error) {
        if (fallback) {
            payload = fallback;
        } else {
            throw error;
        }
    }
    await reconcileAutentiqueRequest(deps, requestId, payload, null);
    return (await deps.repository.findById(requestId)) ?? entry;
}

export async function applyAutentiqueWebhookEvent(
    deps: AutentiqueReconcilerDeps,
    entry: DocumentSignatureRequestWithSigners,
    event: ParsedAutentiqueWebhookEvent,
): Promise<void> {
    const type = event.eventType;
    if (type === 'document.finished') {
        await syncFromAutentique(deps, entry.request.id, null);
        return;
    }
    if (type === 'document.updated' || type === 'document.created') {
        if (event.signatures.length > 0 || event.files) {
            const payload: AutentiqueDocumentPayload = {
                id: entry.request.autentiqueDocumentId ?? event.documentId ?? '',
                name: entry.request.title,
                sandbox: entry.request.autentiqueSandbox,
                files: event.files ?? { original: null, signed: null, certified: null, pades: null },
                signatures: event.signatures,
            };
            await reconcileAutentiqueRequest(deps, entry.request.id, payload, null, false);
        }
        return;
    }
    if (type === 'signature.accepted' || type === 'signature.rejected' || type === 'signature.viewed') {
        if (!event.signaturePublicId || !event.signature) return;
        let targetSigner = entry.signers.find((signer) => signer.autentiqueSignaturePublicId === event.signaturePublicId);
        if (!targetSigner) {
            const byName = entry.signers.find((signer) => signer.name === event.signature?.name && !signer.autentiqueSignaturePublicId);
            if (byName) {
                await deps.repository.updateSigner(byName.id, { autentiqueSignaturePublicId: event.signaturePublicId });
                targetSigner = { ...byName, autentiqueSignaturePublicId: event.signaturePublicId };
            }
        }
        if (!targetSigner) return;
        const incomingStatus = sourceStatus(event.signature);
        const merged = mergeSignerStatus(targetSigner.status, incomingStatus);
        await deps.repository.updateSigner(targetSigner.id, {
            status: merged,
            ...(event.signature.signedAt ? { signedAt: event.signature.signedAt } : {}),
            ...(event.signature.rejectedAt ? { rejectedAt: event.signature.rejectedAt, rejectionReason: event.signature.rejectionReason } : {}),
            ...(event.signature.viewedAt ? { viewedAt: event.signature.viewedAt } : {}),
        });
        const refreshed = (await deps.repository.findById(entry.request.id)) ?? entry;
        const nextStatus = deriveRequestStatus(refreshed.signers);
        if (nextStatus === 'signed' && refreshed.request.autentiqueDocumentId) {
            try {
                await syncFromAutentique(deps, entry.request.id, null);
            } catch (error) {
                await deps.repository.updateRequest(entry.request.id, { status: 'signed', signedAt: deps.now(), lastError: errorMessage(error).slice(0, 1000) });
            }
        } else if (nextStatus === 'rejected') {
            await deps.repository.updateRequest(entry.request.id, { status: 'rejected' });
            const signerName = targetSigner.name;
            await deps.auditLogger.recordBestEffort({
                actorId: null,
                action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_REJECTED,
                entityType: 'document_signature_request',
                entityId: entry.request.id,
                subjectId: entry.request.patientId,
                metadata: { signerName, reason: event.signature.rejectionReason ?? null },
            });
        } else if (nextStatus === 'partially_signed') {
            await deps.repository.updateRequest(entry.request.id, { status: 'partially_signed' });
        }
    }
}
