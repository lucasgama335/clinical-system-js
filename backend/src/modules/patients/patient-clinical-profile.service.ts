import { AppError } from '@/common/exceptions/AppError';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { isDeepStrictEqual } from 'node:util';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from './patient-timeline.service';
import { IPatientViewDedupeCache } from './patients.service';
import { IPatientClinicalProfileRepository } from './repositories/patient-clinical-profile.repository';
import { IPatientsRepository } from './repositories/patients.repository';
import { UpsertPatientClinicalProfileDTO } from './schemas/patient-clinical-profile.schemas';
import { PatientClinicalProfileRecord, PatientClinicalProfileView, UpsertPatientClinicalProfilePersistenceInput } from './types/patient-clinical-profile.types';
import { PATIENT_TIMELINE_ACTIONS } from './types/patient-timeline.types';

const CLINICAL_PROFILE_VIEW_DEDUPE_TTL_SECONDS = 30;
const MAX_ACTOR_NAME_LENGTH = 200;

const CLINICAL_PROFILE_FIELDS = [
    'bloodType',
    'hasKnownAllergies',
    'allergies',
    'clinicalAlerts',
    'chronicConditions',
    'continuousMedications',
    'pastSurgeries',
    'familyHistory',
    'smokingStatus',
    'alcoholUse',
    'physicalActivity',
    'generalClinicalNotes',
] as const;

type ClinicalProfileComparableField = (typeof CLINICAL_PROFILE_FIELDS)[number];

const CLINICAL_FIELD_LABELS: Record<ClinicalProfileComparableField, string> = {
    bloodType: 'Tipo sanguíneo',
    hasKnownAllergies: 'Status de alergias',
    allergies: 'Alergias',
    clinicalAlerts: 'Alertas clínicos',
    chronicConditions: 'Condições crônicas',
    continuousMedications: 'Medicamentos contínuos',
    pastSurgeries: 'Cirurgias e internações',
    familyHistory: 'Histórico familiar',
    smokingStatus: 'Tabagismo',
    alcoholUse: 'Etilismo',
    physicalActivity: 'Atividade física',
    generalClinicalNotes: 'Observações clínicas gerais',
};

function truncateActorName(value: string): string {
    const trimmed = value.trim();
    return trimmed.length > MAX_ACTOR_NAME_LENGTH ? `${trimmed.slice(0, MAX_ACTOR_NAME_LENGTH - 3)}...` : trimmed;
}

function buildEmptyProfileView(patientId: string): PatientClinicalProfileView {
    return {
        id: null,
        patientId,
        exists: false,
        bloodType: null,
        hasKnownAllergies: null,
        allergies: [],
        clinicalAlerts: null,
        chronicConditions: [],
        continuousMedications: [],
        pastSurgeries: [],
        familyHistory: null,
        smokingStatus: null,
        alcoholUse: null,
        physicalActivity: null,
        generalClinicalNotes: null,
        updatedById: null,
        updatedByName: null,
        createdAt: null,
        updatedAt: null,
    };
}

