import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IPatientsRepository } from '../registration/patients.repository';
import { resolveActorDisplayName } from '../shared/actor-display-name';
import { PatientAccessPolicy } from '../shared/patient-access-policy';
import { IPatientActivityTracker, noopPatientActivityTracker } from '../shared/patient-activity-tracker';
import { IPatientViewDedupeCache, PATIENT_VIEW_DEDUPE_TTL_SECONDS, shouldAuditPatientView } from '../shared/view-dedupe';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { IPatientAnthropometryRepository } from './patient-anthropometry.repository';
import { CreatePatientAnthropometryDTO, UpdatePatientAnthropometryDTO } from './patient-anthropometry.schemas';
import { PatientAnthropometryMeasurementsJson, PatientAnthropometryRecord, PatientAnthropometryView } from './patient-anthropometry.types';

const DEFAULT_ACTOR_NAME = 'Profissional da equipe';

function buildSummaryText(title: string, m: PatientAnthropometryMeasurementsJson): string {
    const parts: string[] = [];
    if (m.weightKg !== null) {
        parts.push(`Peso: ${m.weightKg.toFixed(1)} kg`);
    }
    if (m.heightCm !== null) {
        parts.push(`Estatura: ${m.heightCm.toFixed(1)} cm`);
    }
    if (m.weightKg !== null && m.heightCm !== null) {
        const heightM = m.heightCm / 100;
        const bmi = m.weightKg / (heightM * heightM);
        parts.push(`IMC: ${bmi.toFixed(1)} kg/m²`);
    }
    if (m.circumferences.waistCm !== null) {
        parts.push(`Cintura: ${m.circumferences.waistCm.toFixed(1)} cm`);
    }
    return parts.length > 0 ? `${title} (${parts.join(' · ')}).` : title;
}

