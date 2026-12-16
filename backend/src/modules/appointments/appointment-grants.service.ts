import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IAppointmentGrantsRepository } from './repositories/appointment-grants.repository';
import { CreateAppointmentGrantDTO, ListAppointmentGrantsQuery } from './schemas/appointment-grants.schemas';
import { AppointmentGrantView } from './types/appointments.types';

export class AppointmentGrantsService {
    constructor(
        private readonly grantsRepository: IAppointmentGrantsRepository,
        private readonly usersRepository: Pick<IUsersRepository, 'findById'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    private async assertCanManageGrants(actorId: string): Promise<void> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (!actorPermissions.includes(PERMISSIONS.ALL) && !actorPermissions.includes(PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE)) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'appointment_grant',
                metadata: { reason: 'missing_appointments_grants_manage' },
            });
            throw new AppError('Acesso negado. Você não possui permissão para gerenciar autorizações de agenda.', 403);
        }
    }

    async createGrant(data: CreateAppointmentGrantDTO, actorId: string): Promise<AppointmentGrantView> {
        await this.assertCanManageGrants(actorId);

        if (data.granteeUserId === data.targetProfessionalId) {
            throw new AppError('Não é necessário criar concessão de acesso à própria agenda.', 400);
        }
        if (data.expiresAt && data.expiresAt.getTime() <= Date.now()) {
            throw new AppError('A data de expiração deve estar no futuro.', 400);
        }

        const [granteeUser, targetProfessional] = await Promise.all([
            this.usersRepository.findById(data.granteeUserId),
            this.usersRepository.findById(data.targetProfessionalId),
        ]);
        if (!granteeUser) {
            throw new AppError('Usuário beneficiário não encontrado.', 404);
        }
        if (!granteeUser.isActive) {
            throw new AppError('Não é possível conceder acesso de agenda a um usuário inativo.', 400);
        }
        if (!targetProfessional) {
            throw new AppError('Profissional alvo não encontrado.', 404);
        }
        if (!targetProfessional.isActive) {
            throw new AppError('Não é possível conceder acesso à agenda de um profissional inativo.', 400);
        }

        return this.grantsRepository.transaction(async (tx) => {
            const keyCriteria = {
                granteeUserId: data.granteeUserId,
                targetProfessionalId: data.targetProfessionalId,
            };
            await this.grantsRepository.deleteExpiredMatching(keyCriteria, tx);
            const existingActive = await this.grantsRepository.findActiveMatching(keyCriteria, tx);
            if (existingActive) {
                throw new AppError('Já existe uma autorização ativa para este usuário acessar a agenda deste profissional.', 409);
            }

            const created = await this.grantsRepository.create(
                {
                    granteeUserId: data.granteeUserId,
                    targetProfessionalId: data.targetProfessionalId,
                    accessLevel: data.accessLevel,
                    expiresAt: data.expiresAt ?? null,
                    reason: data.reason ?? null,
                    grantedById: actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.APPOINTMENT_GRANT_CREATED,
                    entityType: 'appointment_grant',
                    entityId: created.id,
                    subjectId: created.granteeUserId,
                    metadata: {
                        granteeUserId: created.granteeUserId,
                        targetProfessionalId: created.targetProfessionalId,
                        accessLevel: created.accessLevel,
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
                targetProfessional: { id: targetProfessional.id, name: `${targetProfessional.firstName} ${targetProfessional.lastName}`.trim() },
                accessLevel: created.accessLevel,
                expiresAt: created.expiresAt,
                reason: created.reason,
                grantedBy: { id: actorId, name: 'Administrador' },
                createdAt: created.createdAt,
            };
        });
    }

    async listGrants(filters: Omit<ListAppointmentGrantsQuery, 'limit'> & { limit?: number }, actorId: string): Promise<AppointmentGrantView[]> {
        await this.assertCanManageGrants(actorId);
        return this.grantsRepository.listGrants({
            granteeUserId: filters.granteeUserId,
            targetProfessionalId: filters.targetProfessionalId,
            includeExpired: filters.includeExpired,
            limit: filters.limit ?? 100,
        });
    }

    async revokeGrant(grantId: string, actorId: string): Promise<void> {
        await this.assertCanManageGrants(actorId);

        await this.grantsRepository.transaction(async (tx) => {
            const revoked = await this.grantsRepository.deleteById(grantId, tx);
            if (!revoked) {
                throw new AppError('Autorização de agenda não encontrada.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.APPOINTMENT_GRANT_REVOKED,
                    entityType: 'appointment_grant',
                    entityId: revoked.id,
                    subjectId: revoked.granteeUserId,
                    metadata: {
                        granteeUserId: revoked.granteeUserId,
                        targetProfessionalId: revoked.targetProfessionalId,
                        accessLevel: revoked.accessLevel,
                    },
                },
                tx,
            );
        });
    }
}
