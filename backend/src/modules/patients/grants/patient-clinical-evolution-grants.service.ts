import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IPatientClinicalEvolutionGrantsRepository } from './patient-clinical-evolution-grants.repository';
import { IPatientsRepository } from '../registration/patients.repository';
import { CreateClinicalEvolutionGrantDTO, ListClinicalEvolutionGrantsQuery } from './patient-clinical-evolution-grants.schemas';
import { ClinicalEvolutionGrantView } from './patient-clinical-evolution-grants.types';

export type EvolutionGrantUsersLookup = Pick<IUsersRepository, 'findById'> & {
    findById(id: string, db?: TransactionClient): Promise<{ id: string; firstName: string; lastName: string; isActive?: boolean } | null>;
};

export interface PatientClinicalEvolutionGrantsServiceDeps {
    grantsRepository?: IPatientClinicalEvolutionGrantsRepository;
    patientsRepository: Pick<IPatientsRepository, 'findById'>;
    userPermissionsProvider: IUserPermissionsProvider;
    departmentsRepository: Pick<IDepartmentsRepository, 'findById'>;
    usersRepository?: EvolutionGrantUsersLookup;
    auditLogger?: IAuditLogger;
}

export class PatientClinicalEvolutionGrantsService {
    private readonly grantsRepository?: IPatientClinicalEvolutionGrantsRepository;
    private readonly patientsRepository: Pick<IPatientsRepository, 'findById'>;
    private readonly userPermissionsProvider: IUserPermissionsProvider;
    private readonly departmentsRepository: Pick<IDepartmentsRepository, 'findById'>;
    private readonly usersRepository?: EvolutionGrantUsersLookup;
    private readonly auditLogger: IAuditLogger;

    constructor(deps: PatientClinicalEvolutionGrantsServiceDeps) {
        this.grantsRepository = deps.grantsRepository;
        this.patientsRepository = deps.patientsRepository;
        this.userPermissionsProvider = deps.userPermissionsProvider;
        this.departmentsRepository = deps.departmentsRepository;
        this.usersRepository = deps.usersRepository;
        this.auditLogger = deps.auditLogger ?? noopAuditLogger;
    }

    private async assertCanManageGrants(actorId: string): Promise<void> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (!actorPermissions.includes(PERMISSIONS.ALL) && !actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE)) {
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

    private requireGrantsRepository(): IPatientClinicalEvolutionGrantsRepository {
        if (!this.grantsRepository) {
            throw new AppError('Repositório de concessões de evoluções clínicas não configurado.', 500);
        }
        return this.grantsRepository;
    }

    private validateGrantInput(data: CreateClinicalEvolutionGrantDTO): void {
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
    }

    private async validateGrantReferences(data: CreateClinicalEvolutionGrantDTO): Promise<void> {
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
    }

    async createGrant(data: CreateClinicalEvolutionGrantDTO, actorId: string): Promise<ClinicalEvolutionGrantView> {
        await this.assertCanManageGrants(actorId);
        const grantsRepository = this.requireGrantsRepository();
        this.validateGrantInput(data);
        await this.validateGrantReferences(data);

        const targetAuthorId = data.targetType === 'author' ? (data.targetAuthorId ?? null) : null;
        const targetDepartmentId = data.targetType === 'department' ? (data.targetDepartmentId ?? null) : null;
        const patientId = data.patientId ?? null;

        return grantsRepository.transaction(async (tx) => {
            const keyCriteria = {
                granteeUserId: data.granteeUserId,
                patientId,
                targetType: data.targetType,
                targetAuthorId,
                targetDepartmentId,
            };

            await grantsRepository.deleteExpiredMatching(keyCriteria, tx);

            const existingActive = await grantsRepository.findActiveMatching(keyCriteria, tx);
            if (existingActive) {
                throw new AppError('Já existe uma concessão ativa equivalente para este profissional.', 409);
            }

            const created = await grantsRepository.create(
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

            const view = await grantsRepository.findViewById(created.id, tx);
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

    async listGrants(
        filters: Omit<ListClinicalEvolutionGrantsQuery, 'limit'> & { limit?: number },
        actorId: string,
    ): Promise<ClinicalEvolutionGrantView[]> {
        await this.assertCanManageGrants(actorId);
        const grantsRepository = this.requireGrantsRepository();
        return grantsRepository.listGrants({
            granteeUserId: filters.granteeUserId,
            patientId: filters.patientId,
            includeExpired: filters.includeExpired,
            limit: filters.limit ?? 100,
        });
    }

    async revokeGrant(grantId: string, actorId: string): Promise<void> {
        await this.assertCanManageGrants(actorId);
        const grantsRepository = this.requireGrantsRepository();

        await grantsRepository.transaction(async (tx) => {
            const revoked = await grantsRepository.deleteById(grantId, tx);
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
}
