import { AppError } from '@/common/exceptions/AppError';
import type { IStorageProvider } from '@/common/infra/providers/storage/storage.provider';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { logger } from '@/common/utils/logger';
import type { TransactionClient } from '@/database';
import { type IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import * as Sentry from '@sentry/node';
import type { Readable } from 'node:stream';
import { InvalidImageError, type ProcessedImageResult, processImage } from './domain/image-processor';
import { getExtensionForMimeType, getUploadPolicy, isMimeTypeAllowed } from './policies/uploads.policies';
import type { IUploadsRepository } from './repositories/uploads.repository';
import type {
    ClaimUploadParams,
    CompleteUploadInput,
    GetUploadContentInput,
    InitUploadInput,
    InitUploadResult,
    PutLocalUploadContentInput,
    ReleaseUploadParams,
    StoreGeneratedFileInput,
    UploadContentResult,
    UploadReadAuthorizerRegistry,
    UploadRecord,
    UploadStorageRef,
    UploadSummaryDTO,
} from './types/uploads.types';
import { validatePatientFileContent } from './utils/patient-file-validation';
import { buildStorageKey, buildUploadContentUrl, computeSha256, sanitizeOriginalFilename } from './utils/uploads.helpers';

const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;

export interface UploadsServiceConfig {
    pendingTtlMinutes: number;
    readyTtlMinutes: number;
    presignExpiresSeconds: number;
}

export interface ActorEmailConfirmationContext {
    actorId: string;
    isEmailConfirmed?: boolean;
}

export type ActorEmailConfirmationChecker = (context: ActorEmailConfirmationContext) => Promise<void>;

class UploadSizeExceededError extends Error {
    constructor() {
        super('O arquivo excede o tamanho máximo permitido.');
        this.name = 'UploadSizeExceededError';
    }
}

function assertPositiveFinite(value: number, fieldName: string): number {
    if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`Configuração de uploads inválida: "${fieldName}" deve ser um número positivo.`);
    }

    return value;
}

function mapInvalidImageErrorToAppError(error: InvalidImageError): AppError {
    switch (error.code) {
        case 'UNSUPPORTED_FORMAT':
            return new AppError(error.message, 415, 'UPLOAD_UNSUPPORTED_FORMAT');
        case 'MIME_MISMATCH':
            return new AppError(error.message, 415, 'UPLOAD_MIME_MISMATCH');
        case 'IMAGE_TOO_LARGE':
            return new AppError(error.message, 413, 'UPLOAD_IMAGE_TOO_LARGE');
        case 'EMPTY_IMAGE':
            return new AppError(error.message, 400, 'UPLOAD_EMPTY_IMAGE');
        case 'CORRUPTED_IMAGE':
            return new AppError(error.message, 400, 'UPLOAD_CORRUPTED_IMAGE');
        default: {
            const exhaustiveCheck: never = error.code;
            return new AppError(`Arquivo de imagem inválido (${String(exhaustiveCheck)}).`, 400, 'UPLOAD_INVALID_IMAGE');
        }
    }
}

async function readStreamToBufferWithLimit(stream: Readable, maxBytes: number): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    try {
        for await (const chunk of stream) {
            let bufferChunk: Buffer;
            if (Buffer.isBuffer(chunk)) {
                bufferChunk = chunk;
            } else if (typeof chunk === 'string') {
                bufferChunk = Buffer.from(chunk);
            } else {
                bufferChunk = Buffer.from(chunk);
            }

            totalBytes += bufferChunk.byteLength;

            if (totalBytes > maxBytes) {
                stream.destroy();
                throw new UploadSizeExceededError();
            }

            chunks.push(bufferChunk);
        }

        return Buffer.concat(chunks, totalBytes);
    } finally {
        if (!stream.destroyed) {
            stream.destroy();
        }
    }
}

export class UploadsService {
    private readonly pendingTtlSeconds: number;
    private readonly readyTtlSeconds: number;
    private readonly presignExpiresSeconds: number;

