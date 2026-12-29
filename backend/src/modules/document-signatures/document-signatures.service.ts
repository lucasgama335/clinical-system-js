import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { logger } from '@/common/utils/logger';
import { env } from '@/env';
import type { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IPatientClinicalEvolutionsRepository } from '@/modules/patients/clinical-evolutions/patient-clinical-evolutions.repository';
import type { PatientClinicalEvolutionView } from '@/modules/patients/clinical-evolutions/patient-clinical-evolutions.types';
import type { IPatientDocumentsRepository } from '@/modules/patients/documents/patient-documents.repository';
import type { PatientDocumentItem } from '@/modules/patients/documents/patient-documents.types';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import type { Patient } from '@/modules/patients/registration/patients.types';
import type { IPatientBudgetContractsRepository } from '@/modules/patients/budgets/patient-budgets.repository';
import type { PatientBudgetContractRow } from '@/modules/patients/budgets/patient-budgets.types';
import { formatCpf, resolveBudgetCapabilities } from '@/modules/patients/budgets/patient-budgets.domain';
import { renderBudgetContractPdf } from '@/modules/patients/budgets/pdf/budget-contract-pdf';
import type { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { canReadEvolution, resolveEvolutionReadPolicy } from '@/modules/patients/clinical-evolutions/evolution-access-policy';
import type { IPatientClinicalEvolutionGrantsRepository } from '@/modules/patients/grants/patient-clinical-evolution-grants.repository';
import { PatientAccessPolicy } from '@/modules/patients/shared/patient-access-policy';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import type { UploadStorageRef } from '@/modules/uploads/types/uploads.types';
import type { UploadsService } from '@/modules/uploads/uploads.service';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import type { IWhatsappOutboxRepository } from '@/modules/whatsapp/repositories/whatsapp-outbox.repository';
import type { IWhatsappSessionsRepository } from '@/modules/whatsapp/repositories/whatsapp-sessions.repository';
import { isMinorBirthDate } from '@/modules/whatsapp/domain/appointment-reminder';
import { getPhoneLast4, normalizeBrazilianPhone } from '@/modules/whatsapp/domain/phone';
import { encryptWhatsappPayload } from '@/modules/whatsapp/providers/whatsapp-payload.crypto';
import crypto from 'node:crypto';
import type { IAutentiqueClient } from './autentique/autentique.client';
import type { IDocumentSignaturesRepository } from './document-signatures.repository';
import type {
    AutentiqueDocumentPayload,
    AutentiqueSignaturePayload,
    CreateSignatureSignerPersistenceInput,
    DocumentSignatureDeleteGuard,
    DocumentSignatureRequestWithSigners,
    DocumentSignatureSignerDTO,
    DocumentSignatureSignerRecord,
    DocumentSignatureStatus,
    DocumentSignatureSummaryDTO,
    DocumentSignatureSummaryProvider,
    DocumentSignatureTargetType,
} from './document-signatures.types';
import { renderClinicalEvolutionPdf, renderPatientDocumentPdf, type PdfSignatureLine } from './pdf/document-signature-pdf';

export interface DocumentSignatureServiceDeps {
    repository: IDocumentSignaturesRepository;
    documentsRepository: Pick<IPatientDocumentsRepository, 'findById'>;
    evolutionsRepository: Pick<IPatientClinicalEvolutionsRepository, 'findByIdAndPatientId'>;
    budgetContractsRepository?: Pick<IPatientBudgetContractsRepository, 'findAccessContextById' | 'findAccessContextByBudgetId' | 'findById'>;
    patientsRepository: Pick<IPatientsRepository, 'findById'>;
    usersRepository: Pick<IUsersRepository, 'findById'>;
    userPermissionsProvider: IUserPermissionsProvider;
    userDepartmentsRepository?: Pick<IUserDepartmentsRepository, 'getDepartmentsIdsByUserId'>;
    evolutionGrantsRepository?: IPatientClinicalEvolutionGrantsRepository;
    patientAccessPolicy?: PatientAccessPolicy;
    auditLogger?: IAuditLogger;
    timelineRecorder?: IPatientTimelineRecorder;
    uploadsService: Pick<UploadsService, 'storeGeneratedFile' | 'claimUpload' | 'releaseUpload' | 'deleteObjectAfterCommit'>;
    autentiqueClient: IAutentiqueClient;
    outboxRepository: Pick<IWhatsappOutboxRepository, 'enqueue'>;
    sessionsRepository: Pick<IWhatsappSessionsRepository, 'getOrCreateDefault'>;
    sandbox?: boolean;
    webhookSecret?: string;
    now?: () => Date;
}

export interface ResolvedSigner extends CreateSignatureSignerPersistenceInput {
    normalizedPhone: string;
    pdfLine: PdfSignatureLine;
}

export interface ParsedAutentiqueWebhookEvent {
    eventId: string;
    eventType: string;
    documentId: string | null;
    signaturePublicId: string | null;
    signature: AutentiqueSignaturePayload | null;
    signatures: AutentiqueSignaturePayload[];
    files: AutentiqueDocumentPayload['files'] | null;
    sanitizedPayload: Record<string, unknown>;
}

export interface ReceivedWebhookResult {
    accepted: true;
    duplicate: boolean;
    eventRecordId: string | null;
    event: ParsedAutentiqueWebhookEvent | null;
}

const SIGNATURE_ACTIVE_STATUSES: DocumentSignatureStatus[] = ['pending', 'partially_signed'];
const SIGNATURE_RECONCILABLE_STATUSES: DocumentSignatureStatus[] = ['creating', 'pending', 'partially_signed'];
const TERMINAL_NON_SIGNED_STATUSES: ReadonlySet<DocumentSignatureStatus> = new Set(['cancelled', 'failed', 'expired']);

const ROLE_LABELS: Record<CreateSignatureSignerPersistenceInput['role'], string> = {
    patient: 'Assinatura do paciente',
    guardian: 'Assinatura do responsável legal',
    professional: 'Assinatura do profissional',
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseDateValue(value: unknown): Date | null {
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isActionableWebhookSignature(raw: Record<string, unknown>): boolean {
    if (!('action' in raw) || raw.action === undefined) return true;
    if (raw.action === null) return false;
    if (typeof raw.action === 'string') return raw.action.trim().length > 0;
    if (isRecord(raw.action)) return typeof raw.action.name === 'string' && raw.action.name.trim().length > 0;
    return false;
}

function mapAutentiqueWebhookSignature(raw: unknown): AutentiqueSignaturePayload | null {
    if (!isRecord(raw) || typeof raw.public_id !== 'string') return null;
    const signed = isRecord(raw.signed) ? parseDateValue(raw.signed.created_at) : parseDateValue(raw.signed);
    const rejected = isRecord(raw.rejected) ? parseDateValue(raw.rejected.created_at) : parseDateValue(raw.rejected);
    const viewed = isRecord(raw.viewed) ? parseDateValue(raw.viewed.created_at) : parseDateValue(raw.viewed);
    return {
        publicId: raw.public_id,
        name: typeof raw.name === 'string' ? raw.name : null,
        email: typeof raw.email === 'string' ? raw.email : null,
        shortLink: null,
        signedAt: signed,
        rejectedAt: rejected,
        viewedAt: viewed,
        rejectionReason: typeof raw.reason === 'string' ? raw.reason : null,
    };
}

function mapAutentiqueWebhookFiles(raw: unknown): AutentiqueDocumentPayload['files'] | null {
    if (!isRecord(raw)) return null;
    const pick = (key: string): string | null => (typeof raw[key] === 'string' ? (raw[key] as string) : null);
    return { original: pick('original'), signed: pick('signed'), certified: pick('certified'), pades: pick('pades') };
}

export function parseAutentiqueWebhookPayload(payload: unknown): ParsedAutentiqueWebhookEvent {
    if (!isRecord(payload) || !isRecord(payload.event)) {
        throw new AppError('Payload de webhook inválido.', 400, 'INVALID_WEBHOOK_PAYLOAD');
    }
    const event = payload.event;
    if (typeof event.id !== 'string' || !event.id || typeof event.type !== 'string' || !event.type || !isRecord(event.data)) {
        throw new AppError('Payload de webhook inválido.', 400, 'INVALID_WEBHOOK_PAYLOAD');
    }
    // A Autentique envia o recurso diretamente em `event.data` (ex.: data.object = "document").
    // Alguns exemplos antigos da documentação usam `event.data.object` como objeto aninhado; aceitamos os dois formatos.
    const nestedObject = isRecord(event.data.object) ? event.data.object : null;
    const object = nestedObject ?? event.data;
    const objectType = nestedObject ? (typeof nestedObject.object === 'string' ? nestedObject.object : '') : typeof event.data.object === 'string' ? event.data.object : '';
    let documentId: string | null = null;
    let signaturePublicId: string | null = null;
    let signature: AutentiqueSignaturePayload | null = null;
    let signatures: AutentiqueSignaturePayload[] = [];
    let files: AutentiqueDocumentPayload['files'] | null = null;

    if (objectType === 'document') {
        documentId = typeof object.id === 'string' ? object.id : null;
        if (Array.isArray(object.signatures)) {
            signatures = object.signatures
                .filter((item): item is Record<string, unknown> => isRecord(item) && isActionableWebhookSignature(item))
                .map(mapAutentiqueWebhookSignature)
                .filter((item): item is AutentiqueSignaturePayload => Boolean(item));
        }
        files = mapAutentiqueWebhookFiles(object.files);
        const sandbox = Boolean(object.sandbox);
        const sanitized: Record<string, unknown> = {
            id: event.id,
            type: event.type,
            createdAt: typeof event.created_at === 'string' ? event.created_at : null,
            objectType,
            documentId,
            sandbox,
            signaturePublicIds: signatures.map((item) => item.publicId),
        };
        return { eventId: event.id, eventType: event.type, documentId, signaturePublicId, signature, signatures, files, sanitizedPayload: sanitized };
    }

    if (objectType === 'signature') {
        signature = mapAutentiqueWebhookSignature(object);
        signaturePublicId = signature?.publicId ?? null;
        documentId = typeof object.document === 'string' ? object.document : null;
        const sanitized: Record<string, unknown> = {
            id: event.id,
            type: event.type,
            createdAt: typeof event.created_at === 'string' ? event.created_at : null,
            objectType,
            documentId,
            signaturePublicId,
        };
        return {
            eventId: event.id,
            eventType: event.type,
            documentId,
            signaturePublicId,
            signature,
            signatures: signature ? [signature] : [],
            files: null,
            sanitizedPayload: sanitized,
        };
    }

    const sanitized: Record<string, unknown> = {
        id: event.id,
        type: event.type,
        createdAt: typeof event.created_at === 'string' ? event.created_at : null,
        objectType: objectType || null,
        documentId: typeof object.document === 'string' ? object.document : null,
        signaturePublicId: typeof object.public_id === 'string' ? object.public_id : null,
    };
    return { eventId: event.id, eventType: event.type, documentId, signaturePublicId, signature, signatures, files, sanitizedPayload: sanitized };
}

export function verifyAutentiqueWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined, secret: string | undefined): boolean {
    if (!secret) return false;
    if (!signatureHeader) return false;
    const normalized = signatureHeader
        .trim()
        .replace(/^sha256=/i, '')
        .toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(normalized)) return false;
    const calculated = crypto.createHmac('sha256', secret).update(rawBody).digest();
    const received = Buffer.from(normalized, 'hex');
    return calculated.length === received.length && crypto.timingSafeEqual(calculated, received);
}

function sourceStatus(signature: AutentiqueSignaturePayload): DocumentSignatureSignerRecord['status'] {
    if (signature.signedAt) return 'signed';
    if (signature.rejectedAt) return 'rejected';
    if (signature.viewedAt) return 'viewed';
    return 'pending';
}

function mergeSignerStatus(current: DocumentSignatureSignerRecord['status'], incoming: DocumentSignatureSignerRecord['status']): DocumentSignatureSignerRecord['status'] {
    if (current === 'signed') return 'signed';
    if (current === 'rejected' && incoming !== 'signed' && incoming !== 'rejected') return 'rejected';
    if (incoming === 'failed') return 'failed';
    if (incoming === 'signed' || incoming === 'rejected') return incoming;
    if (incoming === 'viewed') return 'viewed';
    return current;
}

function deriveRequestStatus(signers: DocumentSignatureSignerRecord[]): DocumentSignatureStatus {
    if (signers.some((signer) => signer.status === 'rejected')) return 'rejected';
    if (signers.length > 0 && signers.every((signer) => signer.status === 'signed')) return 'signed';
    if (signers.some((signer) => signer.status === 'signed')) return 'partially_signed';
    return 'pending';
}

function errorMessage(error: unknown): string {
    if (error instanceof AppError) return error.message;
    if (error instanceof Error) {
        if (error.name === 'DrizzleQueryError' || error.message.startsWith('Failed query:')) {
            return 'Não foi possível salvar os dados da assinatura digital.';
        }
        return error.message;
    }
    return 'Erro desconhecido.';
}

function formatShortDate(date: Date): string {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

function targetIdOfRequest(request: DocumentSignatureRequestWithSigners['request']): string {
    if (request.targetType === 'clinical_evolution') return request.clinicalEvolutionId ?? '';
    if (request.targetType === 'patient_document') return request.patientDocumentId ?? '';
    return request.budgetContractId ?? '';
}

function targetEntityType(targetType: DocumentSignatureTargetType): string {
    if (targetType === 'clinical_evolution') return 'patient_clinical_evolution';
    if (targetType === 'patient_document') return 'patient_document';
    return 'patient_budget_contract';
}

function targetTimelineCategory(targetType: DocumentSignatureTargetType): 'clinical' | 'document' {
    return targetType === 'clinical_evolution' ? 'clinical' : 'document';
}

function targetLabel(targetType: DocumentSignatureTargetType): string {
    if (targetType === 'clinical_evolution') return 'evolução clínica';
    if (targetType === 'patient_document') return 'documento';
    return 'contrato do orçamento';
}

function buildSignatureMessage(signer: Pick<DocumentSignatureSignerRecord, 'name' | 'role' | 'signatureUrl'>, title: string): string | null {
    if (!signer.signatureUrl) return null;
    const firstName = signer.name.trim().split(/\s+/)[0] || signer.name;
    return signer.role === 'professional'
        ? `Olá, ${firstName}! O documento "${title}" está disponível para assinatura digital. Acesse seu link pessoal: ${signer.signatureUrl}\n\nSe você não reconhece esta solicitação, ignore esta mensagem.`
        : `Olá, ${firstName}! A ${env.CLINIC_NAME} enviou o documento "${title}" para assinatura digital. Acesse o link pessoal: ${signer.signatureUrl}\n\nSe você não reconhece esta solicitação, ignore esta mensagem.`;
}

function buildWaMeUrl(phone: string | null, message: string | null): string | null {
    if (!phone || !message) return null;
    const normalizedPhone = normalizeBrazilianPhone(phone) ?? phone.replace(/\D/g, '');
    if (!normalizedPhone) return null;
    return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}

export class DocumentSignatureService implements DocumentSignatureSummaryProvider, DocumentSignatureDeleteGuard {
    private readonly auditLogger: IAuditLogger;
    private readonly timelineRecorder: IPatientTimelineRecorder;
    private readonly patientAccessPolicy?: PatientAccessPolicy;
    private readonly webhookSecrets: string[];
    private readonly sandbox: boolean;
    private readonly now: () => Date;

    constructor(private readonly deps: DocumentSignatureServiceDeps) {
        this.auditLogger = deps.auditLogger ?? noopAuditLogger;
        this.timelineRecorder = deps.timelineRecorder ?? noopPatientTimelineRecorder;
        this.patientAccessPolicy = deps.patientAccessPolicy;
        this.webhookSecrets = (deps.webhookSecret ?? env.AUTENTIQUE_WEBHOOK_SECRET ?? '')
            .split(',')
            .map((secret) => secret.trim())
            .filter(Boolean);
        this.sandbox = deps.sandbox ?? env.AUTENTIQUE_SANDBOX === 'true';
        this.now = deps.now ?? (() => new Date());
    }

    private mapSigner(signer: DocumentSignatureSignerRecord, title: string): DocumentSignatureSignerDTO {
        return {
            id: signer.id,
            role: signer.role,
            name: signer.name,
            phoneLast4: signer.phoneLast4,
            status: signer.status,
            signatureUrl: signer.signatureUrl,
            waMeUrl: buildWaMeUrl(signer.phone, buildSignatureMessage(signer, title)),
            sentAt: signer.sentAt,
            viewedAt: signer.viewedAt,
            signedAt: signer.signedAt,
            rejectedAt: signer.rejectedAt,
            rejectionReason: signer.rejectionReason,
        };
    }

    private mapSummary(entry: DocumentSignatureRequestWithSigners, whatsappDeliveryMode: 'system' | 'wa_me'): DocumentSignatureSummaryDTO {
        const { request, signers } = entry;
        const targetId = targetIdOfRequest(request);
        return {
            id: request.id,
            targetType: request.targetType,
            targetId: targetId ?? '',
            documentType: request.documentType,
            method: request.method,
            status: request.status,
            title: request.title,
            originalFilename: request.originalFilename,
            autentiqueSandbox: request.autentiqueSandbox,
            whatsappDeliveryMode,
            signedAt: request.signedAt,
            lastError: request.lastError,
            createdAt: request.createdAt,
            updatedAt: request.updatedAt,
            files: {
                originalUrl: request.originalPdfUploadId ? buildUploadContentUrl(request.originalPdfUploadId) : null,
                signedUrl: request.signedFileUploadId ? buildUploadContentUrl(request.signedFileUploadId) : null,
                certificateUrl: request.certificateFileUploadId ? buildUploadContentUrl(request.certificateFileUploadId) : null,
            },
            signers: signers.map((signer) => this.mapSigner(signer, request.title)),
        };
    }

    private async isWhatsappNumberActive(): Promise<boolean> {
        const session = await this.deps.sessionsRepository.getOrCreateDefault();
        return session.desiredState !== 'logged_out' && (session.status === 'ready' || session.status === 'paused') && Boolean(session.connectedPhoneLast4);
    }

    private async getWhatsappDeliveryMode(): Promise<'system' | 'wa_me'> {
        return (await this.isWhatsappNumberActive()) ? 'system' : 'wa_me';
    }

    private async mapSummaryWithCurrentMode(entry: DocumentSignatureRequestWithSigners): Promise<DocumentSignatureSummaryDTO> {
        return this.mapSummary(entry, await this.getWhatsappDeliveryMode());
    }

    async getLatestSummary(patientId: string, targetType: DocumentSignatureTargetType, targetId: string): Promise<DocumentSignatureSummaryDTO | null> {
        const entry = await this.deps.repository.findLatestByTarget(targetType, targetId);
        if (!entry || entry.request.patientId !== patientId) return null;
        return this.mapSummaryWithCurrentMode(entry);
    }

    async getLatestSummaries(patientId: string, targetType: DocumentSignatureTargetType, targetIds: readonly string[]): Promise<Map<string, DocumentSignatureSummaryDTO>> {
        const entries = await this.deps.repository.findLatestByTargets(targetType, targetIds);
        const mode = await this.getWhatsappDeliveryMode();
        const result = new Map<string, DocumentSignatureSummaryDTO>();
        for (const entry of entries) {
            if (entry.request.patientId !== patientId) continue;
            const targetId = targetIdOfRequest(entry.request);
            if (targetId) result.set(targetId, this.mapSummary(entry, mode));
        }
        return result;
    }

    async assertCanUpdateTarget(
        _patientId: string,
        targetType: DocumentSignatureTargetType,
        targetId: string,
        tx?: TransactionClient,
    ): Promise<void> {
        const blocked = await this.deps.repository.hasBlockingSignature(targetType, targetId, tx);
        if (!blocked) return;
        const label = targetLabel(targetType);
        throw new AppError(
            `Este ${label} possui assinatura digital ativa ou concluída e não pode ser alterado.`,
            409,
            'DOCUMENT_SIGNATURE_LOCKED',
        );
    }

    async assertCanDeleteTarget(
        patientId: string,
        targetType: DocumentSignatureTargetType,
        targetId: string,
        options?: { allowSigned?: boolean; actorId?: string },
        tx?: TransactionClient,
    ): Promise<{ autentiqueDocumentIdToDelete: string | null } | void> {
        const blocked = await this.deps.repository.hasBlockingSignature(targetType, targetId, tx);
        if (!blocked) return;
        if (options?.allowSigned) {
            const active = await this.deps.repository.findActiveByTarget(targetType, targetId);
            return { autentiqueDocumentIdToDelete: active?.request.autentiqueDocumentId ?? null };
        }
        const label = targetLabel(targetType);
        await this.auditLogger.recordBestEffort({
            actorId: options?.actorId ?? null,
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: targetEntityType(targetType),
            entityId: targetId,
            subjectId: patientId,
            metadata: { reason: 'document_signature_locked' },
        });
        throw new AppError(
            `Este ${label} possui assinatura digital registrada ou pendente e não pode ser excluído sem a permissão específica para exclusão de documentos assinados.`,
            409,
            'DOCUMENT_SIGNATURE_LOCKED',
        );
    }

    async deleteExternalDocumentBestEffort(autentiqueDocumentId: string | null): Promise<void> {
        if (!autentiqueDocumentId) return;
        try {
            await this.deps.autentiqueClient.deleteDocument(autentiqueDocumentId);
        } catch (error) {
            logger.warn(
                { err: error, autentiqueDocumentId },
                '[DocumentSignatures] Falha ao remover documento na Autentique após exclusão do alvo.',
            );
        }
    }

    async releaseUploadsForDeletedTarget(
        patientId: string,
        targetType: DocumentSignatureTargetType,
        targetId: string,
        tx: TransactionClient,
    ): Promise<UploadStorageRef[]> {
        const uploadIds = await this.deps.repository.findUploadIdsByTarget(targetType, targetId, tx);
        const releasedRefs: UploadStorageRef[] = [];
        for (const uploadId of uploadIds) {
            const released = await this.deps.uploadsService.releaseUpload(
                {
                    uploadId,
                    expectedOwnerEntityType: 'patient',
                    expectedOwnerEntityId: patientId,
                },
                tx,
            );
            if (released) {
                releasedRefs.push(released);
            }
        }
        return releasedRefs;
    }

    async deleteReleasedUploads(refs: readonly UploadStorageRef[]): Promise<void> {
        for (const ref of refs) {
            await this.deps.uploadsService.deleteObjectAfterCommit(ref);
        }
    }

    private async getPermissions(actorId: string): Promise<readonly string[]> {
        return this.deps.userPermissionsProvider.getPermissions(actorId);
    }

    private assertDocumentPermission(permissions: readonly string[], mode: 'view' | 'mutate'): void {
        const allowed =
            permissions.includes(PERMISSIONS.ALL) ||
            (mode === 'view'
                ? permissions.includes(PERMISSIONS.MEDICAL_RECORDS_SHOW) || permissions.includes(PERMISSIONS.MEDICAL_RECORDS_UPDATE)
                : permissions.includes(PERMISSIONS.MEDICAL_RECORDS_UPDATE));
        if (!allowed) {
            throw new AppError('Acesso negado. Você não possui permissão para gerenciar a assinatura deste documento.', 403);
        }
    }

    private assertEvolutionPermission(permissions: readonly string[], mode: 'view' | 'mutate'): void {
        const readPermissions = [
            PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW,
            PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_DEPARTMENT,
            PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_ALL,
            PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE,
            PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL,
            PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE,
            PERMISSIONS.MEDICAL_RECORDS_SHOW,
            PERMISSIONS.MEDICAL_RECORDS_UPDATE,
        ];
        const mutatePermissions = [
            PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE,
            PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL,
            PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE,
            PERMISSIONS.MEDICAL_RECORDS_UPDATE,
        ];
        const allowed =
            permissions.includes(PERMISSIONS.ALL) ||
            (mode === 'view' ? readPermissions.some((p) => permissions.includes(p)) : mutatePermissions.some((p) => permissions.includes(p)));
        if (!allowed) {
            throw new AppError('Acesso negado. Você não possui permissão para gerenciar a assinatura desta evolução clínica.', 403);
        }
    }

    private async loadPatient(patientId: string): Promise<Patient> {
        const patient = await this.deps.patientsRepository.findById(patientId);
        if (!patient) throw new AppError('Paciente não encontrado.', 404);
        return patient;
    }

    private async loadDocumentTarget(
        patientId: string,
        documentId: string,
        actorId: string,
        mode: 'view' | 'mutate',
    ): Promise<{ patient: Patient; document: PatientDocumentItem }> {
        const permissions = await this.getPermissions(actorId);
        this.assertDocumentPermission(permissions, mode);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, `document_signature_${mode}`);
        const patient = await this.loadPatient(patientId);
        const document = await this.deps.documentsRepository.findById(patientId, documentId);
        if (!document) throw new AppError('Documento não encontrado.', 404);
        if (mode === 'mutate' && !permissions.includes(PERMISSIONS.ALL) && document.professional.id !== actorId) {
            throw new AppError('Acesso negado. Apenas o profissional autor do documento pode alterar sua assinatura.', 403);
        }
        return { patient, document };
    }

    private async loadEvolutionTarget(
        patientId: string,
        evolutionId: string,
        actorId: string,
        mode: 'view' | 'mutate',
    ): Promise<{ patient: Patient; evolution: PatientClinicalEvolutionView }> {
        const permissions = await this.getPermissions(actorId);
        this.assertEvolutionPermission(permissions, mode);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, `evolution_signature_${mode}`);
        const patient = await this.loadPatient(patientId);
        const evolution = await this.deps.evolutionsRepository.findByIdAndPatientId(evolutionId, patientId);
        if (!evolution) throw new AppError('Evolução clínica não encontrada.', 404);

        const hasGlobalUpdate = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL);
        if (this.deps.userDepartmentsRepository) {
            const { policy } = await resolveEvolutionReadPolicy(
                {
                    userPermissionsProvider: this.deps.userPermissionsProvider,
                    userDepartmentsRepository: this.deps.userDepartmentsRepository,
                    auditLogger: this.auditLogger,
                    grantsRepository: this.deps.evolutionGrantsRepository,
                },
                actorId,
                patientId,
                `evolution_signature_${mode}`,
            );
            if (
                !canReadEvolution(
                    {
                        authorId: evolution.author?.id ?? null,
                        departmentId: evolution.department?.id ?? null,
                    },
                    policy,
                )
            ) {
                throw new AppError('Acesso negado. Você não possui permissão para acessar esta evolução clínica.', 403);
            }
        } else if (!hasGlobalUpdate && evolution.author?.id !== actorId) {
            throw new AppError('Acesso negado. Você não possui permissão para acessar esta evolução clínica.', 403);
        }
        if (mode === 'mutate' && !hasGlobalUpdate && evolution.author?.id !== actorId) {
            throw new AppError('Acesso negado. Apenas o autor da evolução clínica ou um administrador pode alterar sua assinatura.', 403);
        }
        return { patient, evolution };
    }

    private assertDocumentEligible(document: PatientDocumentItem): void {
        if (document.type === 'medical_certificate') {
            throw new AppError('Atestado médico não está disponível para assinatura digital nesta versão.', 400, 'DOCUMENT_NOT_ELIGIBLE');
        }
        if (document.type === 'prescription' && 'prescriptionKind' in document.payload && document.payload.prescriptionKind !== 'simple') {
            throw new AppError('Receituário de controle especial não está disponível para assinatura digital nesta versão.', 400, 'DOCUMENT_NOT_ELIGIBLE');
        }
    }

    private resolvePatientSigner(patient: Patient): ResolvedSigner {
        const now = this.now();
        const guardianRequired = patient.isIncapable === true || isMinorBirthDate(patient.birthDate, now);
        if (guardianRequired) {
            const name = patient.legalGuardianName?.trim();
            if (!name) {
                throw new AppError('Cadastre o nome do responsável legal do paciente antes de solicitar a assinatura.', 400, 'GUARDIAN_REQUIRED');
            }
            const normalizedPhone = normalizeBrazilianPhone(patient.legalGuardianPhone);
            if (!normalizedPhone) {
                throw new AppError('O responsável legal não possui um telefone válido com DDD cadastrado.', 400, 'PHONE_INVALID');
            }
            return {
                role: 'guardian',
                name,
                phone: normalizedPhone,
                phoneLast4: getPhoneLast4(normalizedPhone),
                professionalUserId: null,
                normalizedPhone,
                pdfLine: { name, detail: patient.fullName, caption: ROLE_LABELS.guardian },
            };
        }
        const normalizedPhone = normalizeBrazilianPhone(patient.phone);
        if (!normalizedPhone) {
            throw new AppError('O paciente não possui um telefone válido com DDD cadastrado.', 400, 'PHONE_INVALID');
        }
        return {
            role: 'patient',
            name: patient.fullName,
            phone: normalizedPhone,
            phoneLast4: getPhoneLast4(normalizedPhone),
            professionalUserId: null,
            normalizedPhone,
            pdfLine: { name: patient.fullName, detail: null, caption: ROLE_LABELS.patient },
        };
    }

    private async resolveProfessionalSigner(userId: string | null, fallbackName: string, fallbackCouncil: string | null): Promise<ResolvedSigner> {
        if (!userId) {
            throw new AppError('Não foi possível identificar o profissional responsável pelo documento.', 400, 'PROFESSIONAL_NOT_FOUND');
        }
        const user = await this.deps.usersRepository.findById(userId);
        if (!user) {
            throw new AppError('Profissional responsável não encontrado.', 400, 'PROFESSIONAL_NOT_FOUND');
        }
        const normalizedPhone = normalizeBrazilianPhone(user.phone);
        if (!normalizedPhone) {
            throw new AppError('O profissional responsável não possui um telefone válido com DDD cadastrado.', 400, 'PHONE_INVALID');
        }
        const name = `${user.firstName} ${user.lastName}`.trim() || fallbackName;
        return {
            role: 'professional',
            name,
            phone: normalizedPhone,
            phoneLast4: getPhoneLast4(normalizedPhone),
            professionalUserId: user.id,
            normalizedPhone,
            pdfLine: { name, detail: fallbackCouncil, caption: ROLE_LABELS.professional },
        };
    }

    private async resolveDocumentSigners(document: PatientDocumentItem): Promise<ResolvedSigner[]> {
        this.assertDocumentEligible(document);
        const professional = await this.resolveProfessionalSigner(document.professional.id, document.professional.name, document.professional.council);
        return [professional];
    }

    private async resolveEvolutionSigners(patient: Patient, evolution: PatientClinicalEvolutionView, includeProfessionalSignature: boolean): Promise<ResolvedSigner[]> {
        const signers: ResolvedSigner[] = [this.resolvePatientSigner(patient)];
        if (includeProfessionalSignature) {
            const authorId = evolution.author?.id ?? null;
            const professional = await this.resolveProfessionalSigner(authorId, evolution.author?.name ?? 'Profissional da equipe', null);
            signers.push(professional);
        }
        return signers;
    }

    private toPersistenceSigner(signer: ResolvedSigner): CreateSignatureSignerPersistenceInput {
        return {
            role: signer.role,
            name: signer.name,
            phone: signer.phone,
            phoneLast4: signer.phoneLast4,
            professionalUserId: signer.professionalUserId,
        };
    }

    private async sendWhatsappLink(entry: DocumentSignatureRequestWithSigners, signer: DocumentSignatureSignerRecord): Promise<void> {
        if (!signer.phone || !signer.signatureUrl) {
            throw new AppError('Link ou telefone do signatário indisponível.', 400, 'SIGNATURE_LINK_MISSING');
        }
        const text = buildSignatureMessage(signer, entry.request.title);
        if (!text) {
            throw new AppError('Link de assinatura do signatário indisponível.', 400, 'SIGNATURE_LINK_MISSING');
        }
        const encryptedPayload = encryptWhatsappPayload({ phone: signer.phone, text });
        const recipientType = signer.role === 'professional' ? 'signature_professional' : signer.role === 'guardian' ? 'signature_guardian' : 'signature_patient';
        const created = await this.deps.outboxRepository.enqueue({
            patientId: entry.request.patientId,
            category: 'alert',
            priority: 1,
            idempotencyKey: `document_signature:${entry.request.id}:${signer.id}:${crypto.randomUUID().slice(0, 8)}`,
            recipientType,
            encryptedPayload,
            scheduledFor: this.now(),
            expiresAt: null,
            maxAttempts: 2,
            createdById: entry.request.createdById,
        });
        if (!created) {
            throw new AppError('Não foi possível enfileirar o envio pelo WhatsApp.', 500);
        }
        await this.deps.repository.updateSigner(signer.id, { sentAt: this.now() });
    }

    private async enqueueLinksForSigners(
        entry: DocumentSignatureRequestWithSigners,
        signers: DocumentSignatureSignerRecord[],
    ): Promise<{ sent: number; failed: number; lastError: string | null }> {
        let sent = 0;
        let failed = 0;
        let lastError: string | null = null;
        for (const signer of signers) {
            try {
                await this.sendWhatsappLink(entry, signer);
                sent += 1;
            } catch (error) {
                failed += 1;
                lastError = errorMessage(error);
                logger.warn({ err: error, requestId: entry.request.id, signerId: signer.id }, '[DocumentSignatures] Falha ao enfileirar link de assinatura no WhatsApp.');
            }
        }
        return { sent, failed, lastError };
    }

    private async recordRequestedAuditAndTimeline(
        entry: DocumentSignatureRequestWithSigners,
        actorId: string,
        targetType: DocumentSignatureTargetType,
        targetId: string,
    ): Promise<void> {
        const entityType = targetEntityType(targetType);
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_REQUESTED,
            entityType,
            entityId: targetId,
            subjectId: entry.request.patientId,
            metadata: {
                requestId: entry.request.id,
                method: entry.request.method,
                documentType: entry.request.documentType,
                signerCount: entry.signers.length,
                sandbox: entry.request.autentiqueSandbox,
            },
        });
        await this.timelineRecorder.record({
            patientId: entry.request.patientId,
            actorId,
            category: targetTimelineCategory(targetType),
            visibility: 'clinical',
            action: PATIENT_TIMELINE_ACTIONS.DOCUMENT_SIGNATURE_REQUESTED,
            title: 'Assinatura digital solicitada',
            summary: `${entry.request.title} foi enviado para assinatura digital.`,
            entityType: 'document_signature_request',
            entityId: entry.request.id,
            metadata: { targetType, targetId, method: entry.request.method },
            occurredAt: this.now(),
        });
    }

    private async loadBudgetContractTarget(
        patientId: string,
        budgetId: string,
        actorId: string,
        mode: 'view' | 'mutate',
    ): Promise<{ patient: Patient; contract: PatientBudgetContractRow; responsibleProfessionalId: string | null }> {
        if (!this.deps.budgetContractsRepository) {
            throw new AppError('Serviço de contratos de orçamento não configurado.', 500, 'BUDGET_CONTRACT_UNAVAILABLE');
        }
        const permissions = await this.getPermissions(actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, `budget_contract_signature_${mode}`);
        const patient = await this.loadPatient(patientId);
        const context = await this.deps.budgetContractsRepository.findAccessContextByBudgetId(patientId, budgetId);
        if (!context) {
            throw new AppError('Contrato não encontrado para este orçamento.', 404);
        }
        const capabilities = resolveBudgetCapabilities(context.budget, actorId, permissions);
        const allowed = mode === 'view' ? capabilities.canView : capabilities.canManage;
        if (!allowed) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_budget_contract',
                entityId: context.contractId,
                subjectId: patientId,
                metadata: { reason: 'budget_contract_signature_scope_denied', mode },
            });
            throw new AppError('Acesso negado. Você não possui permissão ou vínculo para acessar a assinatura deste contrato.', 403);
        }
        return { patient, contract: context.contract, responsibleProfessionalId: context.budget.responsibleProfessionalId };
    }

    private async resolveBudgetContractSigners(
        patient: Patient,
        contract: PatientBudgetContractRow,
        responsibleProfessionalId: string | null,
    ): Promise<ResolvedSigner[]> {
        const snapshot = contract.snapshot;
        const signers: ResolvedSigner[] = [];
        const now = this.now();

        if (contract.allowPatientSignature) {
            const guardianRequired = patient.isIncapable === true || isMinorBirthDate(patient.birthDate, now);
            if (guardianRequired) {
                const guardianName = snapshot.guardian.name.trim();
                if (!guardianName) {
                    throw new AppError('Informe o nome do responsável legal no contrato antes de solicitar a assinatura.', 400, 'GUARDIAN_REQUIRED');
                }
                const normalizedPhone = normalizeBrazilianPhone(snapshot.guardian.phone);
                if (!normalizedPhone) {
                    throw new AppError('Informe um telefone válido com DDD para o responsável legal no contrato.', 400, 'PHONE_INVALID');
                }
                signers.push({
                    role: 'guardian',
                    name: guardianName,
                    phone: normalizedPhone,
                    phoneLast4: getPhoneLast4(normalizedPhone),
                    professionalUserId: null,
                    normalizedPhone,
                    pdfLine: {
                        name: guardianName,
                        detail: `Responsável por ${snapshot.patient.name.trim() || patient.fullName}`,
                        caption: ROLE_LABELS.guardian,
                    },
                });
            } else {
                const patientName = snapshot.patient.name.trim() || patient.fullName;
                const normalizedPhone = normalizeBrazilianPhone(snapshot.patient.phone) ?? normalizeBrazilianPhone(patient.phone);
                if (!normalizedPhone) {
                    throw new AppError('Informe um telefone válido com DDD para o paciente no contrato antes de solicitar a assinatura.', 400, 'PHONE_INVALID');
                }
                signers.push({
                    role: 'patient',
                    name: patientName,
                    phone: normalizedPhone,
                    phoneLast4: getPhoneLast4(normalizedPhone),
                    professionalUserId: null,
                    normalizedPhone,
                    pdfLine: {
                        name: patientName,
                        detail: snapshot.patient.cpf.trim() ? `CPF: ${formatCpf(snapshot.patient.cpf)}` : null,
                        caption: ROLE_LABELS.patient,
                    },
                });
            }
        }

        if (contract.allowProfessionalSignature) {
            if (!responsibleProfessionalId) {
                throw new AppError('Não foi possível identificar o profissional responsável pelo orçamento.', 400, 'PROFESSIONAL_NOT_FOUND');
            }
            const user = await this.deps.usersRepository.findById(responsibleProfessionalId);
            if (!user) {
                throw new AppError('Profissional responsável pelo orçamento não encontrado.', 400, 'PROFESSIONAL_NOT_FOUND');
            }
            const normalizedPhone = normalizeBrazilianPhone(user.phone);
            if (!normalizedPhone) {
                throw new AppError('O profissional responsável não possui um telefone válido com DDD cadastrado.', 400, 'PHONE_INVALID');
            }
            const name = snapshot.professional.name.trim() || `${user.firstName} ${user.lastName}`.trim();
            const detailParts = [
                snapshot.professional.councilRegistration.trim(),
                snapshot.professional.cpf.trim() ? `CPF: ${formatCpf(snapshot.professional.cpf)}` : null,
            ].filter(Boolean);
            signers.push({
                role: 'professional',
                name,
                phone: normalizedPhone,
                phoneLast4: getPhoneLast4(normalizedPhone),
                professionalUserId: user.id,
                normalizedPhone,
                pdfLine: {
                    name,
                    detail: detailParts.length > 0 ? detailParts.join(' • ') : null,
                    caption: ROLE_LABELS.professional,
                },
            });
        }

        if (signers.length === 0) {
            throw new AppError('Habilite a assinatura digital do paciente e/ou do profissional no contrato antes de solicitar a assinatura.', 400, 'SIGNATURE_SIGNERS_REQUIRED');
        }
        return signers;
    }

    async createForBudgetContract(patientId: string, budgetId: string, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { patient, contract, responsibleProfessionalId } = await this.loadBudgetContractTarget(patientId, budgetId, actorId, 'mutate');
        const signers = await this.resolveBudgetContractSigners(patient, contract, responsibleProfessionalId);
        const number = contract.snapshot.budget?.number ?? '';
        const title = `${contract.title}${number ? ` — Orçamento #${number}` : ''}`.slice(0, 255);
        return this.createAutentiqueRequest({
            patient,
            actorId,
            targetType: 'budget_contract',
            targetId: contract.id,
            documentType: 'budget_contract',
            title,
            originalFilename: `contrato-orcamento-${number || contract.id.slice(0, 8)}.pdf`,
            signers,
            renderPdf: (signatures) =>
                renderBudgetContractPdf({
                    title: contract.title,
                    content: contract.content,
                    snapshot: contract.snapshot,
                    signatures,
                }),
        });
    }

    async getForBudgetContract(patientId: string, budgetId: string, actorId: string): Promise<DocumentSignatureSummaryDTO | null> {
        assertActorId(actorId);
        const { contract } = await this.loadBudgetContractTarget(patientId, budgetId, actorId, 'view');
        return this.getLatestSummary(patientId, 'budget_contract', contract.id);
    }

    async uploadSignedForBudgetContract(patientId: string, budgetId: string, uploadId: string, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { contract } = await this.loadBudgetContractTarget(patientId, budgetId, actorId, 'mutate');
        const number = contract.snapshot.budget?.number ?? '';
        const title = `${contract.title}${number ? ` — Orçamento #${number}` : ''}`.slice(0, 255);
        return this.createUploadedRequest({
            patientId,
            documentId: null,
            evolutionId: null,
            budgetContractId: contract.id,
            targetType: 'budget_contract',
            documentType: 'budget_contract',
            title,
            uploadId,
            actorId,
        });
    }

    async createForDocument(patientId: string, documentId: string, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { patient, document } = await this.loadDocumentTarget(patientId, documentId, actorId, 'mutate');
        return this.createAutentiqueRequest({
            patient,
            actorId,
            targetType: 'patient_document',
            targetId: document.id,
            documentType: document.type,
            title: document.title,
            originalFilename: `documento-${document.id.slice(0, 8)}.pdf`,
            signers: await this.resolveDocumentSigners(document),
            renderPdf: (signatures) => renderPatientDocumentPdf({ patient, document, signatures }),
        });
    }

    async createForEvolution(patientId: string, evolutionId: string, includeProfessionalSignature: boolean, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { patient, evolution } = await this.loadEvolutionTarget(patientId, evolutionId, actorId, 'mutate');
        const signers = await this.resolveEvolutionSigners(patient, evolution, includeProfessionalSignature);
        const title = `Evolução clínica — ${formatShortDate(evolution.occurredAt)}`;
        return this.createAutentiqueRequest({
            patient,
            actorId,
            targetType: 'clinical_evolution',
            targetId: evolution.id,
            documentType: 'clinical_evolution',
            title,
            originalFilename: `evolucao-${evolution.id.slice(0, 8)}.pdf`,
            signers,
            renderPdf: (signatures) => renderClinicalEvolutionPdf({ patient, evolution, signatures }),
        });
    }

    private async createAutentiqueRequest(input: {
        patient: Patient;
        actorId: string;
        targetType: DocumentSignatureTargetType;
        targetId: string;
        documentType: string;
        title: string;
        originalFilename: string;
        signers: ResolvedSigner[];
        renderPdf: (signatures: PdfSignatureLine[]) => Promise<Buffer>;
    }): Promise<DocumentSignatureSummaryDTO> {
        const active = await this.deps.repository.findActiveByTarget(input.targetType, input.targetId);
        if (active) {
            throw new AppError('Já existe uma solicitação de assinatura em andamento para este documento.', 409, 'DOCUMENT_SIGNATURE_ACTIVE');
        }
        if (!this.deps.autentiqueClient.isConfigured()) {
            throw new AppError('Integração com a Autentique não configurada. Defina AUTENTIQUE_API_TOKEN no servidor.', 503, 'DOCUMENT_SIGNATURE_NOT_CONFIGURED');
        }

        const pdf = await input.renderPdf(input.signers.map((signer) => signer.pdfLine));
        let entry: DocumentSignatureRequestWithSigners;
        try {
            entry = await this.deps.repository.createRequest(
                {
                    patientId: input.patient.id,
                    targetType: input.targetType,
                    clinicalEvolutionId: input.targetType === 'clinical_evolution' ? input.targetId : null,
                    patientDocumentId: input.targetType === 'patient_document' ? input.targetId : null,
                    budgetContractId: input.targetType === 'budget_contract' ? input.targetId : null,
                    documentType: input.documentType,
                    method: 'autentique',
                    status: 'creating',
                    title: input.title,
                    originalFilename: input.originalFilename,
                    autentiqueSandbox: this.sandbox,
                    createdById: input.actorId,
                },
                input.signers.map((signer) => this.toPersistenceSigner(signer)),
            );
        } catch (error) {
            const pgCode =
                typeof error === 'object' && error !== null
                    ? ((error as { code?: unknown; cause?: { code?: unknown } }).code ?? (error as { cause?: { code?: unknown } }).cause?.code)
                    : undefined;
            if (pgCode === '23505') {
                throw new AppError('Já existe uma solicitação de assinatura em andamento para este documento.', 409, 'DOCUMENT_SIGNATURE_ACTIVE');
            }
            throw error;
        }

        let createdDocumentId: string;
        let createdSignatures: AutentiqueSignaturePayload[];
        try {
            const originalUpload = await this.deps.uploadsService.storeGeneratedFile({
                purpose: 'document_signature_file',
                patientId: input.patient.id,
                actorId: input.actorId,
                originalFilename: input.originalFilename,
                mimeType: 'application/pdf',
                buffer: pdf,
            });
            await this.deps.repository.updateRequest(entry.request.id, { originalPdfUploadId: originalUpload.id });
            const created = await this.deps.autentiqueClient.createDocument({
                name: input.title,
                pdf,
                filename: input.originalFilename,
                signers: input.signers.map((signer) => ({ name: signer.name })),
                sandbox: this.sandbox,
            });
            createdDocumentId = created.id;
            createdSignatures = created.signatures;
        } catch (error) {
            const message = errorMessage(error);
            await this.deps.repository.updateRequest(entry.request.id, { status: 'failed', lastError: message.slice(0, 1000) });
            await this.auditLogger.recordBestEffort({
                actorId: input.actorId,
                action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_FAILED,
                status: 'failure',
                entityType: targetEntityType(input.targetType),
                entityId: input.targetId,
                subjectId: input.patient.id,
                metadata: { requestId: entry.request.id, error: message.slice(0, 300) },
            });
            throw error;
        }

        let linkError: string | null = null;
        await this.deps.repository.updateRequest(entry.request.id, {
            status: 'pending',
            autentiqueDocumentId: createdDocumentId,
            lastError: null,
        });

        for (let index = 0; index < entry.signers.length; index += 1) {
            const signer = entry.signers[index];
            const apiSignature = createdSignatures[index];
            let signatureUrl: string | null = apiSignature?.shortLink ?? null;
            const publicId = apiSignature?.publicId ?? null;
            if (publicId && !signatureUrl) {
                try {
                    signatureUrl = await this.deps.autentiqueClient.createLinkToSignature(publicId);
                } catch (error) {
                    linkError = errorMessage(error);
                }
            }
            await this.deps.repository.updateSigner(signer.id, {
                autentiqueSignaturePublicId: publicId,
                signatureUrl,
                status: apiSignature ? sourceStatus(apiSignature) : 'pending',
                signedAt: apiSignature?.signedAt ?? null,
                rejectedAt: apiSignature?.rejectedAt ?? null,
                viewedAt: apiSignature?.viewedAt ?? null,
                rejectionReason: apiSignature?.rejectionReason ?? null,
            });
        }

        entry = (await this.deps.repository.findById(entry.request.id)) ?? entry;
        if (!linkError && entry.signers.some((signer) => !signer.signatureUrl)) {
            linkError = 'Não foi possível gerar o link de assinatura de todos os signatários.';
        }
        const deliveryMode = await this.getWhatsappDeliveryMode();
        let enqueueResult: { sent: number; failed: number; lastError: string | null } = { sent: 0, failed: 0, lastError: null };
        if (deliveryMode === 'system') {
            enqueueResult = await this.enqueueLinksForSigners(
                entry,
                entry.signers.filter((signer) => signer.signatureUrl),
            );
        }
        const combinedError = linkError ?? (enqueueResult.failed > 0 ? `Link gerado, mas o envio pelo WhatsApp falhou: ${enqueueResult.lastError ?? 'erro desconhecido'}` : null);
        if (combinedError) {
            await this.deps.repository.updateRequest(entry.request.id, { lastError: combinedError.slice(0, 1000) });
        }
        await this.recordRequestedAuditAndTimeline(entry, input.actorId, input.targetType, input.targetId);
        const refreshed = (await this.deps.repository.findById(entry.request.id)) ?? entry;
        return this.mapSummaryWithCurrentMode(refreshed);
    }

    async uploadSignedForDocument(patientId: string, documentId: string, uploadId: string, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { document } = await this.loadDocumentTarget(patientId, documentId, actorId, 'mutate');
        this.assertDocumentEligible(document);
        return this.createUploadedRequest({
            patientId,
            documentId: document.id,
            evolutionId: null,
            targetType: 'patient_document',
            documentType: document.type,
            title: document.title,
            uploadId,
            actorId,
        });
    }

    async uploadSignedForEvolution(patientId: string, evolutionId: string, uploadId: string, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { evolution } = await this.loadEvolutionTarget(patientId, evolutionId, actorId, 'mutate');
        return this.createUploadedRequest({
            patientId,
            documentId: null,
            evolutionId: evolution.id,
            targetType: 'clinical_evolution',
            documentType: 'clinical_evolution',
            title: `Evolução clínica — ${formatShortDate(evolution.occurredAt)}`,
            uploadId,
            actorId,
        });
    }

    private async createUploadedRequest(input: {
        patientId: string;
        documentId: string | null;
        evolutionId: string | null;
        budgetContractId?: string | null;
        targetType: DocumentSignatureTargetType;
        documentType: string;
        title: string;
        uploadId: string;
        actorId: string;
    }): Promise<DocumentSignatureSummaryDTO> {
        const targetId = input.documentId ?? input.evolutionId ?? input.budgetContractId;
        if (!targetId) throw new AppError('Documento alvo inválido.', 400);
        const active = await this.deps.repository.findActiveByTarget(input.targetType, targetId);
        if (active) {
            throw new AppError('Cancele a solicitação de assinatura pendente antes de enviar um arquivo assinado.', 409, 'DOCUMENT_SIGNATURE_ACTIVE');
        }
        const latest = await this.deps.repository.findLatestByTarget(input.targetType, targetId);
        if (latest?.request.status === 'signed' && latest.request.method === 'autentique') {
            throw new AppError('Este documento já foi assinado pela Autentique e não pode ser substituído por upload.', 409, 'DOCUMENT_SIGNATURE_ALREADY_SIGNED');
        }
        const persistUploadedRequest = async (tx?: TransactionClient) => {
            const claimParams = {
                uploadId: input.uploadId,
                actorId: input.actorId,
                expectedPurpose: 'document_signature_file' as const,
                ownerEntityType: 'patient' as const,
                ownerEntityId: input.patientId,
            };
            const claimed = tx ? await this.deps.uploadsService.claimUpload(claimParams, tx) : await this.deps.uploadsService.claimUpload(claimParams);
            const created = await this.deps.repository.createRequest(
                {
                    patientId: input.patientId,
                    targetType: input.targetType,
                    clinicalEvolutionId: input.evolutionId,
                    patientDocumentId: input.documentId,
                    budgetContractId: input.budgetContractId ?? null,
                    documentType: input.documentType,
                    method: 'upload',
                    status: 'signed',
                    title: input.title,
                    originalFilename: claimed.originalFilename,
                    autentiqueSandbox: false,
                    signedFileUploadId: claimed.id,
                    signedAt: this.now(),
                    createdById: input.actorId,
                },
                [],
                tx,
            );
            return { claimed, entry: created };
        };
        const { claimed, entry } = this.deps.repository.transaction
            ? await this.deps.repository.transaction((tx) => persistUploadedRequest(tx))
            : await persistUploadedRequest();
        const entityType = targetEntityType(input.targetType);
        await this.auditLogger.recordBestEffort({
            actorId: input.actorId,
            action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_UPLOADED,
            entityType,
            entityId: targetId,
            subjectId: input.patientId,
            metadata: {
                requestId: entry.request.id,
                uploadId: claimed.id,
                originalFilename: claimed.originalFilename,
                mimeType: claimed.mimeType,
                sizeBytes: claimed.sizeBytes,
                replacedRequestId: latest?.request.id ?? null,
            },
        });
        await this.timelineRecorder.record({
            patientId: input.patientId,
            actorId: input.actorId,
            category: targetTimelineCategory(input.targetType),
            visibility: 'clinical',
            action: PATIENT_TIMELINE_ACTIONS.DOCUMENT_SIGNATURE_UPLOADED,
            title: 'Documento assinado anexado',
            summary: `${input.title} recebeu o arquivo assinado ${claimed.originalFilename}.`,
            entityType: 'document_signature_request',
            entityId: entry.request.id,
            metadata: { targetType: input.targetType, targetId },
            occurredAt: this.now(),
        });
        return this.mapSummaryWithCurrentMode(entry);
    }

    async getForDocument(patientId: string, documentId: string, actorId: string): Promise<DocumentSignatureSummaryDTO | null> {
        assertActorId(actorId);
        await this.loadDocumentTarget(patientId, documentId, actorId, 'view');
        return this.getLatestSummary(patientId, 'patient_document', documentId);
    }

    async getForEvolution(patientId: string, evolutionId: string, actorId: string): Promise<DocumentSignatureSummaryDTO | null> {
        assertActorId(actorId);
        await this.loadEvolutionTarget(patientId, evolutionId, actorId, 'view');
        return this.getLatestSummary(patientId, 'clinical_evolution', evolutionId);
    }

    private async loadLatestForMutation(
        targetType: DocumentSignatureTargetType,
        patientId: string,
        targetId: string,
        actorId: string,
    ): Promise<{ entry: DocumentSignatureRequestWithSigners; permissions: readonly string[]; resolvedTargetId: string }> {
        let resolvedTargetId = targetId;
        if (targetType === 'patient_document') {
            await this.loadDocumentTarget(patientId, targetId, actorId, 'mutate');
        } else if (targetType === 'clinical_evolution') {
            await this.loadEvolutionTarget(patientId, targetId, actorId, 'mutate');
        } else {
            const { contract } = await this.loadBudgetContractTarget(patientId, targetId, actorId, 'mutate');
            resolvedTargetId = contract.id;
        }
        const entry = await this.deps.repository.findLatestByTarget(targetType, resolvedTargetId);
        if (!entry || entry.request.patientId !== patientId) {
            throw new AppError('Nenhuma solicitação de assinatura encontrada para este documento.', 404, 'DOCUMENT_SIGNATURE_NOT_FOUND');
        }
        return { entry, permissions: await this.getPermissions(actorId), resolvedTargetId };
    }

    private async resendEntry(
        entry: DocumentSignatureRequestWithSigners,
        actorId: string,
        targetType: DocumentSignatureTargetType,
        targetId: string,
    ): Promise<DocumentSignatureSummaryDTO> {
        if (entry.request.method !== 'autentique' || !entry.request.autentiqueDocumentId) {
            throw new AppError('Apenas solicitações criadas na Autentique podem ter links reenviados.', 400, 'DOCUMENT_SIGNATURE_NOT_RESENDABLE');
        }
        if (!SIGNATURE_ACTIVE_STATUSES.includes(entry.request.status)) {
            throw new AppError('Esta solicitação não está mais pendente de assinatura.', 409, 'DOCUMENT_SIGNATURE_NOT_PENDING');
        }
        const pendingSigners = entry.signers.filter((signer) => signer.status === 'pending' || signer.status === 'viewed');
        if (pendingSigners.length === 0) {
            throw new AppError('Não há signatários pendentes para reenviar.', 400, 'NO_PENDING_SIGNERS');
        }
        for (const signer of pendingSigners) {
            if (!signer.signatureUrl && signer.autentiqueSignaturePublicId) {
                try {
                    const url = await this.deps.autentiqueClient.createLinkToSignature(signer.autentiqueSignaturePublicId);
                    await this.deps.repository.updateSigner(signer.id, { signatureUrl: url });
                } catch (error) {
                    logger.warn({ err: error, signerId: signer.id }, '[DocumentSignatures] Falha ao regenerar link de assinatura.');
                }
            }
        }
        const refreshed = (await this.deps.repository.findById(entry.request.id)) ?? entry;
        if ((await this.getWhatsappDeliveryMode()) === 'wa_me') {
            if (refreshed.signers.some((signer) => (signer.status === 'pending' || signer.status === 'viewed') && !signer.signatureUrl)) {
                throw new AppError('Não foi possível gerar os links de assinatura. Tente atualizar o status.', 502, 'SIGNATURE_LINK_MISSING');
            }
            return this.mapSummaryWithCurrentMode(refreshed);
        }
        const pendingWithLinks = refreshed.signers.filter((signer) => (signer.status === 'pending' || signer.status === 'viewed') && signer.signatureUrl);
        const result = await this.enqueueLinksForSigners(refreshed, pendingWithLinks);
        await this.auditLogger.recordBestEffort({
            actorId,
            action: result.sent > 0 ? AUDIT_ACTIONS.DOCUMENT_SIGNATURE_SENT : AUDIT_ACTIONS.DOCUMENT_SIGNATURE_FAILED,
            status: result.failed > 0 && result.sent === 0 ? 'failure' : 'success',
            entityType: targetEntityType(targetType),
            entityId: targetId,
            subjectId: refreshed.request.patientId,
            metadata: { requestId: refreshed.request.id, sent: result.sent, failed: result.failed },
        });
        if (result.failed > 0) {
            await this.deps.repository.updateRequest(refreshed.request.id, {
                lastError: `Falha ao reenviar pelo WhatsApp: ${result.lastError ?? 'erro desconhecido'}`.slice(0, 1000),
            });
        } else if (result.sent > 0) {
            await this.deps.repository.updateRequest(refreshed.request.id, { lastError: null });
        }
        if (result.sent === 0 && refreshed.signers.some((signer) => !signer.signatureUrl)) {
            throw new AppError('Não foi possível gerar os links de assinatura. Tente atualizar o status.', 502, 'SIGNATURE_LINK_MISSING');
        }
        return this.mapSummaryWithCurrentMode((await this.deps.repository.findById(refreshed.request.id)) ?? refreshed);
    }

    async resendForTarget(targetType: DocumentSignatureTargetType, patientId: string, targetId: string, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { entry, resolvedTargetId } = await this.loadLatestForMutation(targetType, patientId, targetId, actorId);
        return this.resendEntry(entry, actorId, targetType, resolvedTargetId);
    }

    async syncForTarget(targetType: DocumentSignatureTargetType, patientId: string, targetId: string, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { entry } = await this.loadLatestForMutation(targetType, patientId, targetId, actorId);
        if (entry.request.method !== 'autentique' || !entry.request.autentiqueDocumentId) {
            throw new AppError('Esta solicitação não possui documento na Autentique para sincronizar.', 400, 'DOCUMENT_SIGNATURE_NOT_SYNCABLE');
        }
        if (TERMINAL_NON_SIGNED_STATUSES.has(entry.request.status)) {
            throw new AppError('Solicitações canceladas, expiradas ou com falha não podem ser sincronizadas.', 409, 'DOCUMENT_SIGNATURE_TERMINAL');
        }
        const payload = await this.deps.autentiqueClient.getDocument(entry.request.autentiqueDocumentId);
        await this.reconcileRequest(entry.request.id, payload, actorId);
        const refreshed = (await this.deps.repository.findById(entry.request.id)) ?? entry;
        return this.mapSummaryWithCurrentMode(refreshed);
    }

    async cancelForTarget(targetType: DocumentSignatureTargetType, patientId: string, targetId: string, actorId: string): Promise<DocumentSignatureSummaryDTO> {
        assertActorId(actorId);
        const { entry, resolvedTargetId } = await this.loadLatestForMutation(targetType, patientId, targetId, actorId);
        if (!SIGNATURE_ACTIVE_STATUSES.includes(entry.request.status) || entry.request.method !== 'autentique') {
            throw new AppError('Apenas solicitações pendentes criadas na Autentique podem ser canceladas.', 409, 'DOCUMENT_SIGNATURE_NOT_CANCELLABLE');
        }
        if (entry.request.autentiqueDocumentId) {
            await this.deps.autentiqueClient.deleteDocument(entry.request.autentiqueDocumentId);
        }
        const cancelled = await this.deps.repository.updateRequestIfStatusIn(entry.request.id, SIGNATURE_ACTIVE_STATUSES, { status: 'cancelled', lastError: null });
        if (!cancelled) {
            throw new AppError('A solicitação já foi finalizada ou cancelada e não pode mais ser cancelada.', 409, 'DOCUMENT_SIGNATURE_NOT_CANCELLABLE');
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_CANCELLED,
            entityType: targetEntityType(targetType),
            entityId: resolvedTargetId,
            subjectId: patientId,
            metadata: { requestId: entry.request.id },
        });
        await this.timelineRecorder.record({
            patientId,
            actorId,
            category: targetTimelineCategory(targetType),
            visibility: 'clinical',
            action: PATIENT_TIMELINE_ACTIONS.DOCUMENT_SIGNATURE_CANCELLED,
            title: 'Solicitação de assinatura cancelada',
            summary: `A solicitação de assinatura de "${entry.request.title}" foi cancelada.`,
            entityType: 'document_signature_request',
            entityId: entry.request.id,
            metadata: { targetId: resolvedTargetId },
            occurredAt: this.now(),
        });
        return this.mapSummaryWithCurrentMode((await this.deps.repository.findById(entry.request.id)) ?? entry);
    }

    verifyWebhook(rawBody: Buffer, signatureHeader: string | undefined): void {
        if (this.webhookSecrets.length === 0) {
            throw new AppError('Webhook da Autentique não configurado. Defina AUTENTIQUE_WEBHOOK_SECRET no servidor.', 503, 'WEBHOOK_NOT_CONFIGURED');
        }
        const valid = this.webhookSecrets.some((secret) => verifyAutentiqueWebhookSignature(rawBody, signatureHeader, secret));
        if (!valid) {
            throw new AppError('Assinatura do webhook inválida.', 401, 'INVALID_WEBHOOK_SIGNATURE');
        }
    }

    async receiveWebhook(rawBody: Buffer, signatureHeader: string | undefined): Promise<ReceivedWebhookResult> {
        this.verifyWebhook(rawBody, signatureHeader);
        let parsedBody: unknown;
        try {
            parsedBody = JSON.parse(rawBody.toString('utf8'));
        } catch {
            throw new AppError('Payload de webhook inválido.', 400, 'INVALID_WEBHOOK_PAYLOAD');
        }
        const event = parseAutentiqueWebhookPayload(parsedBody);
        const entry = event.documentId ? await this.deps.repository.findByAutentiqueDocumentId(event.documentId) : null;
        const record = await this.deps.repository.insertWebhookEvent({
            eventId: event.eventId,
            eventType: event.eventType,
            autentiqueDocumentId: event.documentId,
            requestId: entry?.request.id ?? null,
            payload: event.sanitizedPayload,
        });
        if (!record) {
            return { accepted: true, duplicate: true, eventRecordId: null, event: null };
        }
        if (!entry) {
            await this.deps.repository.markWebhookProcessed(record.id, { requestId: null, error: null });
            return { accepted: true, duplicate: false, eventRecordId: record.id, event };
        }
        return { accepted: true, duplicate: false, eventRecordId: record.id, event };
    }

    async processWebhookEvent(eventRecordId: string, event: ParsedAutentiqueWebhookEvent): Promise<void> {
        let requestId: string | null = null;
        try {
            const entry = event.documentId ? await this.deps.repository.findByAutentiqueDocumentId(event.documentId) : null;
            if (!entry) {
                await this.deps.repository.markWebhookProcessed(eventRecordId, { requestId: null, error: 'Solicitação de assinatura não encontrada.' });
                return;
            }
            requestId = entry.request.id;
            await this.applyWebhookEvent(entry, event);
            await this.deps.repository.markWebhookProcessed(eventRecordId, { requestId, error: null });
        } catch (error) {
            logger.error({ err: error, eventId: event.eventId, eventType: event.eventType }, '[DocumentSignatures] Falha ao processar webhook da Autentique.');
            await this.deps.repository.markWebhookProcessed(eventRecordId, { requestId, error: errorMessage(error) });
        }
    }

    private async applyWebhookEvent(entry: DocumentSignatureRequestWithSigners, event: ParsedAutentiqueWebhookEvent): Promise<void> {
        const type = event.eventType;
        if (type === 'document.finished') {
            await this.syncFromAutentique(entry.request.id, null);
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
                await this.reconcileRequest(entry.request.id, payload, null, false);
            }
            return;
        }
        if (type === 'signature.accepted' || type === 'signature.rejected' || type === 'signature.viewed') {
            if (!event.signaturePublicId || !event.signature) return;
            let targetSigner = entry.signers.find((signer) => signer.autentiqueSignaturePublicId === event.signaturePublicId);
            if (!targetSigner) {
                const byName = entry.signers.find((signer) => signer.name === event.signature?.name && !signer.autentiqueSignaturePublicId);
                if (byName) {
                    await this.deps.repository.updateSigner(byName.id, { autentiqueSignaturePublicId: event.signaturePublicId });
                    targetSigner = { ...byName, autentiqueSignaturePublicId: event.signaturePublicId };
                }
            }
            if (!targetSigner) return;
            const incomingStatus = sourceStatus(event.signature);
            const merged = mergeSignerStatus(targetSigner.status, incomingStatus);
            await this.deps.repository.updateSigner(targetSigner.id, {
                status: merged,
                ...(event.signature.signedAt ? { signedAt: event.signature.signedAt } : {}),
                ...(event.signature.rejectedAt ? { rejectedAt: event.signature.rejectedAt, rejectionReason: event.signature.rejectionReason } : {}),
                ...(event.signature.viewedAt ? { viewedAt: event.signature.viewedAt } : {}),
            });
            const refreshed = (await this.deps.repository.findById(entry.request.id)) ?? entry;
            const nextStatus = deriveRequestStatus(refreshed.signers);
            if (nextStatus === 'signed' && refreshed.request.autentiqueDocumentId) {
                try {
                    await this.syncFromAutentique(entry.request.id, null);
                } catch (error) {
                    await this.deps.repository.updateRequest(entry.request.id, { status: 'signed', signedAt: this.now(), lastError: errorMessage(error).slice(0, 1000) });
                }
            } else if (nextStatus === 'rejected') {
                await this.deps.repository.updateRequest(entry.request.id, { status: 'rejected' });
                const signerName = targetSigner.name;
                await this.auditLogger.recordBestEffort({
                    actorId: null,
                    action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_REJECTED,
                    entityType: 'document_signature_request',
                    entityId: entry.request.id,
                    subjectId: entry.request.patientId,
                    metadata: { signerName, reason: event.signature.rejectionReason ?? null },
                });
            } else if (nextStatus === 'partially_signed') {
                await this.deps.repository.updateRequest(entry.request.id, { status: 'partially_signed' });
            }
        }
    }

    private async syncFromAutentique(requestId: string, fallback: AutentiqueDocumentPayload | null): Promise<DocumentSignatureRequestWithSigners> {
        const entry = await this.deps.repository.findById(requestId);
        if (!entry) throw new AppError('Solicitação de assinatura não encontrada.', 404);
        if (!entry.request.autentiqueDocumentId) throw new AppError('Solicitação sem documento na Autentique.', 400);
        let payload: AutentiqueDocumentPayload;
        try {
            payload = await this.deps.autentiqueClient.getDocument(entry.request.autentiqueDocumentId);
        } catch (error) {
            if (fallback) {
                payload = fallback;
            } else {
                throw error;
            }
        }
        await this.reconcileRequest(requestId, payload, null);
        return (await this.deps.repository.findById(requestId)) ?? entry;
    }

    private async reconcileRequest(requestId: string, payload: AutentiqueDocumentPayload, actorId: string | null, allowDownload = true): Promise<void> {
        const entry = await this.deps.repository.findById(requestId);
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
            await this.deps.repository.updateSigner(signer.id, {
                autentiqueSignaturePublicId: signer.autentiqueSignaturePublicId ?? signature.publicId,
                signatureUrl: signature.shortLink ?? signer.signatureUrl,
                status: merged,
                ...(signature.signedAt ? { signedAt: signature.signedAt } : {}),
                ...(signature.rejectedAt ? { rejectedAt: signature.rejectedAt, rejectionReason: signature.rejectionReason } : {}),
                ...(signature.viewedAt ? { viewedAt: signature.viewedAt } : {}),
            });
        }
        const refreshed = (await this.deps.repository.findById(requestId)) ?? entry;
        const nextStatus = deriveRequestStatus(refreshed.signers);
        const signedAt =
            nextStatus === 'signed'
                ? (refreshed.request.signedAt ??
                  refreshed.signers.reduce<Date | null>((latest, signer) => (signer.signedAt && (!latest || signer.signedAt > latest) ? signer.signedAt : latest), null) ??
                  this.now())
                : null;

        if (nextStatus === 'signed') {
            const transitioned = await this.deps.repository.updateRequestIfStatusIn(requestId, SIGNATURE_RECONCILABLE_STATUSES, { status: 'signed', signedAt });
            if (allowDownload) {
                await this.downloadSignedArtifacts(refreshed, payload.files);
            }
            if (transitioned) {
                await this.auditLogger.recordBestEffort({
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
                await this.timelineRecorder.record({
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
                    occurredAt: signedAt ?? this.now(),
                });
            }
            return;
        }
        if (nextStatus === 'rejected') {
            if (previousStatus !== 'rejected') {
                await this.deps.repository.updateRequest(requestId, { status: 'rejected' });
                await this.auditLogger.recordBestEffort({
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
            await this.deps.repository.updateRequestIfStatusIn(requestId, SIGNATURE_RECONCILABLE_STATUSES, { status: targetStatus });
        }
    }

    private async downloadSignedArtifacts(entry: DocumentSignatureRequestWithSigners, files: AutentiqueDocumentPayload['files']): Promise<void> {
        const request = entry.request;
        let lastError: string | null = null;
        try {
            if (!request.signedFileUploadId && files.signed) {
                const buffer = await this.deps.autentiqueClient.downloadFile(files.signed);
                const upload = await this.deps.uploadsService.storeGeneratedFile({
                    purpose: 'document_signature_file',
                    patientId: request.patientId,
                    actorId: null,
                    originalFilename: `${request.title}-assinado.pdf`,
                    mimeType: 'application/pdf',
                    buffer,
                });
                const saved = await this.deps.repository.setSignedFileUploadIdIfUnset(request.id, upload.id);
                if (!saved) {
                    const released = await this.deps.uploadsService.releaseUpload({
                        uploadId: upload.id,
                        expectedOwnerEntityType: 'patient',
                        expectedOwnerEntityId: request.patientId,
                    });
                    await this.deps.uploadsService.deleteObjectAfterCommit(released);
                }
            }
            if (!request.certificateFileUploadId && files.certified) {
                const buffer = await this.deps.autentiqueClient.downloadFile(files.certified);
                const upload = await this.deps.uploadsService.storeGeneratedFile({
                    purpose: 'document_signature_file',
                    patientId: request.patientId,
                    actorId: null,
                    originalFilename: `${request.title}-certificado.pdf`,
                    mimeType: 'application/pdf',
                    buffer,
                });
                const saved = await this.deps.repository.setCertificateFileUploadIdIfUnset(request.id, upload.id);
                if (!saved) {
                    const released = await this.deps.uploadsService.releaseUpload({
                        uploadId: upload.id,
                        expectedOwnerEntityType: 'patient',
                        expectedOwnerEntityId: request.patientId,
                    });
                    await this.deps.uploadsService.deleteObjectAfterCommit(released);
                }
            }
            if (!files.signed) {
                lastError = 'Documento assinado, mas o PDF assinado ainda não está disponível na Autentique.';
            }
        } catch (error) {
            lastError = `Documento assinado, mas houve falha ao baixar os arquivos: ${errorMessage(error)}`;
            logger.warn({ err: error, requestId: request.id }, '[DocumentSignatures] Falha ao baixar arquivos assinados da Autentique.');
        }
        await this.deps.repository.updateRequest(request.id, { lastError: lastError ? lastError.slice(0, 1000) : null });
    }
}
