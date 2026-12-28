import type { IStorageProvider } from '@/common/infra/providers/storage/storage.provider';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { maskCpfForList } from '@/common/utils/cpf';
import { logger } from '@/common/utils/logger';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { UploadsService } from '@/modules/uploads/uploads.service';
import type { IPatientFilesRepository } from '../files/patient-files.repository';
import type { IPatientTomographiesRepository } from '../tomographies/patient-tomographies.repository';
import { PatientAccessPolicy, PatientAccessSummary } from '../shared/patient-access-policy';
import { IPatientViewDedupeCache, PATIENT_VIEW_DEDUPE_TTL_SECONDS, shouldAuditPatientView } from '../shared/view-dedupe';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { assertPatientDomainInvariants, buildPatientCreatePersistenceInput, buildUpdatedFieldsSummary, normalizePatientUpdatePayload } from './patient-domain';
import { getCurrentPatientCommunicationConsentPolicy, type PatientCommunicationConsentPolicy } from './patient-communication-consent.catalog';
import { IPatientsRepository } from './patients.repository';
import { CreatePatientDTO, UpdatePatientDTO } from './patients.schemas';
import { PaginatedPatientsResponse, Patient, PatientListAccessScope, PatientsFilters, PatientWithAvatarUrl, toPatientWithAvatarUrl } from './patients.types';

export type { IPatientViewDedupeCache };

export type IPatientAvatarUploadManager = Pick<UploadsService, 'claimUpload' | 'releaseUpload' | 'deleteObjectAfterCommit'>;

export class PatientsService {
    constructor(
        private readonly patientsRepository: IPatientsRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly uploadsService?: IPatientAvatarUploadManager,
        private readonly patientFilesRepository?: Pick<IPatientFilesRepository, 'findUploadIdsByPatient'>,
        private readonly patientTomographiesRepository?: Pick<IPatientTomographiesRepository, 'findImportStorageRefsByPatient'>,
        private readonly tomographyStorageProvider?: Pick<IStorageProvider, 'driver' | 'deleteObject'>,
    ) {}

    private requireUploadsService(): IPatientAvatarUploadManager {
        if (!this.uploadsService) {
            throw new AppError('Serviço de uploads não configurado.', 500, 'UPLOAD_SERVICE_UNAVAILABLE');
        }

        return this.uploadsService;
    }

    getCommunicationConsentPolicy(): PatientCommunicationConsentPolicy {
        return getCurrentPatientCommunicationConsentPolicy();
    }

    async getAccessSummary(actorId: string): Promise<PatientAccessSummary> {
        if (!this.patientAccessPolicy) {
            return {
                canAccess: true,
                visibilityScope: 'all',
                hasActiveGrants: false,
                hasLinkedPatients: true,
            };
        }
        return this.patientAccessPolicy.getAccessSummary(actorId);
    }

    async list(page: number, limit: number, filters?: PatientsFilters, actorId?: string): Promise<PaginatedPatientsResponse> {
        let accessScope: PatientListAccessScope | undefined;
        if (this.patientAccessPolicy && actorId) {
            accessScope = await this.patientAccessPolicy.resolveListScope(actorId);
        }
        const { patients, total } = await this.patientsRepository.findMany(page, limit, filters, accessScope);
        const totalPages = Math.ceil(total / limit) || 1;
        return {
            patients: patients.map((patient) => ({
                ...toPatientWithAvatarUrl(patient),
                cpf: maskCpfForList(patient.cpf),
            })),
            meta: {
                page,
                limit,
                total,
                totalPages,
                ...(accessScope ? { visibilityScope: accessScope.scope } : {}),
            },
        };
    }