    constructor(
        private readonly uploadsRepository: IUploadsRepository,
        private readonly storageProvider: IStorageProvider,
        private readonly readAuthorizers: UploadReadAuthorizerRegistry,
        config: UploadsServiceConfig,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly assertActorEmailConfirmed?: ActorEmailConfirmationChecker,
    ) {
        this.pendingTtlSeconds = assertPositiveFinite(config.pendingTtlMinutes, 'pendingTtlMinutes') * SECONDS_PER_MINUTE;
        this.readyTtlSeconds = assertPositiveFinite(config.readyTtlMinutes, 'readyTtlMinutes') * SECONDS_PER_MINUTE;
        this.presignExpiresSeconds = assertPositiveFinite(config.presignExpiresSeconds, 'presignExpiresSeconds');
    }

    private mapToSummaryDTO(record: UploadRecord): UploadSummaryDTO {
        return {
            id: record.id,
            purpose: record.purpose,
            status: record.status,
            originalFilename: record.originalFilename,
            mimeType: record.mimeType,
            sizeBytes: record.sizeBytes,
            contentUrl: buildUploadContentUrl(record.id),
            expiresAt: record.expiresAt,
            claimedAt: record.claimedAt,
            createdAt: record.createdAt,
        };
    }

    private assertActiveDriver(upload: Pick<UploadRecord, 'id' | 'storageDriver'>): void {
        if (upload.storageDriver !== this.storageProvider.driver) {
            throw new Error(`Driver incompatível para o upload "${upload.id}": registro usa "${upload.storageDriver}", mas o driver ativo é "${this.storageProvider.driver}".`);
        }
    }

    private async safeDeleteObject(ref: UploadStorageRef): Promise<void> {
        if (ref.storageDriver !== this.storageProvider.driver) {
            logger.error(
                {
                    uploadId: ref.id,
                    recordDriver: ref.storageDriver,
                    activeDriver: this.storageProvider.driver,
                },
                '[Uploads] Não foi possível remover objeto físico: driver do registro difere do driver ativo.',
            );
            Sentry.captureMessage('[Uploads] Divergência de driver ao remover objeto físico.', {
                level: 'error',
                tags: { component: 'uploads', action: 'delete-driver-mismatch' },
                extra: {
                    uploadId: ref.id,
                    recordDriver: ref.storageDriver,
                    activeDriver: this.storageProvider.driver,
                },
            });
            return;
        }

        try {
            await this.storageProvider.deleteObject(ref.storageKey);
        } catch (error) {
            logger.error(
                {
                    err: error,
                    uploadId: ref.id,
                    storageDriver: ref.storageDriver,
                },
                '[Uploads] Falha ao remover objeto físico no armazenamento.',
            );
            Sentry.captureException(error, {
                tags: { component: 'uploads', action: 'delete-object' },
                extra: {
                    uploadId: ref.id,
                    storageDriver: ref.storageDriver,
                },
            });
        }
    }

