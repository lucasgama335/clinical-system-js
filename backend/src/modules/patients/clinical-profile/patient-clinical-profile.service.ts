import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IPatientsRepository } from '../registration/patients.repository';
import { PatientAccessPolicy } from '../shared/patient-access-policy';
import { resolveActorDisplayName } from '../shared/actor-display-name';
import { IPatientViewDedupeCache, PATIENT_VIEW_DEDUPE_TTL_SECONDS, shouldAuditPatientView } from '../shared/view-dedupe';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import {
    buildClinicalTimelineSummary,
    buildEmptyProfileView,
    computeProfileChangedFields,
    toProfileView,
} from './clinical-profile.mapper';
import { IPatientClinicalProfileRepository } from './patient-clinical-profile.repository';
import { UpsertPatientClinicalProfileDTO } from './patient-clinical-profile.schemas';
import {
    PatientClinicalProfileRecord,
    PatientClinicalProfileView,
    UpsertPatientClinicalProfilePersistenceInput,
} from './patient-clinical-profile.types';

export class PatientClinicalProfileService {
    constructor(
        private readonly clinicalProfileRepository: IPatientClinicalProfileRepository,
        private readonly patientsRepository: IPatientsRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly userPermissionsProvider?: IUserPermissionsProvider,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
    ) {}

