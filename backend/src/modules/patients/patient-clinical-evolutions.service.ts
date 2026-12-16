import { AppError } from '@/common/exceptions/AppError';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { DepartmentSummary, IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { isDeepStrictEqual } from 'node:util';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from './patient-timeline.service';
import { IPatientViewDedupeCache } from './patients.service';
import { IPatientClinicalEvolutionGrantsRepository } from './repositories/patient-clinical-evolution-grants.repository';
import { IPatientClinicalEvolutionsRepository } from './repositories/patient-clinical-evolutions.repository';
import { IPatientsRepository } from './repositories/patients.repository';
import { CreateClinicalEvolutionGrantDTO, ListClinicalEvolutionGrantsQuery } from './schemas/patient-clinical-evolution-grants.schemas';
import { CreatePatientClinicalEvolutionDTO, UpdatePatientClinicalEvolutionDTO } from './schemas/patient-clinical-evolutions.schemas';
import { ClinicalEvolutionGrantView } from './types/patient-clinical-evolution-grants.types';
import {
    ClinicalEvolutionVisibilityScope,
    CursorPaginatedPatientClinicalEvolutionsResponse,
    PatientClinicalEvolutionAccessPolicy,
    PatientClinicalEvolutionCursor,
    PatientClinicalEvolutionRecord,
    PatientClinicalEvolutionsFilters,
    PatientClinicalEvolutionView,
    PatientConsultationType,
    PatientVitalSigns,
    UpdatePatientClinicalEvolutionPersistenceInput,
} from './types/patient-clinical-evolutions.types';
import { PATIENT_TIMELINE_ACTIONS } from './types/patient-timeline.types';
import { decodePatientClinicalEvolutionCursor, encodePatientClinicalEvolutionCursor } from './utils/patient-clinical-evolution-cursor';

const EVOLUTION_VIEW_DEDUPE_TTL_SECONDS = 30;
const MAX_ACTOR_NAME_LENGTH = 200;

const CONSULTATION_TYPE_LABELS: Record<PatientConsultationType, string> = {
    consultation: 'Consulta',
    follow_up: 'Retorno',
    urgent: 'Urgência / Intercorrência',
    procedure: 'Procedimento',
    telemedicine: 'Teleconsulta',
};

const EVOLUTION_COMPARABLE_FIELDS = [
    'consultationType',
    'departmentId',
    'occurredAt',
    'chiefComplaint',
    'subjective',
    'objective',
    'assessment',
    'plan',
    'diagnoses',
    'vitalSigns',
] as const;

type EvolutionComparableField = (typeof EVOLUTION_COMPARABLE_FIELDS)[number];

const EVOLUTION_FIELD_LABELS: Record<EvolutionComparableField, string> = {
    consultationType: 'Tipo de atendimento',
    departmentId: 'Departamento/especialidade',
    occurredAt: 'Data e hora do atendimento',
    chiefComplaint: 'Queixa principal',
    subjective: 'Subjetivo (S)',
    objective: 'Objetivo (O)',
    assessment: 'Avaliação (A)',
    plan: 'Plano (P)',
    diagnoses: 'Diagnósticos (CID-10)',
    vitalSigns: 'Sinais vitais',
};

function truncateActorName(value: string): string {
    const trimmed = value.trim();
    return trimmed.length > MAX_ACTOR_NAME_LENGTH ? `${trimmed.slice(0, MAX_ACTOR_NAME_LENGTH - 3)}...` : trimmed;
}

function normalizeVitalSigns(vitalSigns: PatientVitalSigns | null | undefined): PatientVitalSigns | null {
    if (!vitalSigns) {
        return null;
    }
    const hasAnyValue = Object.values(vitalSigns).some((value) => value !== null && value !== undefined);
    return hasAnyValue ? vitalSigns : null;
}

function mergeVitalSigns(existing: PatientVitalSigns | null, patch: Partial<PatientVitalSigns> | null | undefined): PatientVitalSigns | null {
    if (patch === undefined) {
        return existing;
    }
    if (patch === null) {
        return null;
    }
    const base: PatientVitalSigns = existing ?? {
        systolicBp: null,
        diastolicBp: null,
        heartRate: null,
        respiratoryRate: null,
        temperatureCelsius: null,
        oxygenSaturation: null,
        weightKg: null,
        heightCm: null,
        capillaryGlucoseMgDl: null,
    };
    const merged: PatientVitalSigns = {
        systolicBp: patch.systolicBp !== undefined ? patch.systolicBp : base.systolicBp,
        diastolicBp: patch.diastolicBp !== undefined ? patch.diastolicBp : base.diastolicBp,
        heartRate: patch.heartRate !== undefined ? patch.heartRate : base.heartRate,
        respiratoryRate: patch.respiratoryRate !== undefined ? patch.respiratoryRate : base.respiratoryRate,
        temperatureCelsius: patch.temperatureCelsius !== undefined ? patch.temperatureCelsius : base.temperatureCelsius,
        oxygenSaturation: patch.oxygenSaturation !== undefined ? patch.oxygenSaturation : base.oxygenSaturation,
        weightKg: patch.weightKg !== undefined ? patch.weightKg : base.weightKg,
        heightCm: patch.heightCm !== undefined ? patch.heightCm : base.heightCm,
        capillaryGlucoseMgDl: patch.capillaryGlucoseMgDl !== undefined ? patch.capillaryGlucoseMgDl : base.capillaryGlucoseMgDl,
    };
    return normalizeVitalSigns(merged);
}

function toEvolutionView(
    record: PatientClinicalEvolutionRecord,
    authorName: string | null,
    departmentName: string | null,
    updatedByName: string | null,
): PatientClinicalEvolutionView {
    const resolvedAuthorName = authorName ?? record.authorName ?? null;
    const resolvedDepartmentName = departmentName ?? record.departmentName ?? null;
    const resolvedUpdatedByName = updatedByName ?? record.updatedByName ?? null;
    return {
        id: record.id,
        patientId: record.patientId,
        consultationType: record.consultationType,
        occurredAt: record.occurredAt,
        chiefComplaint: record.chiefComplaint,
        subjective: record.subjective,
        objective: record.objective,
        assessment: record.assessment,
        plan: record.plan,
        diagnoses: record.diagnoses,
        vitalSigns: record.vitalSigns,
        author: record.authorId || resolvedAuthorName ? { id: record.authorId, name: resolvedAuthorName ?? 'Profissional da equipe' } : null,
        department: record.departmentId || resolvedDepartmentName ? { id: record.departmentId, name: resolvedDepartmentName ?? 'Departamento' } : null,
        updatedBy: record.updatedById || resolvedUpdatedByName ? { id: record.updatedById, name: resolvedUpdatedByName ?? 'Profissional da equipe' } : null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

function buildTimelineCreateSummary(consultationType: PatientConsultationType, departmentName: string | null): string {
    const typeLabel = CONSULTATION_TYPE_LABELS[consultationType];
    return departmentName ? `Atendimento: ${typeLabel} · Especialidade: ${departmentName}.` : `Atendimento: ${typeLabel}.`;
}

function buildTimelineUpdateSummary(changedFields: readonly EvolutionComparableField[]): string {
    const labels = changedFields.map((field) => EVOLUTION_FIELD_LABELS[field]);
    if (labels.length <= 4) {
        return `Campos atualizados: ${labels.join(', ')}.`;
    }
    const remaining = labels.length - 4;
    return `Campos atualizados: ${labels.slice(0, 4).join(', ')} e mais ${remaining} ${remaining === 1 ? 'campo' : 'campos'}.`;
}

export function resolveEvolutionVisibilityScope(permissions: readonly string[]): ClinicalEvolutionVisibilityScope | null {
    if (permissions.includes('*') || permissions.includes('clinical-evolutions:show-all')) {
        return 'all';
    }
    if (permissions.includes('clinical-evolutions:show-department')) {
        return 'department';
    }
    if (permissions.includes('clinical-evolutions:show')) {
        return 'own';
    }
    return null;
}

export class PatientClinicalEvolutionsService {
    constructor(
        private readonly evolutionsRepository: IPatientClinicalEvolutionsRepository,
        private readonly patientsRepository: IPatientsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly userDepartmentsRepository: Pick<IUserDepartmentsRepository, 'getDepartmentsIdsByUserId' | 'getDepartmentsByUserId'>,
        private readonly departmentsRepository: Pick<IDepartmentsRepository, 'findById' | 'listSummary'>,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'> & { findById(id: string, db?: import('@/database').TransactionClient): Promise<{ id: string; firstName: string; lastName: string; isActive?: boolean } | null> },
        private readonly grantsRepository?: IPatientClinicalEvolutionGrantsRepository,
    ) {}

    private assertActorId(actorId: string): void {
        if (!actorId || actorId.trim().length === 0) {
            throw new AppError('Usuário não autenticado.', 401);
        }
    }

    private async assertCanManageGrants(actorId: string): Promise<void> {
        this.assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (!actorPermissions.includes('*') && !actorPermissions.includes('clinical-evolutions:grants-manage')) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'clinical_evolution_grant',
                metadata: { reason: 'missing_clinical_evolutions_grants_manage' },
            });
            throw new AppError('Acesso negado. Você não possui permissão para gerenciar concessões de leitura de evoluções clínicas.', 403);
        }
    }

    private async resolveActorDisplayName(actorId: string): Promise<string | null> {
        if (!this.usersRepository) {
            return null;
        }
        const actor = await this.usersRepository.findById(actorId);
        if (!actor) {
            return null;
        }
        const fullName = [actor.firstName, actor.lastName].filter(Boolean).join(' ').trim();
        return fullName ? truncateActorName(fullName) : null;
    }

    private async resolveReadPolicy(
        actorId: string,
        patientId: string,
        actionLabel: string,
    ): Promise<{
        policy: PatientClinicalEvolutionAccessPolicy;
        hasActiveGrants: boolean;
    }> {
        this.assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const scope = resolveEvolutionVisibilityScope(actorPermissions);

        const granted =
            scope !== 'all' && this.grantsRepository
                ? await this.grantsRepository.findActiveAuthorAndDepartmentIds({ granteeUserId: actorId, patientId })
                : { authorIds: [], departmentIds: [] };

        const hasActiveGrants = granted.authorIds.length > 0 || granted.departmentIds.length > 0;

        if (!scope && !hasActiveGrants) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_evolution',
                entityId: patientId,
                subjectId: patientId,
                metadata: {
                    reason: 'missing_clinical_evolution_view_scope_and_grants',
                    attemptedOperation: actionLabel,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para visualizar evoluções clínicas.', 403);
        }

        const effectiveScope: ClinicalEvolutionVisibilityScope = scope ?? 'none';
        const departmentIds = effectiveScope === 'department' ? await this.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId) : [];

        return {
            policy: {
                actorId,
                scope: effectiveScope,
                departmentIds,
                grantedAuthorIds: granted.authorIds,
                grantedDepartmentIds: granted.departmentIds,
            },
            hasActiveGrants,
        };
    }

    private canReadEvolution(evolution: { authorId: string | null; departmentId: string | null }, policy: PatientClinicalEvolutionAccessPolicy): boolean {
        if (policy.scope === 'all') {
            return true;
        }
        if (policy.scope !== 'none' && evolution.authorId !== null && evolution.authorId === policy.actorId) {
            return true;
        }
        if (policy.scope === 'department' && evolution.departmentId !== null && policy.departmentIds.includes(evolution.departmentId)) {
            return true;
        }
        if (evolution.authorId !== null && policy.grantedAuthorIds?.includes(evolution.authorId)) {
            return true;
        }
        if (evolution.departmentId !== null && policy.grantedDepartmentIds?.includes(evolution.departmentId)) {
            return true;
        }
        return false;
    }

    private async resolveAndValidateDepartment(
        departmentId: string | null | undefined,
        actorId: string,
        bypassMembershipCheck: boolean,
    ): Promise<{ id: string | null; name: string | null }> {
        if (!departmentId) {
            return { id: null, name: null };
        }
        const department = await this.departmentsRepository.findById(departmentId);
        if (!department) {
            throw new AppError('Departamento ou especialidade informado não encontrado.', 400);
        }
        if (!bypassMembershipCheck) {
            const actorDepartmentIds = await this.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId);
            if (!actorDepartmentIds.includes(department.id)) {
                await this.auditLogger.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'department',
                    entityId: department.id,
                    metadata: {
                        reason: 'clinical_evolution_department_not_member',
                    },
                });
                throw new AppError('Você só pode vincular evoluções clínicas a departamentos dos quais faz parte.', 403);
            }
        }
        return { id: department.id, name: department.name };
    }

    async createGrant(data: CreateClinicalEvolutionGrantDTO, actorId: string): Promise<ClinicalEvolutionGrantView> {
        await this.assertCanManageGrants(actorId);
        if (!this.grantsRepository) {
            throw new AppError('Repositório de concessões de evoluções clínicas não configurado.', 500);
        }

        if (data.targetType === 'author' && (!data.targetAuthorId || data.targetDepartmentId)) {
            throw new AppError('Concessão por autor exige targetAuthorId e não aceita targetDepartmentId.', 400);
        }
        if (data.targetType === 'department' && (!data.targetDepartmentId || data.targetAuthorId)) {
            throw new AppError('Concessão por departamento exige targetDepartmentId e não aceita targetAuthorId.', 400);
        }
        if (data.targetType === 'author' && data.targetAuthorId === data.granteeUserId) {
            throw new AppError('Não é necessário criar concessão de leitura das próprias evoluções para o mesmo usuário.', 400);
        }
        if (data.expiresAt && data.expiresAt.getTime() <= Date.now()) {
            throw new AppError('A data de expiração deve estar no futuro.', 400);
        }

        const granteeUser = this.usersRepository ? await this.usersRepository.findById(data.granteeUserId) : null;
        if (this.usersRepository && !granteeUser) {
            throw new AppError('Usuário beneficiário não encontrado.', 404);
        }
        if (granteeUser && granteeUser.isActive === false) {
            throw new AppError('Não é possível conceder acesso de leitura a um usuário inativo.', 400);
        }

        if (data.patientId) {
            const patient = await this.patientsRepository.findById(data.patientId);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
        }

        if (data.targetType === 'author' && data.targetAuthorId) {
            const targetAuthor = this.usersRepository ? await this.usersRepository.findById(data.targetAuthorId) : null;
            if (this.usersRepository && !targetAuthor) {
                throw new AppError('Profissional autor alvo não encontrado.', 404);
            }
        }

        if (data.targetType === 'department' && data.targetDepartmentId) {
            const targetDepartment = await this.departmentsRepository.findById(data.targetDepartmentId);
            if (!targetDepartment) {
                throw new AppError('Departamento alvo não encontrado.', 404);
            }
        }

        const targetAuthorId = data.targetType === 'author' ? (data.targetAuthorId ?? null) : null;
        const targetDepartmentId = data.targetType === 'department' ? (data.targetDepartmentId ?? null) : null;
        const patientId = data.patientId ?? null;

        return this.grantsRepository.transaction(async (tx) => {
            const keyCriteria = {
                granteeUserId: data.granteeUserId,
                patientId,
                targetType: data.targetType,
                targetAuthorId,
                targetDepartmentId,
            };

            await this.grantsRepository!.deleteExpiredMatching(keyCriteria, tx);

            const existingActive = await this.grantsRepository!.findActiveMatching(keyCriteria, tx);
            if (existingActive) {
                throw new AppError('Já existe uma concessão ativa equivalente para este profissional.', 409);
            }

            const created = await this.grantsRepository!.create(
                {
                    granteeUserId: data.granteeUserId,
                    patientId,
                    targetType: data.targetType,
                    targetAuthorId,
                    targetDepartmentId,
                    expiresAt: data.expiresAt ?? null,
                    reason: data.reason ?? null,
                    grantedById: actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.CLINICAL_EVOLUTION_GRANT_CREATED,
                    entityType: 'clinical_evolution_grant',
                    entityId: created.id,
                    subjectId: created.patientId ?? created.granteeUserId,
                    metadata: {
                        granteeUserId: created.granteeUserId,
                        scopeType: created.patientId ? 'patient' : 'global',
                        patientId: created.patientId,
                        targetType: created.targetType,
                        targetAuthorId: created.targetAuthorId,
                        targetDepartmentId: created.targetDepartmentId,
                        hasExpiration: Boolean(created.expiresAt),
                        expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
                    },
                },
                tx,
            );

            const view = await this.grantsRepository!.findViewById(created.id, tx);
            if (view) {
                return view;
            }

            return {
                id: created.id,
                scopeType: created.patientId ? 'patient' : 'global',
                targetType: created.targetType,
                grantee: { id: created.granteeUserId, name: 'Profissional' },
                patient: created.patientId ? { id: created.patientId, displayName: 'Paciente' } : null,
                targetAuthor: created.targetAuthorId ? { id: created.targetAuthorId, name: 'Profissional' } : null,
                targetDepartment: created.targetDepartmentId ? { id: created.targetDepartmentId, name: 'Departamento' } : null,
                expiresAt: created.expiresAt,
                reason: created.reason,
                grantedBy: { id: actorId, name: 'Administrador' },
                createdAt: created.createdAt,
            };
        });
    }

    async listGrants(filters: Omit<ListClinicalEvolutionGrantsQuery, 'limit'> & { limit?: number }, actorId: string): Promise<ClinicalEvolutionGrantView[]> {
        await this.assertCanManageGrants(actorId);
        if (!this.grantsRepository) {
            throw new AppError('Repositório de concessões de evoluções clínicas não configurado.', 500);
        }
        return this.grantsRepository.listGrants({
            granteeUserId: filters.granteeUserId,
            patientId: filters.patientId,
            includeExpired: filters.includeExpired,
            limit: filters.limit ?? 100,
        });
    }

    async revokeGrant(grantId: string, actorId: string): Promise<void> {
        await this.assertCanManageGrants(actorId);
        if (!this.grantsRepository) {
            throw new AppError('Repositório de concessões de evoluções clínicas não configurado.', 500);
        }

        await this.grantsRepository.transaction(async (tx) => {
            const revoked = await this.grantsRepository!.deleteById(grantId, tx);
            if (!revoked) {
                throw new AppError('Concessão de leitura não encontrada.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.CLINICAL_EVOLUTION_GRANT_REVOKED,
                    entityType: 'clinical_evolution_grant',
                    entityId: revoked.id,
                    subjectId: revoked.patientId ?? revoked.granteeUserId,
                    metadata: {
                        granteeUserId: revoked.granteeUserId,
                        scopeType: revoked.patientId ? 'patient' : 'global',
                        patientId: revoked.patientId,
                        targetType: revoked.targetType,
                        targetAuthorId: revoked.targetAuthorId,
                        targetDepartmentId: revoked.targetDepartmentId,
                    },
                },
                tx,
            );
        });
    }

    async listAvailableDepartments(actorId: string): Promise<DepartmentSummary[]> {
        this.assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canAccessAllDepartments =
            actorPermissions.includes('*') ||
            actorPermissions.includes('clinical-evolutions:show-all') ||
            actorPermissions.includes('clinical-evolutions:update-all') ||
            actorPermissions.includes('clinical-evolutions:grants-manage');
        if (canAccessAllDepartments) {
            return this.departmentsRepository.listSummary(500);
        }
        const hasAnyEvolutionPermission =
            actorPermissions.includes('clinical-evolutions:show') ||
            actorPermissions.includes('clinical-evolutions:show-department') ||
            actorPermissions.includes('clinical-evolutions:create') ||
            actorPermissions.includes('clinical-evolutions:update');
        const ownDepartments = await this.userDepartmentsRepository.getDepartmentsByUserId(actorId);
        const grantedGrants = this.grantsRepository ? await this.grantsRepository.listGrants({ granteeUserId: actorId, includeExpired: false, limit: 200 }) : [];
        const grantedDepartments = grantedGrants
            .filter((g) => g.targetType === 'department' && g.targetDepartment)
            .map((g) => g.targetDepartment!);

        if (!hasAnyEvolutionPermission && grantedGrants.length === 0) {
            throw new AppError('Acesso negado. Você não possui permissão para listar departamentos clínicos.', 403);
        }

        const merged = new Map<string, DepartmentSummary>();
        for (const dept of ownDepartments) {
            merged.set(dept.id, { id: dept.id, name: dept.name });
        }
        for (const dept of grantedDepartments) {
            merged.set(dept.id, { id: dept.id, name: dept.name });
        }
        return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }

    async listByPatient(
        patientId: string,
        actorId: string,
        limit: number,
        filters?: PatientClinicalEvolutionsFilters,
        cursor?: string,
    ): Promise<CursorPaginatedPatientClinicalEvolutionsResponse> {
        this.assertActorId(actorId);
        let decodedCursor: PatientClinicalEvolutionCursor | undefined;
        if (cursor !== undefined) {
            const parsed = decodePatientClinicalEvolutionCursor(cursor);
            if (!parsed) {
                throw new AppError('Cursor de paginação inválido.', 400);
            }
            decodedCursor = parsed;
        }
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        const { policy, hasActiveGrants } = await this.resolveReadPolicy(actorId, patient.id, 'list');
        let shouldRecordAudit = true;
        if (this.viewDedupeCache) {
            const dedupeKey = `audit:patient-evolutions-listed:${actorId}:${patient.id}:${policy.scope}:${hasActiveGrants ? 'granted' : 'base'}`;
            try {
                const acquired = await this.viewDedupeCache.set(dedupeKey, '1', 'EX', EVOLUTION_VIEW_DEDUPE_TTL_SECONDS, 'NX');
                shouldRecordAudit = acquired === 'OK';
            } catch {
                shouldRecordAudit = true;
            }
        }
        if (shouldRecordAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTIONS_LISTED,
                entityType: 'patient',
                entityId: patient.id,
                subjectId: patient.id,
                metadata: {
                    visibilityScope: policy.scope,
                    hasActiveGrants,
                    onlyMine: Boolean(filters?.onlyMine),
                    hasSearch: Boolean(filters?.search?.trim()),
                },
            });
        }
        const { evolutions: rows, hasMore } = await this.evolutionsRepository.findManyByPatient(patient.id, policy, limit, filters, decodedCursor);
        const lastRow = rows.at(-1);
        const nextCursor =
            hasMore && lastRow
                ? encodePatientClinicalEvolutionCursor({
                      occurredAt: lastRow.occurredAt,
                      occurredAtRaw: lastRow.occurredAtRaw ?? lastRow.occurredAt.toISOString(),
                      id: lastRow.id,
                  })
                : null;
        const evolutions: PatientClinicalEvolutionView[] = rows.map(({ occurredAtRaw: _raw, ...evolution }) => evolution);
        return {
            evolutions,
            meta: {
                limit,
                hasMore,
                nextCursor,
                visibilityScope: policy.scope,
                hasActiveGrants,
            },
        };
    }

    async show(patientId: string, evolutionId: string, actorId: string): Promise<PatientClinicalEvolutionView> {
        this.assertActorId(actorId);
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        const { policy, hasActiveGrants } = await this.resolveReadPolicy(actorId, patient.id, 'show');
        const evolution = await this.evolutionsRepository.findByIdAndPatientId(evolutionId, patient.id);
        if (!evolution) {
            throw new AppError('Evolução clínica não encontrada.', 404);
        }
        if (!this.canReadEvolution({ authorId: evolution.author?.id ?? null, departmentId: evolution.department?.id ?? null }, policy)) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_evolution',
                entityId: evolution.id,
                subjectId: patient.id,
                metadata: {
                    reason: 'clinical_evolution_scope_denied',
                    visibilityScope: policy.scope,
                    hasActiveGrants,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para visualizar esta evolução clínica.', 403);
        }
        let shouldRecordAudit = true;
        if (this.viewDedupeCache) {
            const dedupeKey = `audit:patient-evolution-viewed:${actorId}:${evolution.id}`;
            try {
                const acquired = await this.viewDedupeCache.set(dedupeKey, '1', 'EX', EVOLUTION_VIEW_DEDUPE_TTL_SECONDS, 'NX');
                shouldRecordAudit = acquired === 'OK';
            } catch {
                shouldRecordAudit = true;
            }
        }
        if (shouldRecordAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTION_VIEWED,
                entityType: 'patient_clinical_evolution',
                entityId: evolution.id,
                subjectId: patient.id,
                metadata: { visibilityScope: policy.scope, hasActiveGrants },
            });
        }
        return evolution;
    }

    async create(patientId: string, data: CreatePatientClinicalEvolutionDTO, actorId: string): Promise<PatientClinicalEvolutionView> {
        this.assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canCreate = actorPermissions.includes('*') || actorPermissions.includes('clinical-evolutions:create');
        if (!canCreate) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_evolution',
                entityId: patientId,
                subjectId: patientId,
                metadata: { reason: 'missing_clinical_evolution_create_permission' },
            });
            throw new AppError('Acesso negado. Você não possui permissão para registrar evoluções clínicas.', 403);
        }
        const existingPatient = await this.patientsRepository.findById(patientId);
        if (!existingPatient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        const canBypassDepartmentMembership = actorPermissions.includes('*') || actorPermissions.includes('clinical-evolutions:update-all');
        const departmentSnapshot = await this.resolveAndValidateDepartment(data.departmentId, actorId, canBypassDepartmentMembership);
        const actorDisplayName = await this.resolveActorDisplayName(actorId);
        const normalizedVitalSigns = normalizeVitalSigns(data.vitalSigns);
        const occurredAt = data.occurredAt ?? new Date();
        return this.evolutionsRepository.transaction(async (tx) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                throw new AppError('Paciente não encontrado.', 404);
            }
            const created = await this.evolutionsRepository.create(
                {
                    patientId: patient.id,
                    authorId: actorId,
                    authorName: actorDisplayName,
                    departmentId: departmentSnapshot.id,
                    departmentName: departmentSnapshot.name,
                    consultationType: data.consultationType,
                    occurredAt,
                    chiefComplaint: data.chiefComplaint ?? null,
                    subjective: data.subjective,
                    objective: data.objective ?? null,
                    assessment: data.assessment,
                    plan: data.plan,
                    diagnoses: data.diagnoses,
                    vitalSigns: normalizedVitalSigns,
                    updatedById: null,
                    updatedByName: null,
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName: actorDisplayName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.CLINICAL_EVOLUTION_CREATED,
                    title: 'Evolução clínica registrada',
                    summary: buildTimelineCreateSummary(created.consultationType, departmentSnapshot.name),
                    entityType: 'patient_clinical_evolution',
                    entityId: created.id,
                    metadata: {
                        authorId: actorId,
                        consultationType: created.consultationType,
                        departmentId: created.departmentId,
                        diagnosesCount: created.diagnoses.length,
                        hasVitalSigns: Boolean(created.vitalSigns),
                    },
                    occurredAt: created.occurredAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTION_CREATED,
                    entityType: 'patient_clinical_evolution',
                    entityId: created.id,
                    subjectId: patient.id,
                    metadata: {
                        consultationType: created.consultationType,
                        departmentId: created.departmentId,
                        diagnosesCount: created.diagnoses.length,
                        hasVitalSigns: Boolean(created.vitalSigns),
                    },
                },
                tx,
            );
            return toEvolutionView(created, actorDisplayName, departmentSnapshot.name, null);
        });
    }

    async update(patientId: string, evolutionId: string, data: UpdatePatientClinicalEvolutionDTO, actorId: string): Promise<PatientClinicalEvolutionView> {
        this.assertActorId(actorId);
        const { expectedUpdatedAt, ...rawFields } = data;
        const hasAnyField = Object.values(rawFields).some((value) => value !== undefined);
        if (!hasAnyField) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }

        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canUpdateAll = actorPermissions.includes('*') || actorPermissions.includes('clinical-evolutions:update-all');
        const canUpdateOwn = actorPermissions.includes('clinical-evolutions:update');
        const readScope = resolveEvolutionVisibilityScope(actorPermissions);

        if ((!canUpdateAll && !canUpdateOwn) || !readScope) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_evolution',
                entityId: evolutionId,
                subjectId: patientId,
                metadata: {
                    reason: !readScope ? 'missing_clinical_evolution_view_scope' : 'missing_clinical_evolution_update_permission',
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para editar evoluções clínicas.', 403);
        }

        const needsActorDepartments = readScope === 'department' || (!canUpdateAll && typeof rawFields.departmentId === 'string');
        const [actorDisplayName, actorDepartmentIds, preloadedDepartment] = await Promise.all([
            this.resolveActorDisplayName(actorId),
            needsActorDepartments ? this.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId) : Promise.resolve<string[]>([]),
            typeof rawFields.departmentId === 'string' ? this.departmentsRepository.findById(rawFields.departmentId) : Promise.resolve(null),
        ]);

        const readPolicy: PatientClinicalEvolutionAccessPolicy = {
            actorId,
            scope: readScope,
            departmentIds: readScope === 'department' ? actorDepartmentIds : [],
        };

        type UpdateTransactionOutcome =
            | { status: 'patient_not_found' }
            | { status: 'evolution_not_found' }
            | { status: 'conflict' }
            | { status: 'department_not_found' }
            | { status: 'invalid_vital_signs' }
            | { status: 'denied'; reason: string; message: string; entityId: string; patientId: string }
            | { status: 'denied_department'; departmentId: string; patientId: string }
            | { status: 'no_op'; record: PatientClinicalEvolutionRecord }
            | { status: 'updated'; view: PatientClinicalEvolutionView };

        const outcome = await this.evolutionsRepository.transaction<UpdateTransactionOutcome>(async (tx) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                return { status: 'patient_not_found' };
            }
            const existing = await this.evolutionsRepository.findByIdAndPatientIdForUpdate(evolutionId, patient.id, tx);
            if (!existing) {
                return { status: 'evolution_not_found' };
            }
            if (!this.canReadEvolution({ authorId: existing.authorId, departmentId: existing.departmentId }, readPolicy)) {
                return {
                    status: 'denied',
                    reason: 'clinical_evolution_update_scope_denied',
                    message: 'Acesso negado. Você não possui permissão para visualizar ou editar esta evolução clínica.',
                    entityId: existing.id,
                    patientId: patient.id,
                };
            }
            if (!canUpdateAll && existing.authorId !== actorId) {
                return {
                    status: 'denied',
                    reason: 'clinical_evolution_update_not_author',
                    message: 'Acesso negado. Você só pode editar evoluções clínicas de sua própria autoria.',
                    entityId: existing.id,
                    patientId: patient.id,
                };
            }
            if (existing.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
                return { status: 'conflict' };
            }

            if (typeof rawFields.departmentId === 'string' && !preloadedDepartment) {
                return { status: 'department_not_found' };
            }

            let nextDepartmentSnapshot: { id: string | null; name: string | null } | undefined;
            if (rawFields.departmentId !== undefined && rawFields.departmentId !== existing.departmentId) {
                if (rawFields.departmentId === null) {
                    nextDepartmentSnapshot = { id: null, name: null };
                } else {
                    if (!canUpdateAll && !actorDepartmentIds.includes(rawFields.departmentId)) {
                        return {
                            status: 'denied_department',
                            departmentId: rawFields.departmentId,
                            patientId: patient.id,
                        };
                    }
                    nextDepartmentSnapshot = {
                        id: preloadedDepartment!.id,
                        name: preloadedDepartment!.name,
                    };
                }
            }

            const nextVitalSigns = mergeVitalSigns(existing.vitalSigns, rawFields.vitalSigns);
            if (nextVitalSigns && nextVitalSigns.systolicBp !== null && nextVitalSigns.diastolicBp !== null && nextVitalSigns.diastolicBp >= nextVitalSigns.systolicBp) {
                return { status: 'invalid_vital_signs' };
            }
            const candidateValues: Record<EvolutionComparableField, unknown> = {
                consultationType: rawFields.consultationType ?? existing.consultationType,
                departmentId: nextDepartmentSnapshot !== undefined ? nextDepartmentSnapshot.id : existing.departmentId,
                occurredAt: rawFields.occurredAt ?? existing.occurredAt,
                chiefComplaint: rawFields.chiefComplaint !== undefined ? rawFields.chiefComplaint : existing.chiefComplaint,
                subjective: rawFields.subjective ?? existing.subjective,
                objective: rawFields.objective !== undefined ? rawFields.objective : existing.objective,
                assessment: rawFields.assessment ?? existing.assessment,
                plan: rawFields.plan ?? existing.plan,
                diagnoses: rawFields.diagnoses !== undefined ? rawFields.diagnoses : existing.diagnoses,
                vitalSigns: nextVitalSigns,
            };

            const changedFields = EVOLUTION_COMPARABLE_FIELDS.filter((field) => !isDeepStrictEqual(existing[field], candidateValues[field]));
            if (changedFields.length === 0) {
                return { status: 'no_op', record: existing };
            }

            const updatePayload: UpdatePatientClinicalEvolutionPersistenceInput = {
                ...(rawFields.consultationType !== undefined ? { consultationType: rawFields.consultationType } : {}),
                ...(nextDepartmentSnapshot !== undefined ? { departmentId: nextDepartmentSnapshot.id, departmentName: nextDepartmentSnapshot.name } : {}),
                ...(rawFields.occurredAt !== undefined ? { occurredAt: rawFields.occurredAt } : {}),
                ...(rawFields.chiefComplaint !== undefined ? { chiefComplaint: rawFields.chiefComplaint } : {}),
                ...(rawFields.subjective !== undefined ? { subjective: rawFields.subjective } : {}),
                ...(rawFields.objective !== undefined ? { objective: rawFields.objective } : {}),
                ...(rawFields.assessment !== undefined ? { assessment: rawFields.assessment } : {}),
                ...(rawFields.plan !== undefined ? { plan: rawFields.plan } : {}),
                ...(rawFields.diagnoses !== undefined ? { diagnoses: rawFields.diagnoses } : {}),
                ...(rawFields.vitalSigns !== undefined ? { vitalSigns: nextVitalSigns } : {}),
                updatedById: actorId,
                updatedByName: actorDisplayName,
            };

            const updated = await this.evolutionsRepository.update(existing.id, patient.id, updatePayload, tx);
            if (!updated) {
                return { status: 'evolution_not_found' };
            }

            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName: actorDisplayName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.CLINICAL_EVOLUTION_UPDATED,
                    title: 'Evolução clínica atualizada',
                    summary: buildTimelineUpdateSummary(changedFields),
                    entityType: 'patient_clinical_evolution',
                    entityId: updated.id,
                    metadata: {
                        authorId: existing.authorId,
                        departmentId: updated.departmentId,
                        changedFields,
                        editedByThirdParty: existing.authorId !== actorId,
                    },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTION_UPDATED,
                    entityType: 'patient_clinical_evolution',
                    entityId: updated.id,
                    subjectId: patient.id,
                    metadata: {
                        changedFields,
                        editedByThirdParty: existing.authorId !== actorId,
                    },
                },
                tx,
            );

            const resolvedDeptName = nextDepartmentSnapshot !== undefined ? nextDepartmentSnapshot.name : updated.departmentName;
            return {
                status: 'updated',
                view: toEvolutionView(updated, updated.authorName, resolvedDeptName, actorDisplayName),
            };
        });

        if (outcome.status === 'patient_not_found') {
            throw new AppError('Paciente não encontrado.', 404);
        }
        if (outcome.status === 'evolution_not_found') {
            throw new AppError('Evolução clínica não encontrada.', 404);
        }
        if (outcome.status === 'conflict') {
            throw new AppError('Esta evolução clínica foi alterada por outro profissional enquanto você editava. Recarregue os dados e tente novamente.', 409);
        }
        if (outcome.status === 'department_not_found') {
            throw new AppError('Departamento ou especialidade informado não encontrado.', 400);
        }
        if (outcome.status === 'invalid_vital_signs') {
            throw new AppError('A pressão diastólica deve ser menor que a pressão sistólica.', 400);
        }
        if (outcome.status === 'denied') {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_evolution',
                entityId: outcome.entityId,
                subjectId: outcome.patientId,
                metadata: {
                    reason: outcome.reason,
                    visibilityScope: readScope,
                },
            });
            throw new AppError(outcome.message, 403);
        }
        if (outcome.status === 'denied_department') {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'department',
                entityId: outcome.departmentId,
                subjectId: outcome.patientId,
                metadata: {
                    reason: 'clinical_evolution_department_not_member',
                },
            });
            throw new AppError('Você só pode vincular evoluções clínicas a departamentos dos quais faz parte.', 403);
        }
        if (outcome.status === 'no_op') {
            const preservedEditorName =
                outcome.record.updatedByName?.trim() || (outcome.record.updatedById ? await this.resolveActorDisplayName(outcome.record.updatedById) : null);
            return toEvolutionView(outcome.record, outcome.record.authorName, outcome.record.departmentName, preservedEditorName);
        }
        return outcome.view;
    }

    async delete(patientId: string, evolutionId: string, actorId: string, expectedUpdatedAt?: Date): Promise<void> {
        this.assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canDeleteAll = actorPermissions.includes('*') || actorPermissions.includes('clinical-evolutions:delete-all');
        const canDeleteOwn = actorPermissions.includes('clinical-evolutions:delete');
        const readScope = resolveEvolutionVisibilityScope(actorPermissions);

        if ((!canDeleteAll && !canDeleteOwn) || !readScope) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_evolution',
                entityId: evolutionId,
                subjectId: patientId,
                metadata: {
                    reason: !readScope ? 'missing_clinical_evolution_view_scope' : 'missing_clinical_evolution_delete_permission',
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para excluir evoluções clínicas.', 403);
        }

        const [actorDisplayName, actorDepartmentIds] = await Promise.all([
            this.resolveActorDisplayName(actorId),
            readScope === 'department' ? this.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId) : Promise.resolve<string[]>([]),
        ]);

        const readPolicy: PatientClinicalEvolutionAccessPolicy = {
            actorId,
            scope: readScope,
            departmentIds: actorDepartmentIds,
        };

        type DeleteTransactionOutcome =
            | { status: 'patient_not_found' }
            | { status: 'evolution_not_found' }
            | { status: 'conflict' }
            | { status: 'denied'; reason: string; message: string; entityId: string; patientId: string }
            | { status: 'deleted' };

        const outcome = await this.evolutionsRepository.transaction<DeleteTransactionOutcome>(async (tx) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                return { status: 'patient_not_found' };
            }
            const existing = await this.evolutionsRepository.findByIdAndPatientIdForUpdate(evolutionId, patient.id, tx);
            if (!existing) {
                return { status: 'evolution_not_found' };
            }
            if (!this.canReadEvolution({ authorId: existing.authorId, departmentId: existing.departmentId }, readPolicy)) {
                return {
                    status: 'denied',
                    reason: 'clinical_evolution_delete_scope_denied',
                    message: 'Acesso negado. Você não possui permissão para visualizar ou excluir esta evolução clínica.',
                    entityId: existing.id,
                    patientId: patient.id,
                };
            }
            if (!canDeleteAll && existing.authorId !== actorId) {
                return {
                    status: 'denied',
                    reason: 'clinical_evolution_delete_not_author',
                    message: 'Acesso negado. Você só pode excluir evoluções clínicas de sua própria autoria.',
                    entityId: existing.id,
                    patientId: patient.id,
                };
            }
            if (expectedUpdatedAt && existing.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
                return { status: 'conflict' };
            }
            const deleted = await this.evolutionsRepository.delete(existing.id, patient.id, tx);
            if (!deleted) {
                return { status: 'evolution_not_found' };
            }
            await this.timelineRecorder.record(
                {
                    patientId: patient.id,
                    actorId,
                    actorName: actorDisplayName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.CLINICAL_EVOLUTION_DELETED,
                    title: 'Evolução clínica removida',
                    summary: buildTimelineCreateSummary(existing.consultationType, existing.departmentName),
                    entityType: 'patient_clinical_evolution',
                    entityId: existing.id,
                    metadata: {
                        authorId: existing.authorId,
                        consultationType: existing.consultationType,
                        departmentId: existing.departmentId,
                        deletedByThirdParty: existing.authorId !== actorId,
                    },
                    occurredAt: new Date(),
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTION_DELETED,
                    entityType: 'patient_clinical_evolution',
                    entityId: existing.id,
                    subjectId: patient.id,
                    metadata: {
                        consultationType: existing.consultationType,
                        departmentId: existing.departmentId,
                        deletedByThirdParty: existing.authorId !== actorId,
                    },
                },
                tx,
            );
            return { status: 'deleted' };
        });

        if (outcome.status === 'patient_not_found') {
            throw new AppError('Paciente não encontrado.', 404);
        }
        if (outcome.status === 'evolution_not_found') {
            throw new AppError('Evolução clínica não encontrada.', 404);
        }
        if (outcome.status === 'conflict') {
            throw new AppError('Esta evolução clínica foi alterada por outro profissional antes da exclusão. Recarregue os dados e tente novamente.', 409);
        }
        if (outcome.status === 'denied') {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_evolution',
                entityId: outcome.entityId,
                subjectId: outcome.patientId,
                metadata: {
                    reason: outcome.reason,
                    visibilityScope: readScope,
                },
            });
            throw new AppError(outcome.message, 403);
        }
    }
}