    private async discardPendingUpload(upload: UploadRecord, actorId: string, reason: string): Promise<void> {
        try {
            const discarded = await this.uploadsRepository.markPendingDeleted({
                uploadId: upload.id,
                actorId,
            });

            if (discarded) {
                await this.safeDeleteObject(discarded);
                await this.auditLogger.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.UPLOAD_DISCARDED,
                    status: 'failure',
                    entityType: 'upload',
                    entityId: upload.id,
                    metadata: {
                        purpose: upload.purpose,
                        reason,
                    },
                });
            }
        } catch (error) {
            logger.error(
                {
                    err: error,
                    uploadId: upload.id,
                    reason,
                },
                '[Uploads] Falha ao descartar upload pendente após validação inválida.',
            );
            Sentry.captureException(error, {
                tags: { component: 'uploads', action: 'discard-pending' },
                extra: {
                    uploadId: upload.id,
                    reason,
                },
            });
        }
    }

    async initUpload(input: InitUploadInput): Promise<InitUploadResult> {
        assertActorId(input.actorId);

        const policy = getUploadPolicy(input.purpose);
        const normalizedMimeType = input.mimeType.trim().toLowerCase();

        if (!isMimeTypeAllowed(policy, normalizedMimeType)) {
            throw new AppError('Tipo de arquivo não permitido para esta finalidade.', 400, 'UPLOAD_INVALID_MIME_TYPE');
        }

        if (!Number.isSafeInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > policy.maxSizeBytes) {
            throw new AppError('Tamanho de arquivo inválido ou acima do limite permitido.', 400, 'UPLOAD_INVALID_SIZE');
        }

        const extension = getExtensionForMimeType(normalizedMimeType);
        if (!extension) {
            throw new AppError('Tipo de arquivo não suportado.', 400, 'UPLOAD_UNSUPPORTED_FORMAT');
        }

        const originalFilename = sanitizeOriginalFilename(input.originalFilename);
        const storageKey = buildStorageKey(input.purpose, extension);
        const dbExpiresAt = new Date(Date.now() + this.pendingTtlSeconds * MS_PER_SECOND);
        const targetExpiresInSeconds = this.storageProvider.driver === 's3' ? Math.min(this.presignExpiresSeconds, this.pendingTtlSeconds) : this.pendingTtlSeconds;

        const created = await this.uploadsRepository.create({
            purpose: input.purpose,
            storageDriver: this.storageProvider.driver,
            storageKey,
            originalFilename,
            mimeType: normalizedMimeType,
            sizeBytes: input.sizeBytes,
            uploadedById: input.actorId,
            expiresAt: dbExpiresAt,
        });

        try {
            const target = await this.storageProvider.createUploadTarget({
                uploadId: created.id,
                key: created.storageKey,
                mimeType: created.mimeType,
                sizeBytes: created.sizeBytes,
                expiresInSeconds: targetExpiresInSeconds,
            });

            return {
                upload: this.mapToSummaryDTO(created),
                target,
            };
        } catch (error) {
            await this.uploadsRepository
                .markPendingDeleted({
                    uploadId: created.id,
                    actorId: input.actorId,
                })
                .catch((cleanupError: unknown) => {
                    logger.error(
                        {
                            err: cleanupError,
                            uploadId: created.id,
                        },
                        '[Uploads] Falha ao marcar upload pendente como removido após erro ao gerar destino.',
                    );
                    Sentry.captureException(cleanupError, {
                        tags: { component: 'uploads', action: 'init-cleanup' },
                        extra: {
                            uploadId: created.id,
                        },
                    });
                });

            throw error;
        }
    }

    /**
     * Armazena um arquivo gerado pelo próprio backend (PDF original, PDF assinado, certificado)
     * já vinculado ao paciente. Não passa pelo fluxo pendente/ready do navegador.
     */
    async storeGeneratedFile(input: StoreGeneratedFileInput): Promise<UploadRecord> {
        if (input.purpose !== 'document_signature_file' && input.purpose !== 'budget_contract_file') {
            throw new AppError('Finalidade de arquivo gerado não permitida.', 400, 'UPLOAD_INVALID_PURPOSE');
        }
        const policy = getUploadPolicy(input.purpose);
        const normalizedMimeType = input.mimeType.trim().toLowerCase();
        if (!isMimeTypeAllowed(policy, normalizedMimeType)) {
            throw new AppError('Tipo de arquivo não permitido para esta finalidade.', 400, 'UPLOAD_INVALID_MIME_TYPE');
        }
        if (input.buffer.byteLength <= 0 || input.buffer.byteLength > policy.maxSizeBytes) {
            throw new AppError('Arquivo gerado vazio ou acima do limite permitido.', 400, 'UPLOAD_INVALID_SIZE');
        }
        const extension = getExtensionForMimeType(normalizedMimeType);
        if (!extension) {
            throw new AppError('Tipo de arquivo não suportado.', 400, 'UPLOAD_UNSUPPORTED_FORMAT');
        }
        if (input.mimeType.trim().toLowerCase() === 'application/pdf') {
            const PDF_MAGIC = Buffer.from('%PDF-');
            if (input.buffer.byteLength < PDF_MAGIC.byteLength || !input.buffer.subarray(0, PDF_MAGIC.byteLength).equals(PDF_MAGIC)) {
                throw new AppError('O conteúdo do arquivo gerado não corresponde a um PDF válido.', 415, 'UPLOAD_MIME_MISMATCH');
            }
        }
        const storageKey = buildStorageKey(input.purpose, extension);
        const originalFilename = sanitizeOriginalFilename(input.originalFilename);
        await this.storageProvider.putObject(storageKey, input.buffer, normalizedMimeType);
        try {
            return await this.uploadsRepository.createStored({
                purpose: input.purpose,
                storageDriver: this.storageProvider.driver,
                storageKey,
                originalFilename,
                mimeType: normalizedMimeType,
                sizeBytes: input.buffer.byteLength,
                sha256: computeSha256(input.buffer),
                uploadedById: input.actorId,
                ownerEntityType: 'patient',
                ownerEntityId: input.patientId,
                claimedAt: new Date(),
            });
        } catch (error) {
            await this.safeDeleteObject({ id: 'generated-file', storageDriver: this.storageProvider.driver, storageKey });
            throw error;
        }
    }

    async validatePendingLocalUpload(input: { uploadId: string; actorId: string; contentType: string; contentLengthHeader?: string }): Promise<UploadRecord> {
        assertActorId(input.actorId);
        if (this.storageProvider.driver !== 'local') {
            throw new AppError('Recurso não encontrado.', 404, 'UPLOAD_NOT_FOUND');
        }
        const upload = await this.uploadsRepository.findById(input.uploadId);
        if (!upload || upload.deletedAt !== null || upload.uploadedById !== input.actorId) {
            throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
        }
        this.assertActiveDriver(upload);
        if (upload.status !== 'pending') {
            throw new AppError('Este upload não está mais aceitando envio de arquivo.', 409, 'UPLOAD_INVALID_STATE');
        }
        if (!upload.expiresAt || upload.expiresAt.getTime() <= Date.now()) {
            throw new AppError('O prazo para envio deste arquivo expirou.', 410, 'UPLOAD_EXPIRED');
        }
        const normalizedContentType = input.contentType.trim().toLowerCase();
        if (normalizedContentType !== upload.mimeType) {
            throw new AppError('O tipo do arquivo enviado não corresponde ao informado na inicialização.', 415, 'UPLOAD_MIME_MISMATCH');
        }
        const policy = getUploadPolicy(upload.purpose);
        if (upload.sizeBytes > policy.maxSizeBytes) {
            throw new AppError('O arquivo excede o tamanho máximo permitido.', 413, 'UPLOAD_SIZE_EXCEEDED');
        }
        if (input.contentLengthHeader !== undefined) {
            const parsedLength = Number(input.contentLengthHeader);
            if (!Number.isSafeInteger(parsedLength) || parsedLength !== upload.sizeBytes) {
                throw new AppError('O tamanho do arquivo enviado não corresponde ao informado na inicialização.', 400, 'UPLOAD_SIZE_MISMATCH');
            }
        }
        return upload;
    }

    async putLocalUploadContent(input: PutLocalUploadContentInput): Promise<void> {
        assertActorId(input.actorId);

        if (this.storageProvider.driver !== 'local') {
            throw new AppError('Recurso não encontrado.', 404, 'UPLOAD_NOT_FOUND');
        }

        const upload = await this.uploadsRepository.findById(input.uploadId);

        if (!upload || upload.deletedAt !== null || upload.uploadedById !== input.actorId) {
            throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
        }

        this.assertActiveDriver(upload);

        if (upload.status !== 'pending') {
            throw new AppError('Este upload não está mais aceitando envio de arquivo.', 409, 'UPLOAD_INVALID_STATE');
        }

        if (!upload.expiresAt || upload.expiresAt.getTime() <= Date.now()) {
            throw new AppError('O prazo para envio deste arquivo expirou.', 410, 'UPLOAD_EXPIRED');
        }

        const normalizedContentType = input.contentType.trim().toLowerCase();
        if (normalizedContentType !== upload.mimeType) {
            throw new AppError('O tipo do arquivo enviado não corresponde ao informado na inicialização.', 415, 'UPLOAD_MIME_MISMATCH');
        }

        const policy = getUploadPolicy(upload.purpose);

        if (input.body.byteLength === 0) {
            throw new AppError('O arquivo enviado está vazio.', 400, 'UPLOAD_EMPTY_IMAGE');
        }

        if (input.body.byteLength > policy.maxSizeBytes) {
            throw new AppError('O arquivo excede o tamanho máximo permitido.', 413, 'UPLOAD_SIZE_EXCEEDED');
        }

        if (input.body.byteLength !== upload.sizeBytes) {
            throw new AppError('O tamanho do arquivo enviado não corresponde ao informado na inicialização.', 400, 'UPLOAD_SIZE_MISMATCH');
        }

        await this.storageProvider.putObject(upload.storageKey, input.body, upload.mimeType);
    }

    async putLocalUploadStream(input: { uploadId: string; actorId: string; contentType: string; stream: Readable; contentLengthHeader?: string }): Promise<void> {
        const upload = await this.validatePendingLocalUpload({
            uploadId: input.uploadId,
            actorId: input.actorId,
            contentType: input.contentType,
            contentLengthHeader: input.contentLengthHeader,
        });
        let stored: { sizeBytes: number };
        try {
            stored = await this.storageProvider.putObjectStream(upload.storageKey, input.stream, upload.mimeType, upload.sizeBytes);
        } catch (error) {
            if ((error as NodeJS.ErrnoException)?.code === 'STORAGE_SIZE_EXCEEDED') {
                throw new AppError('O arquivo excede o tamanho máximo permitido.', 413, 'UPLOAD_SIZE_EXCEEDED');
            }
            throw error;
        }
        if (stored.sizeBytes === 0) {
            await this.safeDeleteObject(upload);
            throw new AppError('O arquivo enviado está vazio.', 400, 'UPLOAD_EMPTY_IMAGE');
        }
        if (stored.sizeBytes !== upload.sizeBytes) {
            await this.safeDeleteObject(upload);
            throw new AppError('O tamanho do arquivo enviado não corresponde ao informado na inicialização.', 400, 'UPLOAD_SIZE_MISMATCH');
        }
    }

    async completeUpload(input: CompleteUploadInput): Promise<UploadSummaryDTO> {
        assertActorId(input.actorId);

        const upload = await this.uploadsRepository.findById(input.uploadId);

        if (!upload || upload.deletedAt !== null || upload.uploadedById !== input.actorId) {
            throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
        }

        if (upload.status !== 'pending') {
            throw new AppError('Este upload não está mais pendente de conclusão.', 409, 'UPLOAD_INVALID_STATE');
        }

        this.assertActiveDriver(upload);

        if (!upload.expiresAt || upload.expiresAt.getTime() <= Date.now()) {
            throw new AppError('O prazo para concluir este upload expirou.', 410, 'UPLOAD_EXPIRED');
        }

        const policy = getUploadPolicy(upload.purpose);
        const head = await this.storageProvider.headObject(upload.storageKey);

        if (!head) {
            throw new AppError('Nenhum arquivo foi enviado para este upload.', 400, 'UPLOAD_FILE_NOT_UPLOADED');
        }

        if (head.sizeBytes <= 0) {
            await this.discardPendingUpload(upload, input.actorId, 'empty_file');
            throw new AppError('O arquivo enviado está vazio.', 400, 'UPLOAD_EMPTY_IMAGE');
        }

        if (head.sizeBytes > policy.maxSizeBytes) {
            await this.discardPendingUpload(upload, input.actorId, 'max_size_exceeded');
            throw new AppError('O arquivo excede o tamanho máximo permitido.', 413, 'UPLOAD_SIZE_EXCEEDED');
        }

        if (head.sizeBytes !== upload.sizeBytes) {
            await this.discardPendingUpload(upload, input.actorId, 'size_mismatch');
            throw new AppError('O tamanho do arquivo enviado não corresponde ao informado na inicialização.', 400, 'UPLOAD_SIZE_MISMATCH');
        }

        const object = await this.storageProvider.getObjectStream(upload.storageKey);

        if (!object) {
            throw new AppError('Nenhum arquivo foi enviado para este upload.', 400, 'UPLOAD_FILE_NOT_UPLOADED');
        }

        let rawBuffer: Buffer;
        try {
            rawBuffer = await readStreamToBufferWithLimit(object.stream, policy.maxSizeBytes);
        } catch (error) {
            if (error instanceof UploadSizeExceededError) {
                await this.discardPendingUpload(upload, input.actorId, 'stream_size_exceeded');
                throw new AppError(error.message, 413, 'UPLOAD_SIZE_EXCEEDED');
            }

            throw error;
        }

        if (rawBuffer.byteLength === 0) {
            await this.discardPendingUpload(upload, input.actorId, 'empty_file');
            throw new AppError('O arquivo enviado está vazio.', 400, 'UPLOAD_EMPTY_IMAGE');
        }

        if (rawBuffer.byteLength !== upload.sizeBytes) {
            await this.discardPendingUpload(upload, input.actorId, 'size_mismatch');
            throw new AppError('O tamanho do arquivo enviado não corresponde ao informado na inicialização.', 400, 'UPLOAD_SIZE_MISMATCH');
        }

        if (
            upload.purpose === 'patient_file' ||
            upload.purpose === 'document_signature_file' ||
            upload.purpose === 'budget_contract_file' ||
            upload.purpose === 'professional_council_document'
        ) {
            try {
                await validatePatientFileContent(rawBuffer, upload.mimeType);
            } catch (error) {
                await this.discardPendingUpload(
                    upload,
                    input.actorId,
                    upload.purpose === 'document_signature_file'
                        ? 'invalid_document_signature_file_content'
                        : upload.purpose === 'budget_contract_file'
                          ? 'invalid_budget_contract_file_content'
                          : upload.purpose === 'professional_council_document'
                            ? 'invalid_professional_council_document_content'
                            : 'invalid_patient_file_content',
                );
                throw error;
            }
        }

        let finalBuffer = rawBuffer;
        let finalMimeType = upload.mimeType;
        let finalStorageKey = upload.storageKey;
        let wroteNewObject = false;

        if (policy.imageProcessing) {
            let processed: ProcessedImageResult;
            try {
                processed = await processImage({
                    buffer: rawBuffer,
                    declaredMimeType: upload.mimeType,
                    policy: policy.imageProcessing,
                });
            } catch (error) {
                if (error instanceof InvalidImageError) {
                    await this.discardPendingUpload(upload, input.actorId, `invalid_image:${error.code}`);
                    throw mapInvalidImageErrorToAppError(error);
                }

                throw error;
            }

            finalBuffer = processed.buffer;
            finalMimeType = processed.mimeType;
            finalStorageKey = buildStorageKey(upload.purpose, processed.extension);

            await this.storageProvider.putObject(finalStorageKey, finalBuffer, finalMimeType);
            wroteNewObject = true;
        } else if (
            upload.purpose === 'patient_file' ||
            upload.purpose === 'document_signature_file' ||
            upload.purpose === 'budget_contract_file' ||
            upload.purpose === 'professional_council_document'
        ) {
            // Grava em uma chave nova desvinculada da URL pré-assinada de staging para impedir sobrescrita pós-validação
            const extension = getExtensionForMimeType(finalMimeType);
            if (!extension) {
                await this.discardPendingUpload(upload, input.actorId, 'unsupported_format');
                throw new AppError('Tipo de arquivo não suportado.', 415, 'UPLOAD_UNSUPPORTED_FORMAT');
            }
            finalStorageKey = buildStorageKey(upload.purpose, extension);
            await this.storageProvider.putObject(finalStorageKey, finalBuffer, finalMimeType);
            wroteNewObject = true;
        }

        const sha256 = computeSha256(finalBuffer);
        const readyExpiresAt = new Date(Date.now() + this.readyTtlSeconds * MS_PER_SECOND);

        let updated: UploadRecord | null;
        try {
            updated = await this.uploadsRepository.markReady({
                uploadId: upload.id,
                actorId: input.actorId,
                storageKey: finalStorageKey,
                mimeType: finalMimeType,
                sizeBytes: finalBuffer.byteLength,
                sha256,
                expiresAt: readyExpiresAt,
            });
        } catch (error) {
            if (wroteNewObject) {
                await this.safeDeleteObject({
                    id: upload.id,
                    storageDriver: upload.storageDriver,
                    storageKey: finalStorageKey,
                });
            }

            throw error;
        }

        if (!updated) {
            if (wroteNewObject) {
                await this.safeDeleteObject({
                    id: upload.id,
                    storageDriver: upload.storageDriver,
                    storageKey: finalStorageKey,
                });
            }

            throw new AppError('Não foi possível concluir o upload. Verifique se ele já foi processado ou expirou.', 409, 'UPLOAD_INVALID_STATE');
        }

        if (wroteNewObject && finalStorageKey !== upload.storageKey) {
            await this.safeDeleteObject({
                id: upload.id,
                storageDriver: upload.storageDriver,
                storageKey: upload.storageKey,
            });
        }

        await this.auditLogger.recordBestEffort({
            actorId: input.actorId,
            action: AUDIT_ACTIONS.UPLOAD_COMPLETED,
            entityType: 'upload',
            entityId: updated.id,
            metadata: {
                purpose: updated.purpose,
                mimeType: updated.mimeType,
                sizeBytes: updated.sizeBytes,
                processed: wroteNewObject,
            },
        });

        return this.mapToSummaryDTO(updated);
    }

    async getUploadContent(input: GetUploadContentInput): Promise<UploadContentResult> {
        assertActorId(input.actorId);

        const upload = await this.uploadsRepository.findById(input.uploadId);

        const isOwnClaimedAvatar =
            upload !== null &&
            upload.deletedAt === null &&
            upload.status === 'claimed' &&
            upload.purpose === 'user_avatar' &&
            upload.ownerEntityType === 'user' &&
            upload.ownerEntityId === input.actorId;

        if (!isOwnClaimedAvatar && this.assertActorEmailConfirmed) {
            await this.assertActorEmailConfirmed({
                actorId: input.actorId,
                isEmailConfirmed: input.isEmailConfirmed,
            });
        }

        if (!upload || upload.deletedAt !== null || upload.status === 'deleted') {
            throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
        }

        if (upload.status === 'pending') {
            if (upload.uploadedById !== input.actorId) {
                throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
            }

            throw new AppError('O arquivo ainda não está disponível para leitura.', 409, 'UPLOAD_NOT_READY');
        }

        if (upload.status === 'ready') {
            if (upload.uploadedById !== input.actorId) {
                throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
            }

            if (!upload.expiresAt || upload.expiresAt.getTime() <= Date.now()) {
                throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
            }
        } else {
            const authorizer = this.readAuthorizers[upload.purpose];
            await authorizer({
                upload,
                actorId: input.actorId,
            });
        }

        this.assertActiveDriver(upload);

        const object = await this.storageProvider.getObjectStream(upload.storageKey);

        if (!object) {
            throw new AppError('Arquivo não encontrado no armazenamento.', 404, 'UPLOAD_NOT_FOUND');
        }

        return {
            stream: object.stream,
            mimeType: upload.mimeType,
            sizeBytes: object.sizeBytes ?? upload.sizeBytes,
            originalFilename: upload.originalFilename,
        };
    }

    async claimUpload(params: ClaimUploadParams, tx?: TransactionClient): Promise<UploadRecord> {
        assertActorId(params.actorId);

        const policy = getUploadPolicy(params.expectedPurpose);

        if (policy.ownerEntityType !== params.ownerEntityType) {
            throw new Error(`Vínculo inválido para upload "${params.expectedPurpose}": esperado "${policy.ownerEntityType}", recebido "${params.ownerEntityType}".`);
        }

        const claimed = await this.uploadsRepository.claim(params, tx);

        if (!claimed) {
            throw new AppError('Upload inválido, expirado, indisponível ou não pertencente ao usuário atual.', 400, 'UPLOAD_CLAIM_FAILED');
        }

        return claimed;
    }

    async releaseUpload(params: ReleaseUploadParams, tx?: TransactionClient): Promise<UploadStorageRef | null> {
        return this.uploadsRepository.release(params, tx);
    }

    async deleteObjectAfterCommit(ref: UploadStorageRef | null): Promise<void> {
        if (!ref) {
            return;
        }

        await this.safeDeleteObject(ref);
    }
}
