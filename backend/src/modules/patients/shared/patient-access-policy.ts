import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IPatientAccessGrantsRepository } from '../grants/patient-access-grants.repository';
import { PatientListAccessScope } from '../registration/patients.types';

export interface IPatientAccessLinkRepository {
    hasDirectLinkToPatient(actorId: string, patientId: string): Promise<boolean>;
    hasAnyAccessiblePatient(actorId: string): Promise<boolean>;
}

export interface PatientAccessSummary {
    canAccess: boolean;
    visibilityScope: 'all' | 'scoped' | 'none';
    hasActiveGrants: boolean;
    hasLinkedPatients: boolean;
}

export function hasGlobalPatientAccess(permissions: readonly string[]): boolean {
    return permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.PATIENTS_SHOW_ALL);
}

export class PatientAccessPolicy {
    constructor(
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly linkRepository: IPatientAccessLinkRepository,
        private readonly grantsRepository?: Pick<IPatientAccessGrantsRepository, 'hasAnyActiveGrant'>,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async getAccessSummary(actorId: string): Promise<PatientAccessSummary> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);

        if (hasGlobalPatientAccess(actorPermissions)) {
            return {
                canAccess: true,
                visibilityScope: 'all',
                hasActiveGrants: false,
                hasLinkedPatients: true,
            };
        }

        const [hasActiveGrants, hasLinkedPatients] = await Promise.all([
            this.grantsRepository ? this.grantsRepository.hasAnyActiveGrant(actorId) : Promise.resolve(false),
            this.linkRepository.hasAnyAccessiblePatient(actorId),
        ]);

        const hasPatientsShow = actorPermissions.includes(PERMISSIONS.PATIENTS_SHOW);
        const hasGrantsManage = actorPermissions.includes(PERMISSIONS.PATIENTS_GRANTS_MANAGE);
        const hasCreate = actorPermissions.includes(PERMISSIONS.PATIENTS_CREATE);

        const canAccess = hasPatientsShow || hasGrantsManage || hasCreate || hasLinkedPatients || hasActiveGrants;
        const visibilityScope = hasPatientsShow || hasLinkedPatients || hasActiveGrants ? 'scoped' : 'none';

        return {
            canAccess,
            visibilityScope,
            hasActiveGrants,
            hasLinkedPatients,
        };
    }

    async resolveListScope(actorId: string): Promise<PatientListAccessScope> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (hasGlobalPatientAccess(actorPermissions)) {
            return { scope: 'all' };
        }
        return { scope: 'scoped', actorId };
    }

    async assertCanAccessPatient(actorId: string, patientId: string, operation: string): Promise<void> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (hasGlobalPatientAccess(actorPermissions)) {
            return;
        }

        const hasLink = await this.linkRepository.hasDirectLinkToPatient(actorId, patientId);
        if (hasLink) {
            return;
        }

        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'patient',
            entityId: patientId,
            subjectId: patientId,
            metadata: {
                reason: 'patient_record_access_denied',
                attemptedOperation: operation,
            },
        });
        throw new AppError('Acesso negado. Você não possui vínculo assistencial nem autorização ativa para acessar o prontuário deste paciente.', 403);
    }
}
