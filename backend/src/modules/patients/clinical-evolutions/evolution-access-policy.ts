import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IPatientClinicalEvolutionGrantsRepository } from '../grants/patient-clinical-evolution-grants.repository';
import { ClinicalEvolutionVisibilityScope, PatientClinicalEvolutionAccessPolicy } from './patient-clinical-evolutions.types';

export interface ResolveEvolutionReadPolicyDeps {
    userPermissionsProvider: IUserPermissionsProvider;
    userDepartmentsRepository: Pick<IUserDepartmentsRepository, 'getDepartmentsIdsByUserId'>;
    auditLogger: IAuditLogger;
    grantsRepository?: IPatientClinicalEvolutionGrantsRepository;
}

export function resolveEvolutionVisibilityScope(permissions: readonly string[]): ClinicalEvolutionVisibilityScope | null {
    if (permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_ALL)) {
        return 'all';
    }
    if (permissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_DEPARTMENT)) {
        return 'department';
    }
    if (permissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW)) {
        return 'own';
    }
    return null;
}

export function canReadEvolution(
    evolution: { authorId: string | null; departmentId: string | null },
    policy: PatientClinicalEvolutionAccessPolicy,
): boolean {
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

export async function resolveEvolutionReadPolicy(
    deps: ResolveEvolutionReadPolicyDeps,
    actorId: string,
    patientId: string,
    actionLabel: string,
): Promise<{
    policy: PatientClinicalEvolutionAccessPolicy;
    hasActiveGrants: boolean;
}> {
    assertActorId(actorId);
    const actorPermissions = await deps.userPermissionsProvider.getPermissions(actorId);
    const scope = resolveEvolutionVisibilityScope(actorPermissions);

    const granted =
        scope !== 'all' && deps.grantsRepository
            ? await deps.grantsRepository.findActiveAuthorAndDepartmentIds({ granteeUserId: actorId, patientId })
            : { authorIds: [], departmentIds: [] };

    const hasActiveGrants = granted.authorIds.length > 0 || granted.departmentIds.length > 0;

    if (!scope && !hasActiveGrants) {
        await deps.auditLogger.recordBestEffort({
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
    const departmentIds = effectiveScope === 'department' ? await deps.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId) : [];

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
