import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { UploadsService } from '@/modules/uploads/uploads.service';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IPatientsRepository } from '../registration/patients.repository';
import { resolveActorDisplayName } from '../shared/actor-display-name';
import { PatientAccessPolicy } from '../shared/patient-access-policy';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { IPatientFilesRepository, mapPatientFileRecordToView } from './patient-files.repository';
import type { CreatePatientFileDTO, PatientFilesListQuery } from './patient-files.schemas';
import type { PatientFileKind, PatientFileView } from './patient-files.types';

const DEFAULT_ACTOR_NAME = 'Profissional da equipe';
const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PDF_MIME_TYPE = 'application/pdf';
const DOCX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolvePatientFileKind(mimeType: string): PatientFileKind {
    const normalized = mimeType.trim().toLowerCase();
    if (normalized === PDF_MIME_TYPE) {
        return 'pdf';
    }
    if (normalized === DOCX_MIME_TYPE) {
        return 'docx';
    }
    if (IMAGE_MIME_TYPES.has(normalized)) {
        return 'image';
    }
    throw new AppError('Tipo de arquivo não suportado para arquivos do paciente.', 415, 'PATIENT_FILE_UNSUPPORTED_TYPE');
}

export class PatientFilesService {
    constructor(
        private readonly repository: IPatientFilesRepository,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById' | 'findByIdForUpdate'>,
        private readonly uploadsService: Pick<UploadsService, 'claimUpload' | 'releaseUpload' | 'deleteObjectAfterCommit'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
    ) {}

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
                entityType: 'patient_file',
                entityId: patientId,
                subjectId: patientId,
                metadata: {
                    reason: 'missing_patient_file_permission',
                    missingPermissions: missing,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar ou gerenciar arquivos do paciente.', 403);
        }
    }

    private async assertPatientExists(patientId: string): Promise<void> {
        if (!UUID_REGEX.test(patientId)) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
    }

    async list(patientId: string, actorId: string, query: PatientFilesListQuery) {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.PATIENT_FILES_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_files_list');
        await this.assertPatientExists(patientId);

        const { files, total } = await this.repository.findMany(patientId, {
            search: query.search,
            kind: query.kind,
            page: query.page,
            limit: query.limit,
        });
        return {
            files,
            meta: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages: Math.ceil(total / query.limit) || 1,
            },
        };
    }

    async create(patientId: string, data: CreatePatientFileDTO, actorId: string): Promise<PatientFileView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.PATIENT_FILES_SHOW, PERMISSIONS.PATIENT_FILES_UPLOAD]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_file_create');
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId)) ?? DEFAULT_ACTOR_NAME;

        const created = await this.repository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            const claimed = await this.uploadsService.claimUpload(
                {
                    uploadId: data.uploadId,
                    actorId,
                    expectedPurpose: 'patient_file',
                    ownerEntityType: 'patient',
                    ownerEntityId: patient.id,
                },
                tx,
            );
            const kind = resolvePatientFileKind(claimed.mimeType);

            const record = await this.repository.create(
                {
                    patientId: patient.id,
                    uploadId: claimed.id,
                    title: data.title,
                    description: data.description,
                    originalFilename: claimed.originalFilename,
                    mimeType: claimed.mimeType,
                    kind,
                    sizeBytes: claimed.sizeBytes,
                    uploadedById: actorId,
                    uploadedByName: actorName,
                },
                tx,
            );

            const displayName = record.title ?? record.originalFilename;
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_FILE_UPLOADED,
                    title: 'Arquivo adicionado ao prontuário',
                    summary: `"${displayName}" foi enviado ao prontuário.`,
                    entityType: 'patient_file',
                    entityId: record.id,
                    metadata: {
                        fileId: record.id,
                        title: record.title,
                        originalFilename: record.originalFilename,
                        kind: record.kind,
                        mimeType: record.mimeType,
                        sizeBytes: record.sizeBytes,
                    },
                    occurredAt: record.createdAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_FILE_UPLOADED,
                    entityType: 'patient_file',
                    entityId: record.id,
                    subjectId: patient.id,
                    metadata: {
                        kind: record.kind,
                        mimeType: record.mimeType,
                        sizeBytes: record.sizeBytes,
                        hasTitle: Boolean(record.title),
                        hasDescription: Boolean(record.description),
                    },
                },
                tx,
            );
            return record;
        });

        return mapPatientFileRecordToView(created, actorName);
    }

    async delete(patientId: string, fileId: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.PATIENT_FILES_SHOW, PERMISSIONS.PATIENT_FILES_DELETE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_file_delete');
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId)) ?? DEFAULT_ACTOR_NAME;

        const releasedRef = await this.repository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const existing = await this.repository.findRecordByIdForUpdate(patientId, fileId, tx);
            if (!existing) {
                throw new AppError('Arquivo não encontrado.', 404);
            }
            const deleted = await this.repository.delete(patientId, fileId, tx);
            if (!deleted) {
                throw new AppError('Arquivo não encontrado.', 404);
            }
            const released = await this.uploadsService.releaseUpload(
                {
                    uploadId: existing.uploadId,
                    expectedOwnerEntityType: 'patient',
                    expectedOwnerEntityId: patient.id,
                },
                tx,
            );

            const displayName = existing.title ?? existing.originalFilename;
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_FILE_DELETED,
                    title: 'Arquivo removido do prontuário',
                    summary: `"${displayName}" foi removido do prontuário.`,
                    entityType: 'patient_file',
                    entityId: existing.id,
                    metadata: {
                        fileId: existing.id,
                        title: existing.title,
                        originalFilename: existing.originalFilename,
                        kind: existing.kind,
                        mimeType: existing.mimeType,
                        sizeBytes: existing.sizeBytes,
                    },
                    occurredAt: new Date(),
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_FILE_DELETED,
                    entityType: 'patient_file',
                    entityId: existing.id,
                    subjectId: patient.id,
                    metadata: { kind: existing.kind, mimeType: existing.mimeType, sizeBytes: existing.sizeBytes },
                },
                tx,
            );
            return released;
        });

        await this.uploadsService.deleteObjectAfterCommit(releasedRef);
    }
}
