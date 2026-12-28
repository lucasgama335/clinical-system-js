import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { DocumentSignatureDeleteGuard, DocumentSignatureSummaryProvider } from '@/modules/document-signatures/document-signatures.types';
import type { UploadStorageRef } from '@/modules/uploads/types/uploads.types';
import { DepartmentSummary, IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { Department } from '@/modules/departments/types/departments.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { isDeepStrictEqual } from 'node:util';
import { IPatientClinicalEvolutionGrantsRepository } from '../grants/patient-clinical-evolution-grants.repository';
import { CreateClinicalEvolutionGrantDTO, ListClinicalEvolutionGrantsQuery } from '../grants/patient-clinical-evolution-grants.schemas';
import { PatientClinicalEvolutionGrantsService } from '../grants/patient-clinical-evolution-grants.service';
import { ClinicalEvolutionGrantView } from '../grants/patient-clinical-evolution-grants.types';
import { IPatientsRepository } from '../registration/patients.repository';
import { resolveActorDisplayName } from '../shared/actor-display-name';
import { PatientAccessPolicy } from '../shared/patient-access-policy';
import { IPatientActivityTracker, noopPatientActivityTracker } from '../shared/patient-activity-tracker';
import { IPatientViewDedupeCache, shouldAuditPatientView } from '../shared/view-dedupe';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { canReadEvolution, resolveEvolutionReadPolicy, resolveEvolutionVisibilityScope } from './evolution-access-policy';
import {
    buildTimelineCreateSummary,
    buildTimelineUpdateSummary,
    EVOLUTION_COMPARABLE_FIELDS,
    EvolutionComparableField,
    mergeVitalSigns,
    normalizeVitalSigns,
    toEvolutionView,
} from './evolution-view.mapper';
import { decodePatientClinicalEvolutionCursor, encodePatientClinicalEvolutionCursor } from './patient-clinical-evolution-cursor';
import { IPatientClinicalEvolutionsRepository } from './patient-clinical-evolutions.repository';
import { CreatePatientClinicalEvolutionDTO, UpdatePatientClinicalEvolutionDTO } from './patient-clinical-evolutions.schemas';
import {
    ClinicalEvolutionVisibilityScope,
    CursorPaginatedPatientClinicalEvolutionsResponse,
    PatientClinicalEvolutionAccessPolicy,
    PatientClinicalEvolutionAuthorSummary,
    PatientClinicalEvolutionCursor,
    PatientClinicalEvolutionRecord,
    PatientClinicalEvolutionsFilters,
    PatientClinicalEvolutionsPrintResponse,
    PatientClinicalEvolutionView,
    UpdatePatientClinicalEvolutionPersistenceInput,
} from './patient-clinical-evolutions.types';
export { resolveEvolutionVisibilityScope };
export interface IInProgressAttendanceChecker {
    hasInProgressForPatientAndProfessional(patientId: string, professionalId: string): Promise<boolean>;
}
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
type DeleteTransactionOutcome =
    | { status: 'patient_not_found' }
    | { status: 'evolution_not_found' }
    | { status: 'conflict' }
    | { status: 'denied'; reason: string; message: string; entityId: string; patientId: string }
    | { status: 'deleted'; releasedUploads: UploadStorageRef[]; autentiqueDocumentIdToDelete: string | null };
type EvolutionUsersLookup = Pick<IUsersRepository, 'findById'> & {
    findById(id: string, db?: TransactionClient): Promise<{ id: string; firstName: string; lastName: string; isActive?: boolean } | null>;
};
export class PatientClinicalEvolutionsService {
    private readonly grantsHandler: PatientClinicalEvolutionGrantsService;
    constructor(
        private readonly evolutionsRepository: IPatientClinicalEvolutionsRepository,
        private readonly patientsRepository: IPatientsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly userDepartmentsRepository: Pick<IUserDepartmentsRepository, 'getDepartmentsIdsByUserId' | 'getDepartmentsByUserId'>,
        private readonly departmentsRepository: Pick<IDepartmentsRepository, 'findById' | 'listSummary'>,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: EvolutionUsersLookup,
        private readonly grantsRepository?: IPatientClinicalEvolutionGrantsRepository,
        grantsService?: PatientClinicalEvolutionGrantsService,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly inProgressAttendanceChecker?: IInProgressAttendanceChecker,
        private readonly patientActivityTracker: IPatientActivityTracker = noopPatientActivityTracker,
        private readonly signatureSummaryProvider?: DocumentSignatureSummaryProvider,
        private readonly signatureDeleteGuard?: DocumentSignatureDeleteGuard,
    ) {
        this.grantsHandler =
            grantsService ??
            new PatientClinicalEvolutionGrantsService({
                grantsRepository,
                patientsRepository,
                userPermissionsProvider,
                departmentsRepository,
                usersRepository,
                auditLogger,
            });
    }
    private resolveReadPolicy(actorId: string, patientId: string, actionLabel: string) {
        return resolveEvolutionReadPolicy(
            {
                userPermissionsProvider: this.userPermissionsProvider,
                userDepartmentsRepository: this.userDepartmentsRepository,
                auditLogger: this.auditLogger,
                grantsRepository: this.grantsRepository,
            },
            actorId,
            patientId,
            actionLabel,
        );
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
        return this.grantsHandler.createGrant(data, actorId);
    }
    async listGrants(filters: Omit<ListClinicalEvolutionGrantsQuery, 'limit'> & { limit?: number }, actorId: string): Promise<ClinicalEvolutionGrantView[]> {
        return this.grantsHandler.listGrants(filters, actorId);
    }
    async revokeGrant(grantId: string, actorId: string): Promise<void> {
        return this.grantsHandler.revokeGrant(grantId, actorId);
    }
    async listAvailableDepartments(actorId: string): Promise<DepartmentSummary[]> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canAccessAllDepartments =
            actorPermissions.includes(PERMISSIONS.ALL) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_ALL) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE);
        if (canAccessAllDepartments) {
            return this.departmentsRepository.listSummary(500);
        }
        const hasAnyEvolutionPermission =
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_DEPARTMENT) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE);
        const ownDepartments = await this.userDepartmentsRepository.getDepartmentsByUserId(actorId);
        const grantedGrants = this.grantsRepository ? await this.grantsRepository.listGrants({ granteeUserId: actorId, includeExpired: false, limit: 200 }) : [];
        const grantedDepartments = grantedGrants.filter((g) => g.targetType === 'department' && g.targetDepartment).map((g) => g.targetDepartment!);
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
    async listAuthorsByPatient(patientId: string, actorId: string): Promise<PatientClinicalEvolutionAuthorSummary[]> {
        assertActorId(actorId);
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patient.id, 'patient_evolutions_authors');
        const { policy } = await this.resolveReadPolicy(actorId, patient.id, 'list_authors');
        return this.evolutionsRepository.findAuthorsByPatient(patient.id, policy);
    }
    async listByPatient(
        patientId: string,
        actorId: string,
        limit: number,
        filters?: PatientClinicalEvolutionsFilters,
        cursor?: string,
    ): Promise<CursorPaginatedPatientClinicalEvolutionsResponse> {
        assertActorId(actorId);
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
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patient.id, 'patient_evolutions_list');
        const { policy, hasActiveGrants } = await this.resolveReadPolicy(actorId, patient.id, 'list');
        const dedupeKey = `audit:patient-evolutions-listed:${actorId}:${patient.id}:${policy.scope}:${hasActiveGrants ? 'granted' : 'base'}`;
        if (await shouldAuditPatientView(this.viewDedupeCache, dedupeKey)) {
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
        const baseEvolutions: PatientClinicalEvolutionView[] = rows.map(({ occurredAtRaw: _raw, ...evolution }) => evolution);
        const signatures = await this.signatureSummaryProvider?.getLatestSummaries(
            patient.id,
            'clinical_evolution',
            baseEvolutions.map((evolution) => evolution.id),
        );
        const evolutions: PatientClinicalEvolutionView[] = baseEvolutions.map((evolution) => ({
            ...evolution,
            signature: signatures?.get(evolution.id) ?? evolution.signature ?? null,
        }));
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
        assertActorId(actorId);
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patient.id, 'patient_evolution_show');
        const { policy, hasActiveGrants } = await this.resolveReadPolicy(actorId, patient.id, 'show');
        const evolution = await this.evolutionsRepository.findByIdAndPatientId(evolutionId, patient.id);
        if (!evolution) {
            throw new AppError('Evolução clínica não encontrada.', 404);
        }
        if (!canReadEvolution({ authorId: evolution.author?.id ?? null, departmentId: evolution.department?.id ?? null }, policy)) {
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
        const dedupeKey = `audit:patient-evolution-viewed:${actorId}:${evolution.id}`;
        if (await shouldAuditPatientView(this.viewDedupeCache, dedupeKey)) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTION_VIEWED,
                entityType: 'patient_clinical_evolution',
                entityId: evolution.id,
                subjectId: patient.id,
                metadata: { visibilityScope: policy.scope, hasActiveGrants },
            });
        }
        const signature = await this.signatureSummaryProvider?.getLatestSummary(patient.id, 'clinical_evolution', evolution.id);
        return { ...evolution, signature: signature ?? evolution.signature ?? null };
    }
    async getForPrint(patientId: string, evolutionId: string, actorId: string): Promise<PatientClinicalEvolutionView> {
        assertActorId(actorId);
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patient.id, 'patient_evolution_print');
        const { policy, hasActiveGrants } = await this.resolveReadPolicy(actorId, patient.id, 'print');
        const evolution = await this.evolutionsRepository.findByIdAndPatientId(evolutionId, patient.id);
        if (!evolution) {
            throw new AppError('Evolução clínica não encontrada.', 404);
        }
        if (!canReadEvolution({ authorId: evolution.author?.id ?? null, departmentId: evolution.department?.id ?? null }, policy)) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_clinical_evolution',
                entityId: evolution.id,
                subjectId: patient.id,
                metadata: {
                    reason: 'clinical_evolution_print_scope_denied',
                    visibilityScope: policy.scope,
                    hasActiveGrants,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para imprimir esta evolução clínica.', 403);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTION_PRINTED,
            entityType: 'patient_clinical_evolution',
            entityId: evolution.id,
            subjectId: patient.id,
            metadata: {
                visibilityScope: policy.scope,
                hasActiveGrants,
                authorId: evolution.author?.id ?? null,
            },
        });
        return evolution;
    }
    async listByAuthorForPrint(patientId: string, authorId: string, actorId: string): Promise<PatientClinicalEvolutionsPrintResponse> {
        assertActorId(actorId);
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patient.id, 'patient_evolutions_print_by_author');
        const { policy, hasActiveGrants } = await this.resolveReadPolicy(actorId, patient.id, 'print_by_author');
        const { evolutions, truncated } = await this.evolutionsRepository.findAllByPatientAndAuthor(patient.id, authorId, policy);
        if (evolutions.length === 0) {
            throw new AppError('Nenhuma evolução clínica encontrada para este profissional no seu escopo de acesso.', 404);
        }
        const authorName = evolutions[0].author?.name ?? 'Profissional da equipe';
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTIONS_PRINTED,
            entityType: 'patient',
            entityId: patient.id,
            subjectId: patient.id,
            metadata: {
                authorId,
                evolutionsCount: evolutions.length,
                truncated,
                visibilityScope: policy.scope,
                hasActiveGrants,
            },
        });
        return {
            evolutions,
            author: {
                id: authorId,
                name: authorName,
            },
            meta: {
                total: evolutions.length,
                truncated,
                visibilityScope: policy.scope,
                hasActiveGrants,
            },
        };
    }
    async getAttendanceStatus(patientId: string, actorId: string): Promise<{ isInProgress: boolean; canCreateOutsideAttendance: boolean; canCreateNow: boolean }> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canCreate = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE);
        if (!canCreate) {
            throw new AppError('Acesso negado. Você não possui permissão para registrar evoluções clínicas.', 403);
        }
        const existingPatient = await this.patientsRepository.findById(patientId);
        if (!existingPatient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, existingPatient.id, 'patient_evolution_attendance_status');
        const canCreateOutsideAttendance = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE_OUTSIDE_ATTENDANCE);
        const isInProgress = this.inProgressAttendanceChecker ? await this.inProgressAttendanceChecker.hasInProgressForPatientAndProfessional(existingPatient.id, actorId) : true;
        return {
            isInProgress,
            canCreateOutsideAttendance,
            canCreateNow: canCreateOutsideAttendance || isInProgress,
        };
    }
    async create(patientId: string, data: CreatePatientClinicalEvolutionDTO, actorId: string): Promise<PatientClinicalEvolutionView> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canCreate = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE);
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
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, existingPatient.id, 'patient_evolution_create');
        const canCreateOutsideAttendance = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE_OUTSIDE_ATTENDANCE);
        if (!canCreateOutsideAttendance && this.inProgressAttendanceChecker) {
            const isInProgress = await this.inProgressAttendanceChecker.hasInProgressForPatientAndProfessional(existingPatient.id, actorId);
            if (!isInProgress) {
                await this.auditLogger.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'patient_clinical_evolution',
                    entityId: existingPatient.id,
                    subjectId: existingPatient.id,
                    metadata: { reason: 'patient_not_in_progress_attendance' },
                });
                throw new AppError(
                    'Só é possível registrar evoluções clínicas enquanto o paciente estiver marcado como "Em Atendimento" na sua agenda.',
                    403,
                    'EVOLUTION_REQUIRES_IN_PROGRESS_ATTENDANCE',
                );
            }
        }
        const canBypassDepartmentMembership = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL);
        const departmentSnapshot = await this.resolveAndValidateDepartment(data.departmentId, actorId, canBypassDepartmentMembership);
        const actorDisplayName = await resolveActorDisplayName(this.usersRepository, actorId);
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
            await this.patientActivityTracker.touchActivity(
                {
                    patientId: patient.id,
                    activityType: 'clinical_evolution',
                    occurredAt: created.occurredAt,
                    departmentId: created.departmentId,
                    professionalId: actorId,
                },
                tx,
            );
            return toEvolutionView(created, actorDisplayName, departmentSnapshot.name, null);
        });
    }
    private async assertCanAttemptUpdate(patientId: string, evolutionId: string, actorId: string) {
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canUpdateAll = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL);
        const canUpdateOwn = actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE);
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
        return { canUpdateAll, readScope };
    }
    private resolveNextDepartmentForUpdate(
        requestedDepartmentId: string | null | undefined,
        existingDepartmentId: string | null,
        canUpdateAll: boolean,
        actorDepartmentIds: string[],
        preloadedDepartment: Department | null,
        patientId: string,
    ): { snapshot?: { id: string | null; name: string | null }; denied?: { status: 'denied_department'; departmentId: string; patientId: string } } {
        if (requestedDepartmentId === undefined || requestedDepartmentId === existingDepartmentId) {
            return {};
        }
        if (requestedDepartmentId === null) {
            return { snapshot: { id: null, name: null } };
        }
        if (!canUpdateAll && !actorDepartmentIds.includes(requestedDepartmentId)) {
            return {
                denied: {
                    status: 'denied_department',
                    departmentId: requestedDepartmentId,
                    patientId,
                },
            };
        }
        return {
            snapshot: {
                id: preloadedDepartment!.id,
                name: preloadedDepartment!.name,
            },
        };
    }
    private async resolveUpdateOutcome(outcome: UpdateTransactionOutcome, actorId: string, readScope: ClinicalEvolutionVisibilityScope): Promise<PatientClinicalEvolutionView> {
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
                outcome.record.updatedByName?.trim() || (outcome.record.updatedById ? await resolveActorDisplayName(this.usersRepository, outcome.record.updatedById) : null);
            return toEvolutionView(outcome.record, outcome.record.authorName, outcome.record.departmentName, preservedEditorName);
        }
        return outcome.view;
    }
    async update(patientId: string, evolutionId: string, data: UpdatePatientClinicalEvolutionDTO, actorId: string): Promise<PatientClinicalEvolutionView> {
        assertActorId(actorId);
        const { expectedUpdatedAt, ...rawFields } = data;
        const hasAnyField = Object.values(rawFields).some((value) => value !== undefined);
        if (!hasAnyField) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }
        const { canUpdateAll, readScope } = await this.assertCanAttemptUpdate(patientId, evolutionId, actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_evolution_update');
        const needsActorDepartments = readScope === 'department' || (!canUpdateAll && typeof rawFields.departmentId === 'string');
        const [actorDisplayName, actorDepartmentIds, preloadedDepartment] = await Promise.all([
            resolveActorDisplayName(this.usersRepository, actorId),
            needsActorDepartments ? this.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId) : Promise.resolve<string[]>([]),
            typeof rawFields.departmentId === 'string' ? this.departmentsRepository.findById(rawFields.departmentId) : Promise.resolve(null),
        ]);
        const readPolicy: PatientClinicalEvolutionAccessPolicy = {
            actorId,
            scope: readScope,
            departmentIds: readScope === 'department' ? actorDepartmentIds : [],
        };
        const outcome = await this.evolutionsRepository.transaction<UpdateTransactionOutcome>(async (tx) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                return { status: 'patient_not_found' };
            }
            const existing = await this.evolutionsRepository.findByIdAndPatientIdForUpdate(evolutionId, patient.id, tx);
            if (!existing) {
                return { status: 'evolution_not_found' };
            }
            if (!canReadEvolution({ authorId: existing.authorId, departmentId: existing.departmentId }, readPolicy)) {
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
            await this.signatureDeleteGuard?.assertCanUpdateTarget?.(patient.id, 'clinical_evolution', existing.id, tx);
            if (typeof rawFields.departmentId === 'string' && !preloadedDepartment) {
                return { status: 'department_not_found' };
            }
            const departmentDecision = this.resolveNextDepartmentForUpdate(
                rawFields.departmentId,
                existing.departmentId,
                canUpdateAll,
                actorDepartmentIds,
                preloadedDepartment,
                patient.id,
            );
            if (departmentDecision.denied) {
                return departmentDecision.denied;
            }
            const nextDepartmentSnapshot = departmentDecision.snapshot;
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
            await this.patientActivityTracker.recalculate(patient.id, tx);
            const resolvedDeptName = nextDepartmentSnapshot !== undefined ? nextDepartmentSnapshot.name : updated.departmentName;
            return {
                status: 'updated',
                view: toEvolutionView(updated, updated.authorName, resolvedDeptName, actorDisplayName),
            };
        });
        return this.resolveUpdateOutcome(outcome, actorId, readScope);
    }
    private async assertCanAttemptDelete(patientId: string, evolutionId: string, actorId: string) {
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canDeleteAll = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE_ALL);
        const canDeleteOwn = actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE);
        const canDeleteSigned = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.MEDICAL_RECORDS_DELETE_SIGNED);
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
        return { canDeleteAll, canDeleteSigned, readScope };
    }
    private async resolveDeleteOutcome(outcome: DeleteTransactionOutcome, actorId: string, readScope: ClinicalEvolutionVisibilityScope): Promise<void> {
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
    async delete(patientId: string, evolutionId: string, actorId: string, expectedUpdatedAt?: Date): Promise<void> {
        assertActorId(actorId);
        const { canDeleteAll, canDeleteSigned, readScope } = await this.assertCanAttemptDelete(patientId, evolutionId, actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_evolution_delete');
        const [actorDisplayName, actorDepartmentIds] = await Promise.all([
            resolveActorDisplayName(this.usersRepository, actorId),
            readScope === 'department' ? this.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId) : Promise.resolve<string[]>([]),
        ]);
        const readPolicy: PatientClinicalEvolutionAccessPolicy = {
            actorId,
            scope: readScope,
            departmentIds: actorDepartmentIds,
        };
        const outcome = await this.evolutionsRepository.transaction<DeleteTransactionOutcome>(async (tx) => {
            const patient = await this.patientsRepository.findByIdForUpdate(patientId, tx);
            if (!patient) {
                return { status: 'patient_not_found' };
            }
            const existing = await this.evolutionsRepository.findByIdAndPatientIdForUpdate(evolutionId, patient.id, tx);
            if (!existing) {
                return { status: 'evolution_not_found' };
            }
            if (!canReadEvolution({ authorId: existing.authorId, departmentId: existing.departmentId }, readPolicy)) {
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
            const deleteCheck = await this.signatureDeleteGuard?.assertCanDeleteTarget(
                patient.id,
                'clinical_evolution',
                existing.id,
                {
                    allowSigned: canDeleteSigned,
                    actorId,
                },
                tx,
            );
            const releasedUploads = this.signatureDeleteGuard
                ? await this.signatureDeleteGuard.releaseUploadsForDeletedTarget(patient.id, 'clinical_evolution', existing.id, tx)
                : [];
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
            await this.patientActivityTracker.recalculate(patient.id, tx);
            return {
                status: 'deleted',
                releasedUploads,
                autentiqueDocumentIdToDelete: deleteCheck?.autentiqueDocumentIdToDelete ?? null,
            };
        });
        await this.resolveDeleteOutcome(outcome, actorId, readScope);
        if (outcome.status === 'deleted' && this.signatureDeleteGuard) {
            await this.signatureDeleteGuard.deleteExternalDocumentBestEffort?.(outcome.autentiqueDocumentIdToDelete);
            await this.signatureDeleteGuard.deleteReleasedUploads(outcome.releasedUploads);
        }
    }
}