function toView(record: PatientAnthropometryRecord, fallbackActorName: string | null): PatientAnthropometryView {
    const creatorName = record.createdByName?.trim() || fallbackActorName;
    const editorName = record.updatedByName?.trim() || fallbackActorName;
    return {
        id: record.id,
        patientId: record.patientId,
        title: record.title,
        recordedAt: record.recordedAt,
        measurements: record.measurements,
        notes: record.notes,
        createdBy:
            record.createdById || creatorName
                ? {
                      id: record.createdById,
                      name: creatorName ?? DEFAULT_ACTOR_NAME,
                  }
                : null,
        updatedBy:
            record.updatedById || editorName
                ? {
                      id: record.updatedById,
                      name: editorName ?? DEFAULT_ACTOR_NAME,
                  }
                : null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

export class PatientAnthropometryService {
    constructor(
        private readonly anthropometryRepository: IPatientAnthropometryRepository,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById' | 'findByIdForUpdate'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly patientActivityTracker: IPatientActivityTracker = noopPatientActivityTracker,
    ) {}

    private async assertPermissions(actorId: string, patientId: string, requiredPermissions: readonly string[]): Promise<readonly string[]> {
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL)) {
            return actorPermissions;
        }
        const missing = requiredPermissions.filter((perm) => !actorPermissions.includes(perm));
        if (missing.length > 0) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_anthropometry',
                entityId: patientId,
                subjectId: patientId,
                metadata: {
                    reason: 'missing_medical_records_permission',
                    missingPermissions: missing,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar ou editar a avaliação antropométrica.', 403);
        }
        return actorPermissions;
    }

    private async assertPatientExists(patientId: string): Promise<void> {
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
    }

    async list(patientId: string, actorId: string): Promise<PatientAnthropometryView[]> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_anthropometry_list');
        await this.assertPatientExists(patientId);
        const assessments = await this.anthropometryRepository.findManyByPatientId(patientId);
        const shouldAudit = await shouldAuditPatientView(this.viewDedupeCache, `audit:patient-anthropometry-viewed:${actorId}:${patientId}`, PATIENT_VIEW_DEDUPE_TTL_SECONDS);
        if (shouldAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_ANTHROPOMETRY_VIEWED,
                entityType: 'patient_anthropometry',
                entityId: patientId,
                subjectId: patientId,
                metadata: { total: assessments.length },
            });
        }
        return assessments;
    }

    async show(patientId: string, assessmentId: string, actorId: string): Promise<PatientAnthropometryView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_anthropometry_show');
        await this.assertPatientExists(patientId);
        const assessment = await this.anthropometryRepository.findById(patientId, assessmentId);
        if (!assessment) {
            throw new AppError('Avaliação antropométrica não encontrada.', 404);
        }
        return assessment;
    }

    async create(patientId: string, data: CreatePatientAnthropometryDTO, actorId: string): Promise<PatientAnthropometryView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_anthropometry_create');
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId)) ?? DEFAULT_ACTOR_NAME;
        const title = data.title ?? 'Avaliação Antropométrica';
        const recordedAt = data.recordedAt ?? new Date();
        return this.anthropometryRepository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const created = await this.anthropometryRepository.create(
                {
                    patientId: patient.id,
                    title,
                    recordedAt,
                    measurements: data.measurements,
                    notes: data.notes,
                    createdById: actorId,
                    createdByName: actorName,
                    updatedById: actorId,
                    updatedByName: actorName,
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_ANTHROPOMETRY_CREATED,
                    title: 'Avaliação antropométrica registrada',
                    summary: buildSummaryText(created.title, created.measurements),
                    entityType: 'patient_anthropometry',
                    entityId: created.id,
                    metadata: {
                        title: created.title,
                        weightKg: created.measurements.weightKg,
                        heightCm: created.measurements.heightCm,
                    },
                    occurredAt: created.recordedAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_ANTHROPOMETRY_CREATED,
                    entityType: 'patient_anthropometry',
                    entityId: created.id,
                    subjectId: patient.id,
                    metadata: { title: created.title },
                },
                tx,
            );
            await this.patientActivityTracker.touchActivity(
                {
                    patientId: patient.id,
                    activityType: 'anthropometry',
                    occurredAt: created.recordedAt,
                    professionalId: actorId,
                },
                tx,
            );
            return toView(created, actorName);
        });
    }

    async update(patientId: string, assessmentId: string, data: UpdatePatientAnthropometryDTO, actorId: string): Promise<PatientAnthropometryView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_anthropometry_update');
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId)) ?? DEFAULT_ACTOR_NAME;
        return this.anthropometryRepository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const existing = await this.anthropometryRepository.findRecordByIdForUpdate(patient.id, assessmentId, tx);
            if (!existing) {
                throw new AppError('Avaliação antropométrica não encontrada.', 404);
            }
            if (data.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(data.expectedUpdatedAt).getTime()) {
                throw new AppError('Este registro foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'STALE_VERSION');
            }
            const title = data.title ?? 'Avaliação Antropométrica';
            const recordedAt = data.recordedAt ?? existing.recordedAt;
            const updated = await this.anthropometryRepository.update(
                existing.id,
                patient.id,
                {
                    title,
                    recordedAt,
                    measurements: data.measurements,
                    notes: data.notes,
                    updatedById: actorId,
                    updatedByName: actorName,
                },
                tx,
            );
            if (!updated) {
                throw new AppError('Avaliação antropométrica não encontrada.', 404);
            }
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_ANTHROPOMETRY_UPDATED,
                    title: 'Avaliação antropométrica atualizada',
                    summary: buildSummaryText(updated.title, updated.measurements),
                    entityType: 'patient_anthropometry',
                    entityId: updated.id,
                    metadata: {
                        title: updated.title,
                        weightKg: updated.measurements.weightKg,
                        heightCm: updated.measurements.heightCm,
                    },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_ANTHROPOMETRY_UPDATED,
                    entityType: 'patient_anthropometry',
                    entityId: updated.id,
                    subjectId: patient.id,
                    metadata: { title: updated.title },
                },
                tx,
            );
            await this.patientActivityTracker.recalculate(patient.id, tx);
            return toView(updated, actorName);
        });
    }

    async delete(patientId: string, assessmentId: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        const actorPermissions = await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_anthropometry_delete');
        const actorName = await resolveActorDisplayName(this.usersRepository, actorId);
        await this.anthropometryRepository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const existing = await this.anthropometryRepository.findRecordByIdForUpdate(patient.id, assessmentId, tx);
            if (!existing) {
                throw new AppError('Avaliação antropométrica não encontrada.', 404);
            }
            const canDelete = actorPermissions.includes(PERMISSIONS.ALL) || existing.createdById === null || existing.createdById === actorId;
            if (!canDelete) {
                await this.auditLogger.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'patient_anthropometry',
                    entityId: existing.id,
                    subjectId: patient.id,
                    metadata: {
                        reason: 'patient_anthropometry_author_only',
                        attemptedOperation: 'delete',
                        ownerId: existing.createdById,
                    },
                });
                throw new AppError('Acesso negado. Apenas o profissional criador ou um administrador pode excluir esta avaliação.', 403);
            }
            const deleted = await this.anthropometryRepository.delete(existing.id, patient.id, tx);
            if (!deleted) {
                throw new AppError('Avaliação antropométrica não encontrada.', 404);
            }
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_ANTHROPOMETRY_DELETED,
                    title: 'Avaliação antropométrica excluída',
                    summary: `${existing.title} foi removida do prontuário.`,
                    entityType: 'patient_anthropometry',
                    entityId: existing.id,
                    metadata: { title: existing.title },
                    occurredAt: new Date(),
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_ANTHROPOMETRY_DELETED,
                    entityType: 'patient_anthropometry',
                    entityId: existing.id,
                    subjectId: patient.id,
                    metadata: { title: existing.title },
                },
                tx,
            );
            await this.patientActivityTracker.recalculate(patient.id, tx);
        });
    }
}
