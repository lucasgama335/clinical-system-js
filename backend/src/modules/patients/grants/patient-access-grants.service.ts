import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IPatientsRepository } from '../registration/patients.repository';
import { IPatientAccessGrantsRepository } from './patient-access-grants.repository';
import { CreatePatientAccessGrantDTO, ListPatientAccessGrantsQuery } from './patient-access-grants.schemas';
import { PatientAccessGrantView } from './patient-access-grants.types';

export class PatientAccessGrantsService {
    constructor(
        private readonly grantsRepository: IPatientAccessGrantsRepository,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById'>,
        private readonly usersRepository: Pick<IUsersRepository, 'findById'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    private async assertCanManageGrants(actorId: string): Promise<void> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (!actorPermissions.includes(PERMISSIONS.ALL) && !actorPermissions.includes(PERMISSIONS.PATIENTS_GRANTS_MANAGE)) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_access_grant',
                metadata: { reason: 'missing_patients_grants_manage' },
            });
            throw new AppError('Acesso negado. Você não possui permissão para gerenciar autorizações de acesso a prontuários.', 403);
        }
    }

    async createGrant(data: CreatePatientAccessGrantDTO, actorId: string): Promise<PatientAccessGrantView> {
        await this.assertCanManageGrants(actorId);

        if (data.expiresAt && data.expiresAt.getTime() <= Date.now()) {
            throw new AppError('A data de expiração deve estar no futuro.', 400);
        }

        const [granteeUser, patient] = await Promise.all([
            this.usersRepository.findById(data.granteeUserId),
            this.patientsRepository.findById(data.patientId),
        ]);

        if (!granteeUser) {
            throw new AppError('Usuário beneficiário não encontrado.', 404);
        }
        if (!granteeUser.isActive) {
            throw new AppError('Não é possível conceder acesso de prontuário a um usuário inativo.', 400);
        }
        if (!patient) {
            throw new AppError('Paciente informado não encontrado.', 404);
        }

        return this.grantsRepository.transaction(async (tx) => {
            const keyCriteria = {
                granteeUserId: data.granteeUserId,
                patientId: data.patientId,
            };
            await this.grantsRepository.deleteExpiredMatching(keyCriteria, tx);
            const existingActive = await this.grantsRepository.findActiveMatching(keyCriteria, tx);
            if (existingActive) {
                throw new AppError('Já existe uma autorização ativa para este usuário acessar o prontuário deste paciente.', 409);
            }

            const created = await this.grantsRepository.create(
                {
                    granteeUserId: data.granteeUserId,
                    patientId: data.patientId,
                    expiresAt: data.expiresAt ?? null,
                    reason: data.reason ?? null,
                    grantedById: actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_ACCESS_GRANT_CREATED,
                    entityType: 'patient_access_grant',
                    entityId: created.id,
                    subjectId: created.patientId,
                    metadata: {
                        granteeUserId: created.granteeUserId,
                        patientId: created.patientId,
                        hasExpiration: Boolean(created.expiresAt),
                        expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
                    },
                },
                tx,
            );

            const view = await this.grantsRepository.findViewById(created.id, tx);
            if (view) {
                return view;
            }
            return {
                id: created.id,
                grantee: { id: granteeUser.id, name: `${granteeUser.firstName} ${granteeUser.lastName}`.trim() },
                patient: { id: patient.id, name: (patient.socialName ?? '').trim() || patient.fullName.trim() },
                expiresAt: created.expiresAt,
                reason: created.reason,
                grantedBy: { id: actorId, name: 'Administrador' },
                createdAt: created.createdAt,
            };
        });
    }

    async listGrants(filters: Omit<ListPatientAccessGrantsQuery, 'limit'> & { limit?: number }, actorId: string): Promise<PatientAccessGrantView[]> {
        await this.assertCanManageGrants(actorId);
        return this.grantsRepository.listGrants({
            granteeUserId: filters.granteeUserId,
            patientId: filters.patientId,
            includeExpired: filters.includeExpired,
            limit: filters.limit ?? 100,
        });
    }

    async revokeGrant(grantId: string, actorId: string): Promise<void> {
        await this.assertCanManageGrants(actorId);

        await this.grantsRepository.transaction(async (tx) => {
            const revoked = await this.grantsRepository.deleteById(grantId, tx);
            if (!revoked) {
                throw new AppError('Autorização de acesso ao prontuário não encontrada.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_ACCESS_GRANT_REVOKED,
                    entityType: 'patient_access_grant',
                    entityId: revoked.id,
                    subjectId: revoked.patientId,
                    metadata: {
                        granteeUserId: revoked.granteeUserId,
                        patientId: revoked.patientId,
                    },
                },
                tx,
            );
        });
    }
}
