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
import { resolveBudgetCapabilities } from '../budgets/patient-budgets.domain';
import type { IPatientBudgetsRepository } from '../budgets/patient-budgets.repository';
import type { PatientBudgetListRecord } from '../budgets/patient-budgets.types';
import { IPatientOdontogramRepository } from './patient-odontogram.repository';
import { CreatePatientOdontogramDTO, normalizeOdontogramTeethMap, UpdatePatientOdontogramDTO } from './patient-odontogram.schemas';
import { OdontogramDentitionMode, PatientOdontogramRecord, PatientOdontogramView } from './patient-odontogram.types';

const DEFAULT_ACTOR_NAME = 'Profissional da equipe';

function buildDefaultTitle(mode: OdontogramDentitionMode): string {
    return mode === 'deciduous' ? 'Odontograma — Decídua' : 'Odontograma — Permanente';
}

function inferBudgetDentitionMode(items: PatientBudgetListRecord['items']): OdontogramDentitionMode {
    let hasDeciduous = false;
    let hasPermanent = false;
    for (const item of items) {
        if (item.serviceType !== 'odontologia') continue;
        for (const region of item.regions ?? []) {
            if (region.kind !== 'tooth') continue;
            if (/^[5-8]/.test(region.code)) hasDeciduous = true;
            else if (/^[1-4]/.test(region.code)) hasPermanent = true;
        }
    }
    return hasDeciduous && !hasPermanent ? 'deciduous' : 'permanent';
}