    private async assertClinicalProfilePermissions(actorId: string, patientId: string, requiredPermissions: readonly string[]): Promise<void> {
        if (!this.userPermissionsProvider) {
            return;
        }
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL)) {
            return;
        }
        const missing = requiredPermissions.filter((perm) => !actorPermissions.includes(perm));
        if (missing.length > 0) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_profile',
                entityId: patientId,
                subjectId: patientId,
                metadata: {
                    reason: 'missing_clinical_profile_permission',
                    missingPermissions: missing,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar ou editar o perfil clínico.', 403);
        }
    }

    async show(patientId: string, actorId: string): Promise<PatientClinicalProfileView> {
        assertActorId(actorId);
        await this.assertClinicalProfilePermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_clinical_profile_show');

        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }

        const found = await this.clinicalProfileRepository.findByPatientId(patientId);

        const shouldRecordAudit = await shouldAuditPatientView(
            this.viewDedupeCache,
            `audit:patient-clinical-profile-viewed:${actorId}:${patient.id}`,
            PATIENT_VIEW_DEDUPE_TTL_SECONDS,
        );

        if (shouldRecordAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_CLINICAL_PROFILE_VIEWED,
                entityType: 'patient_clinical_profile',
                entityId: found?.profile.id ?? patient.id,
                subjectId: patient.id,
                metadata: { hasProfile: Boolean(found) },
            });
        }

        if (!found) {
            return buildEmptyProfileView(patient.id);
        }

        return toProfileView(found.profile, found.updatedByName);
    }

    async upsert(patientId: string, data: UpsertPatientClinicalProfileDTO, actorId: string): Promise<PatientClinicalProfileView> {
        assertActorId(actorId);
        await this.assertClinicalProfilePermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_clinical_profile_upsert');

        const { expectedUpdatedAt, ...fields } = data;

        if (fields.hasKnownAllergies === false && fields.allergies.length > 0) {
            throw new AppError('Remova as alergias listadas ou altere o status para "Possui alergias conhecidas".', 400);
        }

        const normalizedPayload: Omit<UpsertPatientClinicalProfilePersistenceInput, 'patientId' | 'updatedById' | 'updatedByName'> = {
            bloodType: fields.bloodType ?? null,
            hasKnownAllergies: fields.hasKnownAllergies ?? null,
            allergies: fields.hasKnownAllergies === false ? [] : fields.allergies,
            clinicalAlerts: fields.clinicalAlerts ?? null,
            chronicConditions: fields.chronicConditions,
            continuousMedications: fields.continuousMedications,
            pastSurgeries: fields.pastSurgeries,
            familyHistory: fields.familyHistory ?? null,
            smokingStatus: fields.smokingStatus ?? null,
            alcoholUse: fields.alcoholUse ?? null,
            physicalActivity: fields.physicalActivity ?? null,
            generalClinicalNotes: fields.generalClinicalNotes ?? null,
        };

        // Revalidação defensiva de domínio (independente da camada HTTP)
        if (normalizedPayload.hasKnownAllergies === true && normalizedPayload.allergies.length === 0) {
            throw new AppError('Informe ao menos uma alergia quando o paciente possuir alergias conhecidas.', 400);
        }
        if (normalizedPayload.hasKnownAllergies === null && normalizedPayload.allergies.length > 0) {
            throw new AppError('Confirme o status de alergias como "Possui alergias conhecidas" ao informar itens.', 400);
        }

        return this.clinicalProfileRepository.transaction(async (tx) => {
            // Bloqueia a linha do paciente (FOR UPDATE) para serializar inclusive a 1ª criação concorrente do perfil 1:1
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            const existing = await this.clinicalProfileRepository.findByPatientIdForUpdate(patientId, tx);

            // Controle de concorrência otimista obrigatório (evita Lost Update entre profissionais clínicos)
            if (expectedUpdatedAt === null && existing !== null) {
                throw new AppError('O perfil clínico deste paciente já foi preenchido por outro profissional enquanto você editava. Recarregue os dados e tente novamente.', 409);
            }

            if (expectedUpdatedAt !== null && (!existing || existing.updatedAt.getTime() !== expectedUpdatedAt.getTime())) {
                throw new AppError('O perfil clínico foi alterado por outro profissional enquanto você editava. Recarregue os dados e tente novamente.', 409);
            }

            const changedFields = computeProfileChangedFields(existing, normalizedPayload);

            // Idempotência: sem alterações efetivas não grava no banco, timeline, auditoria ou consulta `users`
            if (changedFields.length === 0) {
                if (!existing) {
                    return buildEmptyProfileView(patient.id);
                }

                const preservedActorName = existing.updatedByName?.trim() || (existing.updatedById ? await resolveActorDisplayName(this.usersRepository, existing.updatedById, { tx }) : null);

                return toProfileView(existing, preservedActorName);
            }

            // Só consulta o nome do operador quando haverá persistência efetiva
            const actorDisplayName = await resolveActorDisplayName(this.usersRepository, actorId, { tx });
            const isInitialCreation = existing === null;
            let saved: PatientClinicalProfileRecord;

            if (isInitialCreation) {
                saved = await this.clinicalProfileRepository.create(
                    {
                        patientId: patient.id,
                        ...normalizedPayload,
                        updatedById: actorId,
                        updatedByName: actorDisplayName,
                    },
                    tx,
                );
            } else {
                const updated = await this.clinicalProfileRepository.update(
                    patient.id,
                    {
                        ...normalizedPayload,
                        updatedById: actorId,
                        updatedByName: actorDisplayName,
                    },
                    tx,
                );
                if (!updated) {
                    throw new AppError('Perfil clínico não encontrado.', 404);
                }
                saved = updated;
            }

            // Timeline clínica (visibility: 'clinical' — sigilo médico estrito, sem vazar diagnósticos/alergias no texto)
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName: actorDisplayName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.CLINICAL_PROFILE_UPDATED,
                    title: isInitialCreation ? 'Perfil clínico preenchido' : 'Perfil clínico atualizado',
                    summary: buildClinicalTimelineSummary(changedFields, isInitialCreation),
                    entityType: 'patient_clinical_profile',
                    entityId: saved.id,
                    metadata: {
                        isInitialCreation,
                        changedFields,
                    },
                    occurredAt: saved.updatedAt,
                },
                tx,
            );

            // Auditoria LGPD sem dados sensíveis de saúde no metadata
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_CLINICAL_PROFILE_UPDATED,
                    entityType: 'patient_clinical_profile',
                    entityId: saved.id,
                    subjectId: patient.id,
                    metadata: {
                        isInitialCreation,
                        changedFields,
                    },
                },
                tx,
            );

            return toProfileView(saved, actorDisplayName);
        });
    }
}
