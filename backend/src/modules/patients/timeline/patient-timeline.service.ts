import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { getRequestContext } from '@/common/http/request-context';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { sanitizeBody } from '@/common/utils/sanitize-body';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { resolveEvolutionVisibilityScope } from '../clinical-evolutions/evolution-access-policy';
import { IPatientClinicalEvolutionGrantsRepository } from '../grants/patient-clinical-evolution-grants.repository';
import { IPatientTimelineRepository } from './patient-timeline.repository';
import { IPatientsRepository } from '../registration/patients.repository';
import { PatientAccessPolicy } from '../shared/patient-access-policy';
import { resolveActorDisplayName, truncateText } from '../shared/actor-display-name';
import { IPatientViewDedupeCache, PATIENT_VIEW_DEDUPE_TTL_SECONDS, shouldAuditPatientView } from '../shared/view-dedupe';
import {
    CursorPaginatedPatientTimelineResponse,
    PatientTimelineClinicalAccessPolicy,
    PatientTimelineCursor,
    PatientTimelineEventItem,
    PatientTimelineFilters,
    PatientTimelineVisibility,
    RecordPatientTimelineEventInput,
} from './patient-timeline.types';
import { decodePatientTimelineCursor, encodePatientTimelineCursor } from './patient-timeline-cursor';

const MAX_TITLE_LENGTH = 180;
const MAX_SUMMARY_LENGTH = 500;

export interface IPatientTimelineRecorder {
    record(input: RecordPatientTimelineEventInput, tx?: TransactionClient): Promise<void>;
}

export const noopPatientTimelineRecorder: IPatientTimelineRecorder = {
    async record(): Promise<void> {},
};

function sanitizeMetadata(metadata?: Record<string, unknown>): Record<string, unknown> | null {
    if (!metadata || Object.keys(metadata).length === 0) {
        return null;
    }
    return sanitizeBody(metadata) as Record<string, unknown>;
}

export class PatientTimelineService implements IPatientTimelineRecorder {
    constructor(
        private readonly patientTimelineRepository: IPatientTimelineRepository,
        private readonly patientsRepository: IPatientsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly userDepartmentsRepository?: Pick<IUserDepartmentsRepository, 'getDepartmentsIdsByUserId'>,
        private readonly grantsRepository?: Pick<IPatientClinicalEvolutionGrantsRepository, 'findActiveAuthorAndDepartmentIds'>,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
    ) {}

    async record(input: RecordPatientTimelineEventInput, tx?: TransactionClient): Promise<void> {
        const ctx = getRequestContext();
        const resolvedActorId = input.actorId !== undefined ? input.actorId : (ctx?.actorId ?? null);
        const resolvedActorName = await resolveActorDisplayName(this.usersRepository, resolvedActorId, {
            explicitActorName: input.actorName,
            tx,
        });
        const resolvedVisibility: PatientTimelineVisibility = input.category === 'clinical' ? 'clinical' : input.visibility;
        await this.patientTimelineRepository.create(
            {
                patientId: input.patientId,
                actorId: resolvedActorId,
                actorName: resolvedActorName,
                category: input.category,
                visibility: resolvedVisibility,
                action: input.action,
                title: truncateText(input.title, MAX_TITLE_LENGTH),
                summary: input.summary ? truncateText(input.summary, MAX_SUMMARY_LENGTH) : null,
                entityType: input.entityType,
                entityId: input.entityId ?? null,
                metadata: sanitizeMetadata(input.metadata),
                occurredAt: input.occurredAt ?? new Date(),
            },
            tx,
        );
    }

    async listByPatient(patientId: string, actorId: string, limit: number, filters?: PatientTimelineFilters, cursor?: string): Promise<CursorPaginatedPatientTimelineResponse> {
        assertActorId(actorId);
        let decodedCursor: PatientTimelineCursor | undefined;
        if (cursor !== undefined) {
            const parsed = decodePatientTimelineCursor(cursor);
            if (!parsed) {
                throw new AppError('Cursor de paginação inválido.', 400);
            }
            decodedCursor = parsed;
        }
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patient.id, 'patient_timeline_list');
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canViewGeneralClinical = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.MEDICAL_RECORDS_SHOW);
        const evolutionScope = resolveEvolutionVisibilityScope(actorPermissions) ?? 'none';

        const granted =
            evolutionScope !== 'all' && this.grantsRepository
                ? await this.grantsRepository.findActiveAuthorAndDepartmentIds({ granteeUserId: actorId, patientId: patient.id })
                : { authorIds: [], departmentIds: [] };
        const hasActiveGrants = granted.authorIds.length > 0 || granted.departmentIds.length > 0;

        const canViewClinical = canViewGeneralClinical || evolutionScope !== 'none' || hasActiveGrants;
        if (!canViewClinical && filters?.category === 'clinical') {
            return {
                events: [],
                meta: {
                    limit,
                    hasMore: false,
                    nextCursor: null,
                    canViewClinical: false,
                },
            };
        }
        const auditAction = canViewClinical ? AUDIT_ACTIONS.PATIENT_CLINICAL_TIMELINE_VIEWED : AUDIT_ACTIONS.PATIENT_VIEWED;
        const dedupeKey = canViewClinical ? `audit:patient-clinical-viewed:${actorId}:${patient.id}` : `audit:patient-timeline-viewed:${actorId}:${patient.id}`;
        const shouldRecordAudit = await shouldAuditPatientView(this.viewDedupeCache, dedupeKey, PATIENT_VIEW_DEDUPE_TTL_SECONDS);
        if (shouldRecordAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: auditAction,
                entityType: 'patient',
                entityId: patient.id,
                subjectId: patient.id,
            });
        }
        const allowedVisibilities: PatientTimelineVisibility[] = canViewClinical ? ['administrative', 'clinical'] : ['administrative'];
        const departmentIds = evolutionScope === 'department' && this.userDepartmentsRepository ? await this.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId) : [];
        const clinicalAccessPolicy: PatientTimelineClinicalAccessPolicy | undefined = canViewClinical
            ? {
                  canViewGeneralClinical,
                  evolutionScope,
                  actorId,
                  departmentIds,
                  grantedAuthorIds: granted.authorIds,
                  grantedDepartmentIds: granted.departmentIds,
              }
            : undefined;
        const { events: rows, hasMore } = await this.patientTimelineRepository.findManyByPatient(
            patientId,
            allowedVisibilities,
            limit,
            filters,
            decodedCursor,
            clinicalAccessPolicy,
        );
        const lastRow = rows.at(-1);
        const nextCursor =
            hasMore && lastRow
                ? encodePatientTimelineCursor({
                      occurredAt: lastRow.occurredAt,
                      occurredAtRaw: lastRow.occurredAtRaw ?? lastRow.occurredAt.toISOString(),
                      id: lastRow.id,
                  })
                : null;
        const events: PatientTimelineEventItem[] = rows.map(({ occurredAtRaw: _raw, ...event }) => event);
        return {
            events,
            meta: {
                limit,
                hasMore,
                nextCursor,
                canViewClinical,
            },
        };
    }
}