function toProfileView(record: PatientClinicalProfileRecord, updatedByName: string | null): PatientClinicalProfileView {
    return {
        id: record.id,
        patientId: record.patientId,
        exists: true,
        bloodType: record.bloodType,
        hasKnownAllergies: record.hasKnownAllergies,
        allergies: record.allergies,
        clinicalAlerts: record.clinicalAlerts,
        chronicConditions: record.chronicConditions,
        continuousMedications: record.continuousMedications,
        pastSurgeries: record.pastSurgeries,
        familyHistory: record.familyHistory,
        smokingStatus: record.smokingStatus,
        alcoholUse: record.alcoholUse,
        physicalActivity: record.physicalActivity,
        generalClinicalNotes: record.generalClinicalNotes,
        updatedById: record.updatedById,
        updatedByName: updatedByName ?? record.updatedByName ?? null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

function computeChangedFields(
    existing: PatientClinicalProfileRecord | null,
    next: Omit<UpsertPatientClinicalProfilePersistenceInput, 'patientId' | 'updatedById' | 'updatedByName'>,
): ClinicalProfileComparableField[] {
    const baseline = existing ?? buildEmptyProfileView('');
    // `isDeepStrictEqual` ignora a reordenação interna de chaves do `jsonb` no PostgreSQL
    return CLINICAL_PROFILE_FIELDS.filter((field) => !isDeepStrictEqual(baseline[field], next[field]));
}

function buildClinicalTimelineSummary(changedFields: readonly ClinicalProfileComparableField[], isInitialCreation: boolean): string {
    const uniqueLabels: string[] = [];
    for (const field of changedFields) {
        const label = field === 'hasKnownAllergies' && changedFields.includes('allergies') ? CLINICAL_FIELD_LABELS.allergies : CLINICAL_FIELD_LABELS[field];
        if (!uniqueLabels.includes(label)) {
            uniqueLabels.push(label);
        }
    }

    const prefix = isInitialCreation ? 'Seções preenchidas' : 'Seções atualizadas';
    if (uniqueLabels.length <= 4) {
        return `${prefix}: ${uniqueLabels.join(', ')}.`;
    }

    const remaining = uniqueLabels.length - 4;
    return `${prefix}: ${uniqueLabels.slice(0, 4).join(', ')} e mais ${remaining} ${remaining === 1 ? 'seção' : 'seções'}.`;
}

export class PatientClinicalProfileService {
    constructor(
        private readonly clinicalProfileRepository: IPatientClinicalProfileRepository,
        private readonly patientsRepository: IPatientsRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly userPermissionsProvider?: IUserPermissionsProvider,
    ) {}

    private assertActorId(actorId: string): void {
        if (!actorId || actorId.trim().length === 0) {
            throw new AppError('Usuário não autenticado.', 401);
        }
    }

    private async assertClinicalProfilePermissions(actorId: string, patientId: string, requiredPermissions: readonly string[]): Promise<void> {
        if (!this.userPermissionsProvider) {
            return;
        }
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes('*')) {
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

    private async resolveActorDisplayName(actorId: string, tx?: TransactionClient): Promise<string | null> {
        if (!this.usersRepository) {
            return null;
        }
        const actor = await this.usersRepository.findById(actorId, tx);
        if (!actor) {
            return null;
        }
        const fullName = [actor.firstName, actor.lastName].filter(Boolean).join(' ').trim();
        return fullName ? truncateActorName(fullName) : null;
    }

    async show(patientId: string, actorId: string): Promise<PatientClinicalProfileView> {
        this.assertActorId(actorId);
        await this.assertClinicalProfilePermissions(actorId, patientId, ['medical-records:show']);

        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }

        const found = await this.clinicalProfileRepository.findByPatientId(patientId);

        let shouldRecordAudit = true;
        if (this.viewDedupeCache) {
            const dedupeKey = `audit:patient-clinical-profile-viewed:${actorId}:${patient.id}`;
            try {
                const acquired = await this.viewDedupeCache.set(dedupeKey, '1', 'EX', CLINICAL_PROFILE_VIEW_DEDUPE_TTL_SECONDS, 'NX');
                shouldRecordAudit = acquired === 'OK';
            } catch {
                // Fail-open: em caso de falha no Redis, garante registro LGPD
                shouldRecordAudit = true;
            }
        }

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
        this.assertActorId(actorId);
        await this.assertClinicalProfilePermissions(actorId, patientId, ['medical-records:show', 'medical-records:update']);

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

            const changedFields = computeChangedFields(existing, normalizedPayload);

            // Idempotência: sem alterações efetivas não grava no banco, timeline, auditoria ou consulta `users`
            if (changedFields.length === 0) {
                if (!existing) {
                    return buildEmptyProfileView(patient.id);
                }

                const preservedActorName = existing.updatedByName?.trim() || (existing.updatedById ? await this.resolveActorDisplayName(existing.updatedById, tx) : null);

                return toProfileView(existing, preservedActorName);
            }

            // Só consulta o nome do operador quando haverá persistência efetiva
            const actorDisplayName = await this.resolveActorDisplayName(actorId, tx);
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
