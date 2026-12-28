import type { IStorageProvider, UploadTarget } from '@/common/infra/providers/storage/storage.provider';
import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { logger } from '@/common/utils/logger';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { Readable } from 'node:stream';
import crypto from 'node:crypto';
import { IPatientsRepository } from '../registration/patients.repository';
import { resolveActorDisplayName } from '../shared/actor-display-name';
import { PatientAccessPolicy } from '../shared/patient-access-policy';
import { IPatientActivityTracker, noopPatientActivityTracker } from '../shared/patient-activity-tracker';
import { IPatientViewDedupeCache, PATIENT_VIEW_DEDUPE_TTL_SECONDS, shouldAuditPatientView } from '../shared/view-dedupe';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { IPatientTomographiesRepository } from './patient-tomographies.repository';
import {
    CreatePatientTomographyImportDTO,
    PatientTomographiesListQuery,
    UpdatePatientTomographyAnnotationsDTO,
    UpdatePatientTomographyDTO,
} from './patient-tomographies.schemas';
import { PatientTomographyAnnotation, PatientTomographyDetailView, PatientTomographyImportView } from './patient-tomographies.types';

const DEFAULT_ACTOR_NAME = 'Profissional da equipe';
const BYTES_PER_MIB = 1024 * 1024;

function formatLimit(sizeBytes: number): string {
    if (sizeBytes >= 1024 * 1024 * 1024) {
        return `${(sizeBytes / (1024 * 1024 * 1024)).toFixed(1).replace('.', ',')} GB`;
    }
    return `${Math.round(sizeBytes / BYTES_PER_MIB)} MB`;
}

export interface PatientTomographiesServiceConfig {
    maxArchiveBytes: number;
    pendingTtlMinutes: number;
}

export interface PatientTomographyImportUploadResult {
    import: PatientTomographyImportView;
    target: UploadTarget;
}

export interface PatientTomographyInstanceFileResult {
    stream: Readable;
    mimeType: string;
    sizeBytes: number;
    originalFilename: string;
}

export class PatientTomographiesService {
    private readonly maxArchiveBytes: number;
    private readonly pendingTtlSeconds: number;

    constructor(
        private readonly repository: IPatientTomographiesRepository,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById' | 'findByIdForUpdate'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly storageProvider: IStorageProvider,
        config: PatientTomographiesServiceConfig,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly patientActivityTracker: IPatientActivityTracker = noopPatientActivityTracker,
    ) {
        if (!Number.isFinite(config.maxArchiveBytes) || config.maxArchiveBytes <= 0) {
            throw new Error('Configuração de tomografias inválida: maxArchiveBytes deve ser positivo.');
        }
        if (!Number.isFinite(config.pendingTtlMinutes) || config.pendingTtlMinutes <= 0) {
            throw new Error('Configuração de tomografias inválida: pendingTtlMinutes deve ser positivo.');
        }
        this.maxArchiveBytes = config.maxArchiveBytes;
        this.pendingTtlSeconds = Math.floor(config.pendingTtlMinutes * 60);
    }