function toOdontogramView(record: PatientOdontogramRecord, fallbackActorName: string | null): PatientOdontogramView {
    const dentitionMode: OdontogramDentitionMode = record.dentitionMode === 'deciduous' ? 'deciduous' : 'permanent';
    const creatorName = record.createdByName?.trim() || fallbackActorName;
    const editorName = record.updatedByName?.trim() || fallbackActorName;
    return {
        id: record.id,
        patientId: record.patientId,
        title: record.title,
        recordedAt: record.recordedAt,
        dentitionMode,
        teeth: record.teeth ?? {},
        generalNotes: record.generalNotes,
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

export class PatientOdontogramService {
    constructor(
        private readonly odontogramRepository: IPatientOdontogramRepository,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById' | 'findByIdForUpdate'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly patientActivityTracker: IPatientActivityTracker = noopPatientActivityTracker,
        private readonly budgetsRepository?: Pick<IPatientBudgetsRepository, 'findById' | 'linkOdontogram'>,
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
                entityType: 'patient_odontogram',
                entityId: patientId,
                subjectId: patientId,
                metadata: {
                    reason: 'missing_medical_records_permission',
                    missingPermissions: missing,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar ou editar o odontograma.', 403);
        }
        return actorPermissions;
    }

    private async assertPatientExists(patientId: string): Promise<void> {
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
    }

    async list(patientId: string, actorId: string): Promise<PatientOdontogramView[]> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_odontogram_list');
        await this.assertPatientExists(patientId);
        const odontograms = await this.odontogramRepository.findManyByPatientId(patientId);
        const shouldAudit = await shouldAuditPatientView(this.viewDedupeCache, `audit:patient-odontogram-viewed:${actorId}:${patientId}`, PATIENT_VIEW_DEDUPE_TTL_SECONDS);
        if (shouldAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_ODONTOGRAM_VIEWED,
                entityType: 'patient_odontogram',
                entityId: patientId,
                subjectId: patientId,
                metadata: { total: odontograms.length },
            });
        }
        return odontograms;
    }

    async show(patientId: string, odontogramId: string, actorId: string): Promise<PatientOdontogramView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_odontogram_show');
        await this.assertPatientExists(patientId);
        const odontogram = await this.odontogramRepository.findById(patientId, odontogramId);
        if (!odontogram) {
            throw new AppError('Odontograma não encontrado.', 404);
        }
        return odontogram;
    }

    async create(patientId: string, data: CreatePatientOdontogramDTO, actorId: string): Promise<PatientOdontogramView> {
        assertActorId(actorId);
        const actorPermissions = await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_odontogram_create');
        const normalizedTeeth = normalizeOdontogramTeethMap(data.teeth);
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId)) ?? DEFAULT_ACTOR_NAME;

        let budgetRecord: PatientBudgetListRecord | null = null;
        if (data.budgetId) {
            if (!this.budgetsRepository) {
                throw new AppError('Serviço de orçamentos não configurado para vincular o odontograma.', 500);
            }
            budgetRecord = await this.budgetsRepository.findById(patientId, data.budgetId);
            if (!budgetRecord) {
                throw new AppError('Orçamento não encontrado.', 404);
            }
            const realizanteIds = budgetRecord.items
                .map((item) => item.professionalId)
                .filter((id): id is string => Boolean(id));
            const capabilities = resolveBudgetCapabilities(
                {
                    createdById: budgetRecord.budget.createdById,
                    responsibleProfessionalId: budgetRecord.budget.responsibleProfessionalId,
                    realizanteProfessionalIds: realizanteIds,
                },
                actorId,
                actorPermissions,
            );
            if (!capabilities.canView) {
                await this.auditLogger.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'patient_budget',
                    entityId: budgetRecord.budget.id,
                    subjectId: patientId,
                    metadata: {
                        reason: 'budget_view_scope_denied',
                        attemptedOperation: 'patient_odontogram_create_from_budget',
                    },
                });
                throw new AppError('Acesso negado. Você não possui permissão ou vínculo para acessar este orçamento.', 403);
            }
            if (budgetRecord.budget.status !== 'approved') {
                throw new AppError('O odontograma só pode ser criado para orçamentos aprovados.', 409, 'BUDGET_NOT_APPROVED');
            }
            if (!budgetRecord.items.some((item) => item.serviceType === 'odontologia')) {
                throw new AppError('Este orçamento não possui procedimentos odontológicos.', 400, 'BUDGET_WITHOUT_DENTAL_ITEMS');
            }
            if (budgetRecord.budget.odontogramId) {
                throw new AppError('Este orçamento já possui um odontograma vinculado.', 409, 'BUDGET_ODONTOGRAM_ALREADY_LINKED');
            }
        }

        const dentitionMode: OdontogramDentitionMode =
            data.dentitionMode ?? (budgetRecord ? inferBudgetDentitionMode(budgetRecord.items) : 'permanent');
        const title =
            data.title ??
            (budgetRecord ? `Odontograma — Orçamento nº ${budgetRecord.budget.number}` : buildDefaultTitle(dentitionMode));
        const recordedAt = data.recordedAt ?? new Date();
        return this.odontogramRepository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const created = await this.odontogramRepository.create(
                {
                    patientId: patient.id,
                    title,
                    recordedAt,
                    dentitionMode,
                    teeth: normalizedTeeth,
                    generalNotes: data.generalNotes,
                    createdById: actorId,
                    createdByName: actorName,
                    updatedById: actorId,
                    updatedByName: actorName,
                },
                tx,
            );
            if (budgetRecord && this.budgetsRepository) {
                const linked = await this.budgetsRepository.linkOdontogram(patientId, budgetRecord.budget.id, created.id, tx);
                if (!linked) {
                    throw new AppError('Este orçamento já possui um odontograma vinculado.', 409, 'BUDGET_ODONTOGRAM_ALREADY_LINKED');
                }
            }
            const affectedTeethCount = Object.keys(normalizedTeeth).length;
            const dentitionLabel = dentitionMode === 'deciduous' ? 'decídua' : 'permanente';
            const summary =
                affectedTeethCount > 0
                    ? `${created.title} (dentição ${dentitionLabel}) registrado com ${affectedTeethCount} ${affectedTeethCount === 1 ? 'dente alterado' : 'dentes alterados'}.`
                    : `${created.title} (dentição ${dentitionLabel}) registrado.`;
            const budgetMetadata = budgetRecord
                ? { budgetId: budgetRecord.budget.id, budgetNumber: budgetRecord.budget.number }
                : {};
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_ODONTOGRAM_CREATED,
                    title: 'Odontograma registrado',
                    summary,
                    entityType: 'patient_odontogram',
                    entityId: created.id,
                    metadata: {
                        title: created.title,
                        dentitionMode,
                        affectedTeethCount,
                        ...budgetMetadata,
                    },
                    occurredAt: created.recordedAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_ODONTOGRAM_CREATED,
                    entityType: 'patient_odontogram',
                    entityId: created.id,
                    subjectId: patient.id,
                    metadata: {
                        title: created.title,
                        dentitionMode,
                        affectedTeethCount,
                        ...budgetMetadata,
                    },
                },
                tx,
            );
            await this.patientActivityTracker.touchActivity(
                {
                    patientId: patient.id,
                    activityType: 'odontogram',
                    occurredAt: created.recordedAt,
                    professionalId: actorId,
                },
                tx,
            );
            return toOdontogramView(created, actorName);
        });
    }

    async update(patientId: string, odontogramId: string, data: UpdatePatientOdontogramDTO, actorId: string): Promise<PatientOdontogramView> {
        assertActorId(actorId);
        await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_odontogram_update');
        const normalizedTeeth = normalizeOdontogramTeethMap(data.teeth);
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId)) ?? DEFAULT_ACTOR_NAME;
        return this.odontogramRepository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const existing = await this.odontogramRepository.findRecordByIdForUpdate(patient.id, odontogramId, tx);
            if (!existing) {
                throw new AppError('Odontograma não encontrado.', 404);
            }
            if (data.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(data.expectedUpdatedAt).getTime()) {
                throw new AppError('Este registro foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'STALE_VERSION');
            }
            const dentitionMode: OdontogramDentitionMode =
                data.dentitionMode ?? (existing.dentitionMode === 'deciduous' ? 'deciduous' : 'permanent');
            const title = data.title ?? buildDefaultTitle(dentitionMode);
            const recordedAt = data.recordedAt ?? existing.recordedAt;
            const updated = await this.odontogramRepository.update(
                existing.id,
                patient.id,
                {
                    title,
                    recordedAt,
                    dentitionMode,
                    teeth: normalizedTeeth,
                    generalNotes: data.generalNotes,
                    updatedById: actorId,
                    updatedByName: actorName,
                },
                tx,
            );
            if (!updated) {
                throw new AppError('Odontograma não encontrado.', 404);
            }
            const affectedTeethCount = Object.keys(normalizedTeeth).length;
            const dentitionLabel = dentitionMode === 'deciduous' ? 'decídua' : 'permanente';
            const summary =
                affectedTeethCount > 0
                    ? `${updated.title} (dentição ${dentitionLabel}) atualizado com ${affectedTeethCount} ${affectedTeethCount === 1 ? 'dente alterado' : 'dentes alterados'}.`
                    : `${updated.title} (dentição ${dentitionLabel}) atualizado sem alterações dentais.`;
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_ODONTOGRAM_UPDATED,
                    title: 'Odontograma atualizado',
                    summary,
                    entityType: 'patient_odontogram',
                    entityId: updated.id,
                    metadata: {
                        title: updated.title,
                        dentitionMode,
                        affectedTeethCount,
                    },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_ODONTOGRAM_UPDATED,
                    entityType: 'patient_odontogram',
                    entityId: updated.id,
                    subjectId: patient.id,
                    metadata: {
                        title: updated.title,
                        dentitionMode,
                        affectedTeethCount,
                    },
                },
                tx,
            );
            await this.patientActivityTracker.recalculate(patient.id, tx);
            return toOdontogramView(updated, actorName);
        });
    }

    async delete(patientId: string, odontogramId: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        const actorPermissions = await this.assertPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_odontogram_delete');
        const actorName = await resolveActorDisplayName(this.usersRepository, actorId);
        await this.odontogramRepository.transaction(async (tx: TransactionClient) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const existing = await this.odontogramRepository.findRecordByIdForUpdate(patient.id, odontogramId, tx);
            if (!existing) {
                throw new AppError('Odontograma não encontrado.', 404);
            }
            const canDelete = actorPermissions.includes(PERMISSIONS.ALL) || existing.createdById === null || existing.createdById === actorId;
            if (!canDelete) {
                await this.auditLogger.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'patient_odontogram',
                    entityId: existing.id,
                    subjectId: patient.id,
                    metadata: {
                        reason: 'patient_odontogram_author_only',
                        attemptedOperation: 'delete',
                        ownerId: existing.createdById,
                    },
                });
                throw new AppError('Acesso negado. Apenas o profissional criador ou um administrador pode excluir este odontograma.', 403);
            }
            const deleted = await this.odontogramRepository.delete(existing.id, patient.id, tx);
            if (!deleted) {
                throw new AppError('Odontograma não encontrado.', 404);
            }
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_ODONTOGRAM_DELETED,
                    title: 'Odontograma excluído',
                    summary: `${existing.title} foi removido do prontuário.`,
                    entityType: 'patient_odontogram',
                    entityId: existing.id,
                    metadata: { title: existing.title },
                    occurredAt: new Date(),
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_ODONTOGRAM_DELETED,
                    entityType: 'patient_odontogram',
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
