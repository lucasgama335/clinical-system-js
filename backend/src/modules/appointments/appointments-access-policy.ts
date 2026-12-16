import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IAppointmentGrantsRepository } from './repositories/appointment-grants.repository';
import { AppointmentAccessPolicy, AppointmentVisibilityScope } from './types/appointments.types';

export interface ResolveAppointmentAccessPolicyDeps {
    userPermissionsProvider: IUserPermissionsProvider;
    grantsRepository?: Pick<IAppointmentGrantsRepository, 'findActiveGrantsForUser'>;
    auditLogger: IAuditLogger;
}

export function resolveAppointmentVisibilityScope(permissions: readonly string[]): AppointmentVisibilityScope | null {
    if (permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.APPOINTMENTS_SHOW_ALL)) {
        return 'all';
    }
    if (permissions.includes(PERMISSIONS.APPOINTMENTS_SHOW)) {
        return 'own';
    }
    return null;
}

export function canReadAppointment(appointment: { professionalId: string | null }, policy: AppointmentAccessPolicy): boolean {
    if (policy.scope === 'all') {
        return true;
    }
    if (appointment.professionalId === null) {
        return false;
    }
    if (policy.scope === 'own' && appointment.professionalId === policy.actorId) {
        return true;
    }
    return policy.grantedReadProfessionalIds.includes(appointment.professionalId) || policy.grantedManageProfessionalIds.includes(appointment.professionalId);
}

export function canManageProfessionalSchedule(
    professionalId: string | null,
    policy: AppointmentAccessPolicy,
    actorPermissions: readonly string[],
    requiredOwnPermission: string,
): boolean {
    if (actorPermissions.includes(PERMISSIONS.ALL)) {
        return true;
    }
    if (policy.scope === 'all' && actorPermissions.includes(requiredOwnPermission)) {
        return true;
    }
    if (professionalId === null) {
        return false;
    }
    if (professionalId === policy.actorId && actorPermissions.includes(requiredOwnPermission)) {
        return true;
    }
    return policy.grantedManageProfessionalIds.includes(professionalId);
}

export async function resolveAppointmentAccessPolicy(
    deps: ResolveAppointmentAccessPolicyDeps,
    actorId: string,
    operationLabel: string,
    entityId?: string | null,
): Promise<{
    policy: AppointmentAccessPolicy;
    actorPermissions: string[];
    hasActiveGrants: boolean;
}> {
    assertActorId(actorId);
    const actorPermissions = await deps.userPermissionsProvider.getPermissions(actorId);
    const scope = resolveAppointmentVisibilityScope(actorPermissions);

    const activeGrants =
        scope !== 'all' && deps.grantsRepository ? await deps.grantsRepository.findActiveGrantsForUser(actorId) : { readProfessionalIds: [], manageProfessionalIds: [] };

    const hasActiveGrants = activeGrants.readProfessionalIds.length > 0 || activeGrants.manageProfessionalIds.length > 0;

    if (!scope && !hasActiveGrants) {
        await deps.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'appointment',
            entityId: entityId ?? null,
            metadata: {
                reason: 'missing_appointment_visibility_scope_and_grants',
                attemptedOperation: operationLabel,
            },
        });
        throw new AppError('Acesso negado. Você não possui permissão para visualizar agendamentos.', 403);
    }

    return {
        policy: {
            actorId,
            scope: scope ?? 'none',
            grantedReadProfessionalIds: activeGrants.readProfessionalIds,
            grantedManageProfessionalIds: activeGrants.manageProfessionalIds,
        },
        actorPermissions,
        hasActiveGrants,
    };
}