    private async assertPermissions(actorId: string, patientId: string, requiredPermissions: readonly string[]): Promise<void> {
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL)) {
            return;
        }
        const missing = requiredPermissions.filter((permission) => !actorPermissions.includes(permission));
        if (missing.length > 0) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_tomography',
                entityId: patientId,
                subjectId: patientId,
                metadata: {
                    reason: 'missing_tomography_permission',
                    missingPermissions: missing,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar ou gerenciar tomografias.', 403);
        }
    }

    private async assertPatientExists(patientId: string): Promise<void> {
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
    }

    private assertWithinArchiveLimit(sizeBytes: number): void {
        if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > this.maxArchiveBytes) {
            throw new AppError(
                `O arquivo compactado excede o limite máximo permitido de ${formatLimit(this.maxArchiveBytes)}.`,
                400,
                'TOMOGRAPHY_ARCHIVE_TOO_LARGE',
            );
        }
    }

    private async deleteStorageRefBestEffort(storageDriver: string, storageKey: string): Promise<void> {
        if (storageDriver !== this.storageProvider.driver) {
            return;
        }
        try {
            await this.storageProvider.deleteObject(storageKey);
        } catch (error) {
            logger.warn({ err: error, storageDriver, storageKey }, '[PatientTomographies] Falha ao remover objeto do armazenamento.');
        }
    }

    async list(patientId: string, actorId: string, query: PatientTomographiesListQuery) {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomographies_list');
        await this.assertPatientExists(patientId);

        const { tomographies, total } = await this.repository.listByPatient(patientId, query.page, query.limit);
        const shouldAudit = await shouldAuditPatientView(
            this.viewDedupeCache,
            `audit:patient-tomographies-listed:${actorId}:${patientId}:${query.page}:${query.limit}`,
            PATIENT_VIEW_DEDUPE_TTL_SECONDS,
        );
        if (shouldAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_TOMOGRAPHIES_LISTED,
                entityType: 'patient_tomography',
                entityId: patientId,
                subjectId: patientId,
                metadata: { page: query.page, limit: query.limit, returnedCount: tomographies.length },
            });
        }

        return {
            tomographies,
            meta: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages: Math.ceil(total / query.limit) || 1,
            },
        };
    }

    async show(patientId: string, tomographyId: string, actorId: string): Promise<PatientTomographyDetailView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomography_show');
        await this.assertPatientExists(patientId);

        const tomography = await this.repository.findDetail(patientId, tomographyId);
        if (!tomography) {
            throw new AppError('Tomografia não encontrada.', 404);
        }

        const shouldAudit = await shouldAuditPatientView(
            this.viewDedupeCache,
            `audit:patient-tomography-viewed:${actorId}:${tomography.id}`,
            PATIENT_VIEW_DEDUPE_TTL_SECONDS,
        );
        if (shouldAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_TOMOGRAPHY_VIEWED,
                entityType: 'patient_tomography',
                entityId: tomography.id,
                subjectId: patientId,
                metadata: { seriesCount: tomography.series.length },
            });
        }
        return tomography;
    }

    async getInstanceFile(patientId: string, tomographyId: string, instanceId: string, actorId: string): Promise<PatientTomographyInstanceFileResult> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomography_instance_file');
        await this.assertPatientExists(patientId);

        const instance = await this.repository.findInstanceFile(patientId, tomographyId, instanceId);
        if (!instance) {
            throw new AppError('Arquivo DICOM não encontrado.', 404);
        }
        if (instance.storageDriver !== this.storageProvider.driver) {
            throw new AppError('Arquivo DICOM indisponível no armazenamento ativo.', 404, 'TOMOGRAPHY_FILE_UNAVAILABLE');
        }
        const object = await this.storageProvider.getObjectStream(instance.storageKey);
        if (!object) {
            throw new AppError('Arquivo DICOM não encontrado no armazenamento.', 404, 'TOMOGRAPHY_FILE_UNAVAILABLE');
        }
        return {
            stream: object.stream,
            mimeType: 'application/dicom',
            sizeBytes: object.sizeBytes ?? instance.sizeBytes,
            originalFilename: `${instance.sopInstanceUid}.dcm`,
        };
    }

    async createImport(patientId: string, data: CreatePatientTomographyImportDTO, actorId: string): Promise<PatientTomographyImportUploadResult> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW, PERMISSIONS.TOMOGRAPHIES_UPLOAD]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomography_import_create');
        await this.assertPatientExists(patientId);
        this.assertWithinArchiveLimit(data.sizeBytes);

        const now = new Date();
        const expiresAt = new Date(now.getTime() + this.pendingTtlSeconds * 1000);
        const archiveStorageKey = `patient-tomography/archives/${patientId}/${crypto.randomUUID()}.zip`;
        const created = await this.repository.createImport({
            patientId,
            title: data.title,
            originalFilename: data.originalFilename,
            archiveStorageDriver: this.storageProvider.driver,
            archiveStorageKey,
            archiveSizeBytes: data.sizeBytes,
            requestedById: actorId,
            expiresAt,
        });

        const targetExpiresInSeconds = Math.min(this.pendingTtlSeconds, 3600);
        const target: UploadTarget =
            this.storageProvider.driver === 'local'
                ? {
                      strategy: 'local',
                      uploadUrl: `/api/patients/${encodeURIComponent(patientId)}/tomographies/imports/${encodeURIComponent(created.id)}/content`,
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/zip' },
                      expiresAt: new Date(now.getTime() + targetExpiresInSeconds * 1000),
                  }
                : await this.storageProvider.createUploadTarget({
                      uploadId: created.id,
                      key: archiveStorageKey,
                      mimeType: 'application/zip',
                      sizeBytes: data.sizeBytes,
                      expiresInSeconds: targetExpiresInSeconds,
                  });

        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.PATIENT_TOMOGRAPHY_IMPORT_REQUESTED,
            entityType: 'patient_tomography_import',
            entityId: created.id,
            subjectId: patientId,
            metadata: { sizeBytes: data.sizeBytes },
        });

        return {
            import: {
                id: created.id,
                patientId: created.patientId,
                status: created.status,
                title: created.title,
                originalFilename: created.originalFilename,
                errorCode: created.errorCode,
                errorMessage: created.errorMessage,
                resultSummary: created.resultSummary,
                createdAt: created.createdAt,
                updatedAt: created.updatedAt,
                completedAt: created.completedAt,
                expiresAt: created.expiresAt,
            },
            target,
        };
    }

    async putImportContent(input: {
        patientId: string;
        importId: string;
        actorId: string;
        stream: Readable;
        contentLengthHeader: string | undefined;
    }): Promise<void> {
        assertActorId(input.actorId);
        await this.assertPermissions(input.actorId, input.patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW, PERMISSIONS.TOMOGRAPHIES_UPLOAD]);
        await this.patientAccessPolicy?.assertCanAccessPatient(input.actorId, input.patientId, 'patient_tomography_import_upload');
        await this.assertPatientExists(input.patientId);

        const importRecord = await this.repository.findImportById(input.patientId, input.importId);
        if (!importRecord || importRecord.requestedById !== input.actorId) {
            throw new AppError('Importação de tomografia não encontrada.', 404);
        }
        if (importRecord.status !== 'pending_upload') {
            throw new AppError('Esta importação não está mais aceitando arquivo.', 409, 'TOMOGRAPHY_IMPORT_INVALID_STATE');
        }
        if (!importRecord.expiresAt || importRecord.expiresAt.getTime() <= Date.now()) {
            throw new AppError('O prazo para envio desta importação expirou.', 410, 'TOMOGRAPHY_IMPORT_EXPIRED');
        }
        if (!importRecord.archiveStorageKey || importRecord.archiveStorageDriver !== this.storageProvider.driver) {
            throw new AppError('Importação de tomografia inválida.', 400, 'TOMOGRAPHY_IMPORT_INVALID_STATE');
        }
        if (this.storageProvider.driver !== 'local') {
            throw new AppError('Envio direto pelo servidor disponível apenas com armazenamento local.', 400, 'TOMOGRAPHY_IMPORT_INVALID_DRIVER');
        }

        const expectedSize = Number(importRecord.archiveSizeBytes);
        if (input.contentLengthHeader !== undefined && input.contentLengthHeader.trim() !== '') {
            if (!/^\d+$/.test(input.contentLengthHeader.trim())) {
                throw new AppError('Cabeçalho Content-Length inválido.', 400, 'TOMOGRAPHY_UPLOAD_INVALID_CONTENT_LENGTH');
            }
            const contentLength = Number(input.contentLengthHeader);
            if (contentLength > this.maxArchiveBytes) {
                throw new AppError(
                    `O arquivo compactado excede o limite máximo permitido de ${formatLimit(this.maxArchiveBytes)}.`,
                    413,
                    'TOMOGRAPHY_ARCHIVE_TOO_LARGE',
                );
            }
            if (contentLength !== expectedSize) {
                throw new AppError('O tamanho do arquivo enviado não corresponde ao informado no início do upload.', 400, 'TOMOGRAPHY_UPLOAD_SIZE_MISMATCH');
            }
        }

        let stored: { sizeBytes: number };
        try {
            stored = await this.storageProvider.putObjectStream(importRecord.archiveStorageKey, input.stream, 'application/zip', expectedSize);
        } catch (error) {
            const errorCode = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code) : '';
            if (errorCode === 'STORAGE_SIZE_EXCEEDED') {
                throw new AppError(
                    `O arquivo compactado excede o limite máximo permitido de ${formatLimit(this.maxArchiveBytes)}.`,
                    413,
                    'TOMOGRAPHY_ARCHIVE_TOO_LARGE',
                );
            }
            throw error;
        }

        if (stored.sizeBytes !== expectedSize) {
            await this.deleteStorageRefBestEffort(importRecord.archiveStorageDriver, importRecord.archiveStorageKey);
            throw new AppError('O tamanho do arquivo enviado não corresponde ao informado no início do upload.', 400, 'TOMOGRAPHY_UPLOAD_SIZE_MISMATCH');
        }
    }

    async completeImport(patientId: string, importId: string, actorId: string): Promise<PatientTomographyImportView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW, PERMISSIONS.TOMOGRAPHIES_UPLOAD]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomography_import_complete');
        await this.assertPatientExists(patientId);

        const importRecord = await this.repository.findImportById(patientId, importId);
        if (!importRecord || importRecord.requestedById !== actorId) {
            throw new AppError('Importação de tomografia não encontrada.', 404);
        }
        if (importRecord.status === 'queued' || importRecord.status === 'processing' || importRecord.status === 'completed') {
            return {
                id: importRecord.id,
                patientId: importRecord.patientId,
                status: importRecord.status,
                title: importRecord.title,
                originalFilename: importRecord.originalFilename,
                errorCode: importRecord.errorCode,
                errorMessage: importRecord.errorMessage,
                resultSummary: importRecord.resultSummary,
                createdAt: importRecord.createdAt,
                updatedAt: importRecord.updatedAt,
                completedAt: importRecord.completedAt,
                expiresAt: importRecord.expiresAt,
            };
        }
        if (importRecord.status !== 'pending_upload') {
            throw new AppError('Importação de tomografia em estado inválido.', 409, 'TOMOGRAPHY_IMPORT_INVALID_STATE');
        }
        if (!importRecord.archiveStorageKey || !importRecord.expiresAt || importRecord.expiresAt.getTime() <= Date.now()) {
            throw new AppError('O prazo para envio desta importação expirou.', 410, 'TOMOGRAPHY_IMPORT_EXPIRED');
        }
        if (importRecord.archiveStorageDriver !== this.storageProvider.driver) {
            throw new AppError('Importação de tomografia indisponível no armazenamento ativo.', 400, 'TOMOGRAPHY_IMPORT_INVALID_DRIVER');
        }

        const head = await this.storageProvider.headObject(importRecord.archiveStorageKey);
        if (!head) {
            throw new AppError('Nenhum arquivo foi enviado para esta importação.', 400, 'TOMOGRAPHY_UPLOAD_FILE_NOT_FOUND');
        }
        if (head.sizeBytes <= 0) {
            await this.deleteStorageRefBestEffort(importRecord.archiveStorageDriver, importRecord.archiveStorageKey);
            throw new AppError('O arquivo enviado está vazio.', 400, 'TOMOGRAPHY_UPLOAD_EMPTY');
        }
        this.assertWithinArchiveLimit(head.sizeBytes);
        if (head.sizeBytes !== Number(importRecord.archiveSizeBytes)) {
            throw new AppError('O tamanho do arquivo enviado não corresponde ao informado no início do upload.', 400, 'TOMOGRAPHY_UPLOAD_SIZE_MISMATCH');
        }

        const queued = await this.repository.markImportQueued(patientId, importId, actorId, head.sizeBytes);
        if (!queued) {
            throw new AppError('Não foi possível enfileirar a importação de tomografia.', 409, 'TOMOGRAPHY_IMPORT_INVALID_STATE');
        }
        return {
            id: queued.id,
            patientId: queued.patientId,
            status: queued.status,
            title: queued.title,
            originalFilename: queued.originalFilename,
            errorCode: queued.errorCode,
            errorMessage: queued.errorMessage,
            resultSummary: queued.resultSummary,
            createdAt: queued.createdAt,
            updatedAt: queued.updatedAt,
            completedAt: queued.completedAt,
            expiresAt: queued.expiresAt,
        };
    }

    async updateTitle(patientId: string, tomographyId: string, data: UpdatePatientTomographyDTO, actorId: string): Promise<PatientTomographyDetailView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW, PERMISSIONS.TOMOGRAPHIES_EDIT]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomography_update');
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId)) ?? DEFAULT_ACTOR_NAME;

        await this.repository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const existing = await this.repository.findStudyForUpdate(patientId, tomographyId, tx);
            if (!existing) {
                throw new AppError('Tomografia não encontrada.', 404);
            }
            const nextTitle = data.title.trim();
            if (existing.title === nextTitle) {
                return;
            }
            const updated = await this.repository.updateTitle(patientId, tomographyId, nextTitle, tx);
            if (!updated) {
                throw new AppError('Tomografia não encontrada.', 404);
            }
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_TOMOGRAPHY_UPDATED,
                    title: 'Título da tomografia atualizado',
                    summary: `"${existing.title}" → "${updated.title}".`,
                    entityType: 'patient_tomography',
                    entityId: updated.id,
                    metadata: { previousTitle: existing.title, title: updated.title },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_TOMOGRAPHY_UPDATED,
                    entityType: 'patient_tomography',
                    entityId: updated.id,
                    subjectId: patientId,
                    metadata: { previousTitle: existing.title, title: updated.title },
                },
                tx,
            );
        });

        const detail = await this.repository.findDetail(patientId, tomographyId);
        if (!detail) {
            throw new AppError('Tomografia não encontrada.', 404);
        }
        return detail;
    }

    async saveAnnotations(
        patientId: string,
        tomographyId: string,
        data: UpdatePatientTomographyAnnotationsDTO,
        actorId: string,
    ): Promise<PatientTomographyAnnotation[]> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW, PERMISSIONS.TOMOGRAPHIES_EDIT]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomography_annotations_update');
        await this.assertPatientExists(patientId);

        const annotations = data.annotations as PatientTomographyAnnotation[];
        const updated = await this.repository.transaction(async (tx: TransactionClient) => {
            const existing = await this.repository.findStudyForUpdate(patientId, tomographyId, tx);
            if (!existing) {
                throw new AppError('Tomografia não encontrada.', 404);
            }
            if (data.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(data.expectedUpdatedAt).getTime()) {
                throw new AppError('Este registro foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'STALE_VERSION');
            }
            return this.repository.updateAnnotations(patientId, tomographyId, annotations, tx);
        });
        if (!updated) {
            throw new AppError('Tomografia não encontrada.', 404);
        }
        return Array.isArray(updated.annotations) ? updated.annotations : annotations;
    }

    async listImports(patientId: string, actorId: string, activeOnly: boolean): Promise<PatientTomographyImportView[]> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomography_imports_list');
        await this.assertPatientExists(patientId);
        return this.repository.listImports(patientId, activeOnly);
    }

    async delete(patientId: string, tomographyId: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.TOMOGRAPHIES_SHOW, PERMISSIONS.TOMOGRAPHIES_DELETE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_tomography_delete');
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId)) ?? DEFAULT_ACTOR_NAME;

        const storageRefs = await this.repository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const deleted = await this.repository.deleteStudy(patientId, tomographyId, tx);
            if (!deleted) {
                throw new AppError('Tomografia não encontrada.', 404);
            }
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_TOMOGRAPHY_DELETED,
                    title: 'Tomografia excluída',
                    summary: `${deleted.study.description ?? 'Tomografia'} foi removida do prontuário.`,
                    entityType: 'patient_tomography',
                    entityId: deleted.study.id,
                    metadata: {
                        modality: deleted.study.modality,
                        studyDate: deleted.study.studyDate,
                        instanceCount: deleted.study.instanceCount,
                    },
                    occurredAt: new Date(),
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_TOMOGRAPHY_DELETED,
                    entityType: 'patient_tomography',
                    entityId: deleted.study.id,
                    subjectId: patientId,
                    metadata: {
                        modality: deleted.study.modality,
                        instanceCount: deleted.study.instanceCount,
                    },
                },
                tx,
            );
            await this.patientActivityTracker.recalculate(patientId, tx);
            return deleted.storageRefs;
        });

        const deleteConcurrency = 15;
        let nextIndex = 0;
        const workers = Array.from({ length: Math.min(deleteConcurrency, storageRefs.length) }, async () => {
            while (nextIndex < storageRefs.length) {
                const ref = storageRefs[nextIndex++];
                await this.deleteStorageRefBestEffort(ref.storageDriver, ref.storageKey);
            }
        });
        await Promise.all(workers);
    }
}