    async show(id: string, actorId: string): Promise<PatientWithAvatarUrl> {
        assertActorId(actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, id, 'patient_show');
        const patient = await this.patientsRepository.findById(id);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        const shouldRecordAudit = await shouldAuditPatientView(this.viewDedupeCache, `audit:patient-viewed:${actorId}:${patient.id}`, PATIENT_VIEW_DEDUPE_TTL_SECONDS);
        if (shouldRecordAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_VIEWED,
                entityType: 'patient',
                entityId: patient.id,
                subjectId: patient.id,
            });
        }
        return toPatientWithAvatarUrl(patient);
    }

    async create(data: CreatePatientDTO, actorId: string): Promise<PatientWithAvatarUrl> {
        assertActorId(actorId);
        const persistencePayload = buildPatientCreatePersistenceInput(data, actorId);
        assertPatientDomainInvariants({
            birthDate: persistencePayload.birthDate,
            isIncapable: persistencePayload.isIncapable ?? false,
            coverageType: persistencePayload.coverageType ?? 'particular',
            insuranceName: persistencePayload.insuranceName ?? null,
            insuranceCardNumber: persistencePayload.insuranceCardNumber ?? null,
            legalGuardianName: persistencePayload.legalGuardianName ?? null,
            legalGuardianRelationship: persistencePayload.legalGuardianRelationship ?? null,
            legalGuardianPhone: persistencePayload.legalGuardianPhone ?? null,
        });
        const created = await this.patientsRepository.transaction(async (tx) => {
            const createdPatient = await this.patientsRepository.create(persistencePayload, tx);
            const coverageDescription =
                createdPatient.coverageType === 'convenio'
                    ? `atendimento por convênio${createdPatient.insuranceName ? ` (${createdPatient.insuranceName})` : ''}`
                    : 'atendimento particular';
            const guardianSuffix = createdPatient.legalGuardianName ? ' · com responsável legal' : '';
            await this.timelineRecorder.record(
                {
                    patientId: createdPatient.id,
                    actorId,
                    category: 'registration',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_CREATED,
                    title: 'Cadastro do paciente realizado',
                    summary: `Ficha aberta com ${coverageDescription}${guardianSuffix}.`,
                    entityType: 'patient',
                    entityId: createdPatient.id,
                    metadata: {
                        coverageType: createdPatient.coverageType,
                        hasLegalGuardian: Boolean(createdPatient.legalGuardianName),
                        hasSpouse: Boolean(createdPatient.spouseName),
                    },
                    occurredAt: createdPatient.createdAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_CREATED,
                    entityType: 'patient',
                    entityId: createdPatient.id,
                    subjectId: createdPatient.id,
                    metadata: {
                        coverageType: createdPatient.coverageType,
                        hasLegalGuardian: Boolean(createdPatient.legalGuardianName),
                        hasSpouse: Boolean(createdPatient.spouseName),
                    },
                },
                tx,
            );
            if (createdPatient.whatsappOptIn) {
                await this.timelineRecorder.record(
                    {
                        patientId: createdPatient.id,
                        actorId,
                        category: 'communication',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.WHATSAPP_OPT_IN,
                        title: 'Consentimento para comunicações registrado',
                        summary: `Aceite registrado na recepção (termo versão ${createdPatient.whatsappConsentVersion ?? '-'}).`,
                        entityType: 'patient',
                        entityId: createdPatient.id,
                        metadata: { consentVersion: createdPatient.whatsappConsentVersion },
                        occurredAt: createdPatient.createdAt,
                    },
                    tx,
                );
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.PATIENT_WHATSAPP_OPT_IN,
                        entityType: 'patient',
                        entityId: createdPatient.id,
                        subjectId: createdPatient.id,
                        metadata: { consentVersion: createdPatient.whatsappConsentVersion, source: createdPatient.whatsappOptInSource },
                    },
                    tx,
                );
            }
            return createdPatient;
        });
        return toPatientWithAvatarUrl(created);
    }

    async update(id: string, data: UpdatePatientDTO, actorId: string): Promise<PatientWithAvatarUrl> {
        assertActorId(actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, id, 'patient_update');
        const { expectedUpdatedAt, ...rawFields } = data;
        const definedEntries = Object.entries(rawFields).filter(([, value]) => value !== undefined);
        if (definedEntries.length === 0) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }
        const saved = await this.patientsRepository.transaction(async (tx) => {
            const existing = await this.patientsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            if (expectedUpdatedAt && existing.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
                throw new AppError('Este cadastro foi alterado por outro usuário enquanto você editava. Recarregue os dados e tente novamente.', 409);
            }
            const updatePayload = normalizePatientUpdatePayload(definedEntries, existing, actorId);
            const whatsappOptInGranted = updatePayload.whatsappOptIn === true;
            const whatsappOptInRevoked = updatePayload.whatsappOptIn === false;
            const effectiveCoverageType = updatePayload.coverageType ?? existing.coverageType;
            assertPatientDomainInvariants({
                birthDate: updatePayload.birthDate ?? existing.birthDate,
                isIncapable: updatePayload.isIncapable ?? existing.isIncapable,
                coverageType: effectiveCoverageType,
                insuranceName: updatePayload.insuranceName !== undefined ? updatePayload.insuranceName : existing.insuranceName,
                insuranceCardNumber: updatePayload.insuranceCardNumber !== undefined ? updatePayload.insuranceCardNumber : existing.insuranceCardNumber,
                legalGuardianName: updatePayload.legalGuardianName !== undefined ? updatePayload.legalGuardianName : existing.legalGuardianName,
                legalGuardianRelationship: updatePayload.legalGuardianRelationship !== undefined ? updatePayload.legalGuardianRelationship : existing.legalGuardianRelationship,
                legalGuardianPhone: updatePayload.legalGuardianPhone !== undefined ? updatePayload.legalGuardianPhone : existing.legalGuardianPhone,
            });
            const changedFields = Object.entries(updatePayload)
                .filter(([key, value]) => value !== undefined && existing[key as keyof Patient] !== value)
                .map(([key]) => key);
            if (changedFields.length === 0) {
                return existing;
            }
            updatePayload.updatedById = actorId;
            const updated = await this.patientsRepository.update(id, updatePayload, tx);
            if (!updated) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            await this.timelineRecorder.record(
                {
                    patientId: id,
                    actorId,
                    category: 'registration',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_UPDATED,
                    title: 'Dados cadastrais atualizados',
                    summary: buildUpdatedFieldsSummary(changedFields),
                    entityType: 'patient',
                    entityId: id,
                    metadata: { changedFields },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_UPDATED,
                    entityType: 'patient',
                    entityId: id,
                    subjectId: id,
                    metadata: { changedFields },
                },
                tx,
            );
            if (whatsappOptInGranted) {
                await this.timelineRecorder.record(
                    {
                        patientId: id,
                        actorId,
                        category: 'communication',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.WHATSAPP_OPT_IN,
                        title: 'Consentimento para comunicações registrado',
                        summary: `Aceite registrado na recepção (termo versão ${updated.whatsappConsentVersion ?? '-'}).`,
                        entityType: 'patient',
                        entityId: id,
                        metadata: { consentVersion: updated.whatsappConsentVersion },
                        occurredAt: updated.updatedAt,
                    },
                    tx,
                );
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.PATIENT_WHATSAPP_OPT_IN,
                        entityType: 'patient',
                        entityId: id,
                        subjectId: id,
                        metadata: { consentVersion: updated.whatsappConsentVersion, source: updated.whatsappOptInSource },
                    },
                    tx,
                );
            } else if (whatsappOptInRevoked) {
                await this.timelineRecorder.record(
                    {
                        patientId: id,
                        actorId,
                        category: 'communication',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.WHATSAPP_OPT_OUT,
                        title: 'Consentimento para comunicações revogado',
                        summary: 'Paciente ou responsável solicitou o cancelamento do recebimento de comunicações.',
                        entityType: 'patient',
                        entityId: id,
                        metadata: { consentVersion: existing.whatsappConsentVersion },
                        occurredAt: updated.updatedAt,
                    },
                    tx,
                );
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.PATIENT_WHATSAPP_OPT_OUT,
                        entityType: 'patient',
                        entityId: id,
                        subjectId: id,
                        metadata: { consentVersion: existing.whatsappConsentVersion, source: 'reception' },
                    },
                    tx,
                );
            }
            return updated;
        });
        return toPatientWithAvatarUrl(saved);
    }

    async setAvatar(id: string, uploadId: string, actorId: string): Promise<PatientWithAvatarUrl> {
        assertActorId(actorId);
        const uploadsService = this.requireUploadsService();
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, id, 'patient_avatar_update');

        const { patient, releasedRef } = await this.patientsRepository.transaction(async (tx) => {
            const existing = await this.patientsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            const previousAvatarUploadId = existing.avatarUploadId;
            if (previousAvatarUploadId === uploadId) {
                return { patient: existing, releasedRef: null };
            }

            const claimed = await uploadsService.claimUpload(
                {
                    uploadId,
                    actorId,
                    expectedPurpose: 'patient_avatar',
                    ownerEntityType: 'patient',
                    ownerEntityId: existing.id,
                },
                tx,
            );

            const updated = await this.patientsRepository.updateAvatar(existing.id, claimed.id, actorId, tx);
            if (!updated) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            const released = previousAvatarUploadId
                ? await uploadsService.releaseUpload(
                      {
                          uploadId: previousAvatarUploadId,
                          expectedOwnerEntityType: 'patient',
                          expectedOwnerEntityId: existing.id,
                      },
                      tx,
                  )
                : null;

            const isReplacement = Boolean(previousAvatarUploadId);

            await this.timelineRecorder.record(
                {
                    patientId: existing.id,
                    actorId,
                    category: 'registration',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_AVATAR_UPDATED,
                    title: isReplacement ? 'Foto do paciente atualizada' : 'Foto do paciente adicionada',
                    summary: isReplacement ? 'A foto de identificação do paciente foi substituída.' : 'Uma foto de identificação foi adicionada ao cadastro do paciente.',
                    entityType: 'patient',
                    entityId: existing.id,
                    metadata: {
                        avatarUploadId: claimed.id,
                        replacedPrevious: isReplacement,
                    },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_AVATAR_UPDATED,
                    entityType: 'patient',
                    entityId: existing.id,
                    subjectId: existing.id,
                    metadata: {
                        avatarUploadId: claimed.id,
                        replacedPrevious: isReplacement,
                    },
                },
                tx,
            );

            return { patient: updated, releasedRef: released };
        });

        await uploadsService.deleteObjectAfterCommit(releasedRef);
        return toPatientWithAvatarUrl(patient);
    }

    async removeAvatar(id: string, actorId: string): Promise<PatientWithAvatarUrl> {
        assertActorId(actorId);
        const uploadsService = this.requireUploadsService();
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, id, 'patient_avatar_remove');

        const { patient, releasedRef } = await this.patientsRepository.transaction(async (tx) => {
            const existing = await this.patientsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            const previousAvatarUploadId = existing.avatarUploadId;
            if (!previousAvatarUploadId) {
                return { patient: existing, releasedRef: null };
            }

            const updated = await this.patientsRepository.updateAvatar(existing.id, null, actorId, tx);
            if (!updated) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            const released = await uploadsService.releaseUpload(
                {
                    uploadId: previousAvatarUploadId,
                    expectedOwnerEntityType: 'patient',
                    expectedOwnerEntityId: existing.id,
                },
                tx,
            );

            await this.timelineRecorder.record(
                {
                    patientId: existing.id,
                    actorId,
                    category: 'registration',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_AVATAR_REMOVED,
                    title: 'Foto do paciente removida',
                    summary: 'A foto de identificação foi removida do cadastro do paciente.',
                    entityType: 'patient',
                    entityId: existing.id,
                    metadata: {
                        previousAvatarUploadId,
                    },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_AVATAR_REMOVED,
                    entityType: 'patient',
                    entityId: existing.id,
                    subjectId: existing.id,
                    metadata: {
                        previousAvatarUploadId,
                    },
                },
                tx,
            );

            return { patient: updated, releasedRef: released };
        });

        await uploadsService.deleteObjectAfterCommit(releasedRef);
        return toPatientWithAvatarUrl(patient);
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, id, 'patient_delete');

        const releasedRefs: Array<Awaited<ReturnType<IPatientAvatarUploadManager['releaseUpload']>>> = [];
        let tomographyImportStorageRefs: Array<{ storageDriver: string; storageKey: string }> = [];
        await this.patientsRepository.transaction(async (tx) => {
            const existing = await this.patientsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const hasClinicalRecords = await this.patientsRepository.hasClinicalRecords(id, tx);
            if (hasClinicalRecords) {
                throw new AppError('Não é possível excluir este paciente pois existem registros clínicos vinculados ao prontuário.', 409);
            }
            if (this.patientTomographiesRepository) {
                tomographyImportStorageRefs = await this.patientTomographiesRepository.findImportStorageRefsByPatient(id, tx);
            }
            const released =
                existing.avatarUploadId && this.uploadsService
                    ? await this.uploadsService.releaseUpload(
                          {
                              uploadId: existing.avatarUploadId,
                              expectedOwnerEntityType: 'patient',
                              expectedOwnerEntityId: existing.id,
                          },
                          tx,
                      )
                    : null;
            if (released) {
                releasedRefs.push(released);
            }
            if (this.uploadsService && this.patientFilesRepository) {
                const fileUploadIds = await this.patientFilesRepository.findUploadIdsByPatient(id, tx);
                for (const uploadId of fileUploadIds) {
                    const releasedFile = await this.uploadsService.releaseUpload(
                        {
                            uploadId,
                            expectedOwnerEntityType: 'patient',
                            expectedOwnerEntityId: existing.id,
                        },
                        tx,
                    );
                    if (releasedFile) {
                        releasedRefs.push(releasedFile);
                    }
                }
            }
            const deleted = await this.patientsRepository.delete(id, tx);
            if (!deleted) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_DELETED,
                    entityType: 'patient',
                    entityId: id,
                    subjectId: id,
                },
                tx,
            );
        });

        if (this.uploadsService) {
            if (releasedRefs.length === 0) {
                await this.uploadsService.deleteObjectAfterCommit(null);
            } else {
                for (const releasedRef of releasedRefs) {
                    await this.uploadsService.deleteObjectAfterCommit(releasedRef);
                }
            }
        }

        if (this.tomographyStorageProvider && tomographyImportStorageRefs.length > 0) {
            const storageProvider = this.tomographyStorageProvider;
            const deleteConcurrency = 15;
            let nextIndex = 0;
            const workers = Array.from({ length: Math.min(deleteConcurrency, tomographyImportStorageRefs.length) }, async () => {
                while (nextIndex < tomographyImportStorageRefs.length) {
                    const ref = tomographyImportStorageRefs[nextIndex++];
                    if (ref.storageDriver !== storageProvider.driver) {
                        continue;
                    }
                    try {
                        await storageProvider.deleteObject(ref.storageKey);
                    } catch (error) {
                        logger.warn(
                            { err: error, storageDriver: ref.storageDriver, storageKey: ref.storageKey, patientId: id },
                            '[Patients] Falha ao remover artefato de importação de tomografia após exclusão do paciente.',
                        );
                    }
                }
            });
            await Promise.all(workers);
        }
    }
}
